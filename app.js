(function () {
  "use strict";
  // Bar widths are set through the DOM rather than inline style attributes, so the
  // page's Content-Security-Policy can forbid inline styles.
  const applyWidths = (root) => { for (const el of root.querySelectorAll("[data-w]")) el.style.width = el.dataset.w + "%"; };
  const T = window.Tracker;
  const STORE = "apply-tracker:v1";
  const IST = "Asia/Kolkata";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let apps = load();
  let filter = "all";
  let editing = null; // application being edited (a copy), or null

  function load() {
    try {
      const { apps: list } = T.fromJSON(localStorage.getItem(STORE) || "[]");
      return list;
    } catch {
      return [];
    }
  }
  function save() {
    try { localStorage.setItem(STORE, T.toJSON(apps)); } catch { /* storage unavailable */ }
  }

  // ---------- lists ----------

  function whenText(days) {
    if (days === null) return "";
    if (days < -1) return `${-days} days ago`;
    if (days === -1) return "yesterday";
    if (days === 0) return "today";
    if (days === 1) return "tomorrow";
    return `in ${days} days`;
  }

  function dueLine(a, now) {
    const due = T.deadlineUtc(a);
    if (due === null) return "";
    const ist = T.formatIn(due, IST);
    const own = a.tz !== IST ? ` (${a.time}, ${T.TIME_ZONES[a.tz]})` : "";
    return `${ist} IST${own}, ${whenText(T.daysLeft(a, now))}`;
  }

  function progressHtml(a) {
    const p = T.progress(a);
    if (p === null) return "";
    const done = a.docs.filter((d) => d.done).length;
    return `<div class="bar" aria-hidden="true"><i data-w="${Math.round(p * 100)}"></i></div>
      <span class="bar-label">${done} of ${a.docs.length} documents ready</span>`;
  }

  function render() {
    const now = Date.now();
    const shown = apps.filter((a) => filter === "all" || a.kind === filter);

    const next = T.upcoming(shown, now).slice(0, 6);
    $("next").innerHTML = next.length
      ? next.map(({ app: a, days, urgency }) => `
        <li class="u-${urgency}" data-id="${a.id}" tabindex="0">
          <p class="when">${esc(days < 0 ? "Overdue, " + whenText(days) : whenText(days)[0].toUpperCase() + whenText(days).slice(1))}</p>
          <p class="name">${esc(a.name)}</p>
          <p class="meta">${esc(T.formatIn(T.deadlineUtc(a), IST))} IST${a.tz !== IST ? ` (${esc(a.time)} ${esc(T.TIME_ZONES[a.tz])})` : ""}</p>
        </li>`).join("")
      : '<li class="empty">No open deadlines. Add an application with a deadline date to see it here.</li>';

    const groups = T.byStatus(shown);
    $("board").innerHTML = T.STATUSES.map((s) => `
      <div class="col" data-status="${s.key}">
        <h3>${s.label}<span>${groups[s.key].length}</span></h3>
        <div class="cardlist">${groups[s.key].map((a) => `
          <button type="button" class="app u-${T.urgency(a, now)}" data-id="${a.id}">
            <span class="kind">${esc(T.KINDS[a.kind])}</span>
            <span class="name">${esc(a.name)}</span>
            ${a.detail ? `<span class="detail">${esc(a.detail)}</span>` : ""}
            ${a.date ? `<span class="due">${esc(dueLine(a, now))}</span>` : ""}
            ${progressHtml(a)}
          </button>`).join("")}</div>
      </div>`).join("");
    applyWidths($("board"));

    const kinds = ["all", ...Object.keys(T.KINDS).filter((k) => apps.some((a) => a.kind === k))];
    document.querySelector(".filters").innerHTML = kinds.map((k) =>
      `<button type="button" data-kind="${k}" aria-pressed="${k === filter}">${k === "all" ? "All" : T.KINDS[k]}</button>`).join("");
  }

  // ---------- editor ----------

  const form = $("ed-form");
  for (const [k, v] of Object.entries(T.KINDS)) form.kind.add(new Option(v, k));
  for (const s of T.STATUSES) form.status.add(new Option(s.label, s.key));
  for (const [k, v] of Object.entries(T.TIME_ZONES)) form.tz.add(new Option(v, k));
  for (const [k, t] of Object.entries(T.TEMPLATES)) form.template.add(new Option(t.label, k));

  function open(a) {
    const isNew = !a;
    editing = isNew ? T.create({ template: "italy-bachelor" }) : structuredClone(a);
    editing.isNew = isNew;
    $("ed-title").textContent = isNew ? "New application" : "Edit application";
    for (const f of ["name", "detail", "kind", "status", "date", "time", "tz", "link", "notes", "currency"]) form[f].value = editing[f] ?? "";
    form.fee.value = editing.fee || "";
    form.template.value = "italy-bachelor";
    $("tpl-row").hidden = !isNew;
    $("delete").hidden = isNew;
    $("ed-error").textContent = "";
    drawDocs();
    showIst();
    $("editor").showModal();
    form.name.focus();
  }

  function drawDocs() {
    $("docs").innerHTML = editing.docs.map((d, i) => `
      <li><input type="checkbox" data-i="${i}" ${d.done ? "checked" : ""} aria-label="${esc(d.name)} ready">
      <span class="${d.done ? "done" : ""}">${esc(d.name)}</span>
      <button type="button" data-del="${i}" aria-label="Remove ${esc(d.name)}">×</button></li>`).join("")
      || '<li><span class="done">No documents yet.</span></li>';
  }

  function showIst() {
    const date = form.date.value;
    if (!date || form.tz.value === IST) { $("ed-ist").textContent = ""; return; }
    const utc = T.zonedToUtc(date, form.time.value || "23:59", form.tz.value);
    $("ed-ist").textContent = `That's ${T.formatIn(utc, IST)} in India.`;
  }

  form.addEventListener("input", (e) => {
    if (["date", "time", "tz"].includes(e.target.name)) showIst();
    if (e.target.name === "template" && editing.isNew) {
      editing.docs = T.TEMPLATES[form.template.value].docs.map((name) => ({ name, done: false }));
      drawDocs();
    }
  });
  $("docs").addEventListener("change", (e) => {
    if (e.target.dataset.i === undefined) return;
    editing.docs[+e.target.dataset.i].done = e.target.checked;
    drawDocs();
  });
  $("docs").addEventListener("click", (e) => {
    if (e.target.dataset.del === undefined) return;
    editing.docs.splice(+e.target.dataset.del, 1);
    drawDocs();
  });
  const addDoc = () => {
    const name = $("new-doc").value.trim();
    if (!name) return;
    editing.docs.push({ name, done: false });
    $("new-doc").value = "";
    drawDocs();
  };
  $("add-doc").addEventListener("click", addDoc);
  $("new-doc").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addDoc(); } });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!form.name.value.trim()) {
      $("ed-error").textContent = "Give the application a name.";
      form.name.focus();
      return;
    }
    if (form.link.value.trim() && !T.safeLink(form.link.value)) {
      $("ed-error").textContent = "Links need to start with http:// or https:// and can't contain spaces.";
      form.link.focus();
      return;
    }
    const fields = Object.fromEntries(["name", "detail", "kind", "status", "date", "time", "tz", "link", "notes", "currency", "fee"].map((f) => [f, form[f].value]));
    const updated = T.normalise({ ...editing, ...fields });
    const i = apps.findIndex((a) => a.id === updated.id);
    if (i >= 0) apps[i] = updated; else apps.push(updated);
    save();
    $("editor").close();
    render();
  });
  $("cancel").addEventListener("click", () => $("editor").close());
  $("delete").addEventListener("click", () => {
    if (!confirm(`Delete "${editing.name}"? This can't be undone.`)) return;
    apps = apps.filter((a) => a.id !== editing.id);
    save();
    $("editor").close();
    render();
  });

  // ---------- page events ----------

  $("add").addEventListener("click", () => open(null));
  // Close the "More" menu after any choice in it.
  document.querySelector(".menu").addEventListener("click", () => document.querySelector(".more").removeAttribute("open"));
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-id]");
    if (el && !e.target.closest("dialog")) open(apps.find((a) => a.id === el.dataset.id));
    const f = e.target.closest("[data-kind]");
    if (f) { filter = f.dataset.kind; render(); }
  });
  $("next").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.dataset.id) open(apps.find((a) => a.id === e.target.dataset.id));
  });

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $("ics").addEventListener("click", () => {
    if (!T.upcoming(apps, 0).length) return alert("Add a deadline date to at least one open application first.");
    download("application-deadlines.ics", T.toICS(apps), "text/calendar");
  });
  $("csv").addEventListener("click", () => download("applications.csv", T.toCSV(apps), "text/csv"));
  $("backup").addEventListener("click", () => download("applications-backup.json", T.toJSON(apps), "application/json"));
  $("restore").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const { apps: loaded, errors } = T.fromJSON(await file.text());
    if (!loaded.length) alert(errors[0] || "No applications found in that file.");
    else if (confirm(`Replace your ${apps.length} application(s) with ${loaded.length} from the file?${errors.length ? `\n\n${errors.length} entries were skipped.` : ""}`)) {
      apps = loaded;
      save();
      render();
    }
    e.target.value = "";
  });
  $("sample").addEventListener("click", () => {
    if (apps.length && !confirm("Add sample applications to your list? They're marked 'Sample' so you can delete them later.")) return;
    const d = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    apps.push(
      T.create({ name: "Sample university A", detail: "BSc Computer Engineering", template: "italy-bachelor", status: "preparing", date: d(5), time: "23:59", tz: "Europe/Rome" }),
      T.create({ name: "Sample university B", detail: "BSc Data Science", template: "italy-bachelor", status: "idea", date: d(40), tz: "Europe/Rome" }),
      T.create({ name: "Sample company", detail: "Software intern", kind: "job", template: "job", status: "submitted", date: d(-3) }),
      T.create({ name: "Sample scholarship", kind: "scholarship", template: "scholarship", status: "preparing", date: d(18), time: "17:00" }),
    );
    save();
    render();
  });

  render();
  setInterval(render, 60 * 1000); // keep "in N days" current if the tab stays open
})();
