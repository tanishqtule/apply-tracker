/*
 * apply-tracker core: applications, deadlines across time zones, document checklists,
 * and calendar/CSV export. No DOM code, so it runs in Node tests too.
 *
 * Deadlines are stored the way they're published: a date, a time and the time zone
 * of the institution ("23:59, 15 March, Italian time"). They're converted to an exact
 * moment (UTC) only when needed, so daylight-saving changes are handled correctly.
 */
(function (root) {
  "use strict";

  const STATUSES = [
    { key: "idea", label: "Thinking about it" },
    { key: "preparing", label: "Preparing" },
    { key: "submitted", label: "Submitted" },
    { key: "interview", label: "Interview / test" },
    { key: "offer", label: "Offer" },
    { key: "rejected", label: "Rejected" },
    { key: "withdrawn", label: "Withdrawn" },
  ];
  const CLOSED = new Set(["offer", "rejected", "withdrawn"]);
  // Only these still have a deadline to meet; after submitting, the deadline no longer matters.
  const ACTIONABLE = new Set(["idea", "preparing"]);

  const KINDS = { university: "University", job: "Job", scholarship: "Scholarship", other: "Other" };

  const TIME_ZONES = {
    "Asia/Kolkata": "India (IST)",
    "Europe/Rome": "Italy",
    "Europe/London": "UK",
    "Europe/Berlin": "Germany",
    "America/New_York": "US Eastern",
    "UTC": "UTC",
  };

  // Suggested checklists. Everyone's requirements differ; these are starting points to edit.
  const TEMPLATES = {
    "italy-bachelor": {
      label: "Italian bachelor's (English-taught)",
      docs: ["Passport", "School / diploma transcripts", "CEnT-S (or TOLC) score", "English certificate (e.g. IELTS)",
        "CV", "Motivation letter", "Universitaly pre-enrolment", "CIMEA statement or Declaration of Value", "Application fee paid"],
    },
    job: { label: "Job", docs: ["CV tailored to the role", "Cover letter", "Portfolio / GitHub link", "References"] },
    scholarship: { label: "Scholarship", docs: ["Application form", "Income / eligibility documents", "Recommendation letter", "Essay"] },
    blank: { label: "Empty checklist", docs: [] },
  };

  // ---------- time zones ----------

  /** Offset of `tz` from UTC, in minutes, at the given instant. */
  function offsetMinutes(tz, instantMs) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(instantMs));
    const get = (t) => +parts.find((p) => p.type === t).value;
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((asUtc - instantMs) / 60000);
  }

  /** Wall-clock date+time in `tz` → exact UTC milliseconds. */
  function zonedToUtc(date, time, tz) {
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = (time || "23:59").split(":").map(Number);
    const naive = Date.UTC(y, m - 1, d, hh, mm);
    // Guess with the offset at the naive instant, then correct once (handles DST edges).
    let utc = naive - offsetMinutes(tz, naive) * 60000;
    utc = naive - offsetMinutes(tz, utc) * 60000;
    return utc;
  }

  /** Format an instant in a time zone, e.g. "Mon 16 Mar, 04:29". */
  function formatIn(instantMs, tz) {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date(instantMs));
  }

  // ---------- applications ----------

  let counter = 0;
  function newId() {
    counter += 1;
    return `a${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  function create(fields = {}) {
    const tpl = TEMPLATES[fields.template] || TEMPLATES.blank;
    return normalise({
      id: newId(),
      kind: "university",
      status: "idea",
      tz: "Asia/Kolkata",
      time: "23:59",
      docs: tpl.docs.map((name) => ({ name, done: false })),
      created: new Date().toISOString(),
      ...fields,
    });
  }

  const own = (obj, key) => typeof key === "string" && Object.hasOwn(obj, key);

  /** Only http(s) links with no spaces or control characters, so a link can't break out of a CSV or calendar line. */
  function safeLink(x) {
    if (typeof x !== "string" || x.length > 2000) return "";
    const s = x.trim();
    if (!/^https?:\/\/[^\s\p{Cc}]+$/iu.test(s)) return "";
    try { return new URL(s).href; } catch { return ""; }
  }

  function normalise(a) {
    const str = (x, max = 500) => (typeof x === "string" ? x.trim().slice(0, max) : "");
    return {
      // Ids end up in HTML attributes, so anything unexpected is replaced.
      id: /^[a-z0-9]{1,40}$/i.test(a.id) ? a.id : newId(),
      kind: own(KINDS, a.kind) ? a.kind : "other",
      name: str(a.name),
      detail: str(a.detail),
      status: STATUSES.some((s) => s.key === a.status) ? a.status : "idea",
      date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || "") ? a.date : "",
      time: /^\d{2}:\d{2}$/.test(a.time || "") ? a.time : "23:59",
      tz: own(TIME_ZONES, a.tz) ? a.tz : "Asia/Kolkata",
      link: safeLink(a.link),
      fee: Number.isFinite(+a.fee) && +a.fee > 0 ? +a.fee : 0,
      currency: str(a.currency, 10) || "INR",
      notes: str(a.notes, 5000),
      docs: Array.isArray(a.docs) ? a.docs.slice(0, 50).filter((d) => d && str(d.name)).map((d) => ({ name: str(d.name, 200), done: Boolean(d.done) })) : [],
      created: Number.isNaN(Date.parse(a.created)) ? new Date().toISOString() : new Date(a.created).toISOString(),
    };
  }

  function deadlineUtc(a) {
    return a.date ? zonedToUtc(a.date, a.time, a.tz) : null;
  }

  /** Days left, counted on the calendar in `viewTz` (default IST): today = 0, tomorrow = 1, yesterday = -1. */
  function daysLeft(a, nowMs, viewTz = "Asia/Kolkata") {
    const due = deadlineUtc(a);
    if (due === null) return null;
    const dayIn = (ms) => {
      const local = ms + offsetMinutes(viewTz, ms) * 60000;
      return Math.floor(local / 86400000);
    };
    return dayIn(due) - dayIn(nowMs);
  }

  /** Urgency bucket for sorting and colouring. */
  function urgency(a, nowMs) {
    if (CLOSED.has(a.status) || a.status === "submitted" || a.status === "interview") return "done";
    const due = deadlineUtc(a);
    if (due === null) return "none";
    if (due < nowMs) return "overdue";
    const d = daysLeft(a, nowMs);
    if (d <= 7) return "soon";
    if (d <= 30) return "month";
    return "later";
  }

  function progress(a) {
    if (!a.docs.length) return null;
    return a.docs.filter((d) => d.done).length / a.docs.length;
  }

  /** Applications whose deadline still matters (not yet submitted), soonest first. */
  function upcoming(apps, nowMs) {
    return apps
      .filter((a) => a.date && ACTIONABLE.has(a.status))
      .sort((x, y) => deadlineUtc(x) - deadlineUtc(y))
      .map((a) => ({ app: a, due: deadlineUtc(a), days: daysLeft(a, nowMs), urgency: urgency(a, nowMs) }));
  }

  function byStatus(apps) {
    const out = Object.fromEntries(STATUSES.map((s) => [s.key, []]));
    for (const a of apps) out[a.status].push(a);
    for (const k of Object.keys(out)) {
      out[k].sort((x, y) => (deadlineUtc(x) ?? Infinity) - (deadlineUtc(y) ?? Infinity) || x.name.localeCompare(y.name));
    }
    return out;
  }

  // ---------- export ----------

  function icsEscape(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => "\\" + m);
  }

  /** RFC 5545: lines longer than 75 octets are folded with CRLF + space. */
  function foldLine(line) {
    const bytes = new TextEncoder().encode(line);
    if (bytes.length <= 75) return line;
    const out = [];
    let cur = "";
    let curLen = 0;
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length;
      if (curLen + n > (out.length ? 74 : 75)) {
        out.push(cur);
        cur = "";
        curLen = 0;
      }
      cur += ch;
      curLen += n;
    }
    out.push(cur);
    return out.join("\r\n ");
  }

  const icsTime = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

  /** Calendar file with one event per deadline, and reminders 7 days and 1 day before. */
  function toICS(apps, nowMs = Date.now()) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//apply-tracker//EN", "CALSCALE:GREGORIAN"];
    for (const a of apps) {
      const due = deadlineUtc(a);
      if (due === null || CLOSED.has(a.status)) continue;
      const title = `Deadline: ${a.name}${a.detail ? " (" + a.detail + ")" : ""}`;
      const desc = [`Status: ${STATUSES.find((s) => s.key === a.status).label}`,
        `Deadline as published: ${a.date} ${a.time} ${TIME_ZONES[a.tz]}`,
        a.link && `Link: ${a.link}`, a.notes].filter(Boolean).join("\n");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${a.id}@apply-tracker`,
        `DTSTAMP:${icsTime(nowMs)}`,
        `DTSTART:${icsTime(due - 30 * 60000)}`,
        `DTEND:${icsTime(due)}`,
        `SUMMARY:${icsEscape(title)}`,
        `DESCRIPTION:${icsEscape(desc)}`,
        ...(a.link ? [`URL:${a.link}`] : []),
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, "TRIGGER:-P7D", "END:VALARM",
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, "TRIGGER:-P1D", "END:VALARM",
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR");
    return lines.map(foldLine).join("\r\n") + "\r\n";
  }

  function csvCell(v) {
    let s = String(v ?? "");
    // A cell starting with = + - @ (or a tab/CR) is run as a formula by Excel and Sheets. Prefix it so it stays text.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCSV(apps) {
    const head = ["Type", "Name", "Programme / role", "Status", "Deadline date", "Deadline time", "Time zone", "Documents done", "Fee", "Currency", "Link", "Notes"];
    const rows = apps.map((a) => [KINDS[a.kind], a.name, a.detail, STATUSES.find((s) => s.key === a.status).label,
      a.date, a.time, TIME_ZONES[a.tz], a.docs.length ? `${a.docs.filter((d) => d.done).length}/${a.docs.length}` : "",
      a.fee || "", a.currency, a.link, a.notes]);
    return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  /** Read a JSON backup. Returns {apps, errors}; invalid entries are skipped and reported. */
  function fromJSON(text) {
    if (text.length > 5_000_000) return { apps: [], errors: ["That file is too large to be a backup from this page."] };
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { apps: [], errors: ["That file isn't valid JSON."] };
    }
    const list = Array.isArray(data) ? data : Array.isArray(data.applications) ? data.applications : null;
    if (!list) return { apps: [], errors: ["No list of applications found in that file."] };
    const apps = [];
    const errors = [];
    list.slice(0, 2000).forEach((raw, i) => {
      if (!raw || typeof raw !== "object" || !String(raw.name || "").trim()) {
        errors.push(`Entry ${i + 1} has no name and was skipped.`);
        return;
      }
      apps.push(normalise(raw));
    });
    return { apps, errors };
  }

  function toJSON(apps) {
    return JSON.stringify({ format: "apply-tracker", version: 1, applications: apps }, null, 2);
  }

  const api = {
    STATUSES, KINDS, TIME_ZONES, TEMPLATES, CLOSED,
    offsetMinutes, zonedToUtc, formatIn, create, normalise, safeLink, deadlineUtc, daysLeft, urgency, progress,
    upcoming, byStatus, toICS, toCSV, fromJSON, toJSON, foldLine,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Tracker = api;
})(typeof self !== "undefined" ? self : this);
