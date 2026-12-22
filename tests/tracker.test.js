const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../tracker.js");

const at = (iso) => Date.parse(iso);

test("Italian deadline in winter (CET, UTC+1) shown in IST", () => {
  // 15 March 2027 23:59 in Rome is before DST (starts 28 March 2027) → 22:59 UTC → 04:29 IST next day.
  const utc = T.zonedToUtc("2027-03-15", "23:59", "Europe/Rome");
  assert.equal(new Date(utc).toISOString(), "2027-03-15T22:59:00.000Z");
  assert.match(T.formatIn(utc, "Asia/Kolkata"), /16 Mar.*04:29/);
});

test("Italian deadline in summer (CEST, UTC+2)", () => {
  const utc = T.zonedToUtc("2027-07-15", "12:00", "Europe/Rome");
  assert.equal(new Date(utc).toISOString(), "2027-07-15T10:00:00.000Z");
});

test("IST has no daylight saving: always UTC+5:30", () => {
  assert.equal(T.offsetMinutes("Asia/Kolkata", at("2027-01-01T00:00:00Z")), 330);
  assert.equal(T.offsetMinutes("Asia/Kolkata", at("2027-07-01T00:00:00Z")), 330);
});

test("days left are counted on the IST calendar", () => {
  const a = T.create({ name: "X", date: "2027-03-15", time: "23:59", tz: "Asia/Kolkata" });
  assert.equal(T.daysLeft(a, at("2027-03-15T18:00:00Z")), 0); // 23:30 IST on the 15th: due today
  assert.equal(T.daysLeft(a, at("2027-03-14T18:30:00Z")), 0); // 00:00 IST on the 15th
  assert.equal(T.daysLeft(a, at("2027-03-14T18:29:00Z")), 1); // 23:59 IST on the 14th: tomorrow
});

test("an Italian 23:59 deadline falls on the next IST day", () => {
  const a = T.create({ name: "X", date: "2027-03-15", time: "23:59", tz: "Europe/Rome" });
  // Midday IST on the 15th: the deadline (04:29 IST on the 16th) is 1 calendar day away.
  assert.equal(T.daysLeft(a, at("2027-03-15T06:30:00Z")), 1);
});

test("urgency buckets", () => {
  const now = at("2027-03-01T06:30:00Z");
  const mk = (date, status = "preparing") => T.create({ name: "x", date, status });
  assert.equal(T.urgency(mk("2027-02-20"), now), "overdue");
  assert.equal(T.urgency(mk("2027-03-05"), now), "soon");
  assert.equal(T.urgency(mk("2027-03-25"), now), "month");
  assert.equal(T.urgency(mk("2027-06-01"), now), "later");
  assert.equal(T.urgency(mk("2027-02-20", "submitted"), now), "done"); // submitted: deadline no longer matters
  assert.equal(T.urgency(T.create({ name: "x" }), now), "none");
});

test("templates prefill an editable checklist", () => {
  const a = T.create({ name: "Uni", template: "italy-bachelor" });
  assert.ok(a.docs.some((d) => d.name.includes("CEnT-S")));
  assert.ok(a.docs.every((d) => d.done === false));
  assert.equal(T.progress(a), 0);
  a.docs[0].done = true;
  assert.ok(Math.abs(T.progress(a) - 1 / a.docs.length) < 1e-9);
  assert.equal(T.progress(T.create({ name: "y" })), null);
});

test("upcoming: open applications only, soonest first, across time zones", () => {
  const now = at("2027-01-01T00:00:00Z");
  const apps = [
    T.create({ name: "late", date: "2027-05-01" }),
    T.create({ name: "rome", date: "2027-02-01", time: "12:00", tz: "Europe/Rome" }), // 11:00 UTC
    T.create({ name: "ist", date: "2027-02-01", time: "15:00" }), // 09:30 UTC: earlier than rome
    T.create({ name: "closed", date: "2027-01-10", status: "rejected" }),
    T.create({ name: "sent", date: "2027-01-05", status: "submitted" }), // deadline no longer matters
    T.create({ name: "nodate" }),
  ];
  assert.deepEqual(T.upcoming(apps, now).map((u) => u.app.name), ["ist", "rome", "late"]);
});

test("byStatus groups every status, soonest deadline first, no-deadline last", () => {
  const g = T.byStatus([T.create({ name: "b" }), T.create({ name: "a", date: "2027-01-02" })]);
  assert.equal(Object.keys(g).length, T.STATUSES.length);
  assert.deepEqual(g.idea.map((a) => a.name), ["a", "b"]);
});

test("normalise rejects junk instead of trusting it", () => {
  const a = T.normalise({ name: "  X  ", kind: "spaceship", status: "won", date: "15/03/2027", time: "9pm", tz: "Mars/Base", link: "javascript:alert(1)", fee: -5 });
  assert.equal(a.name, "X");
  assert.equal(a.kind, "other");
  assert.equal(a.status, "idea");
  assert.equal(a.date, "");
  assert.equal(a.time, "23:59");
  assert.equal(a.tz, "Asia/Kolkata");
  assert.equal(a.link, ""); // only http(s) links are kept
  assert.equal(a.fee, 0);
});

test("ICS: valid structure, UTC times, two reminders, escaped text", () => {
  const a = T.create({ name: "Uni; Milan, Italy", detail: "BSc", date: "2027-03-15", time: "23:59", tz: "Europe/Rome", status: "preparing" });
  const ics = T.toICS([a], at("2027-01-01T00:00:00Z"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.match(ics, /DTEND:20270315T225900Z/);
  assert.match(ics, /SUMMARY:Deadline: Uni\\; Milan\\, Italy \(BSc\)/);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.match(ics, /TRIGGER:-P7D/);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test("ICS skips closed applications and ones without a date", () => {
  const ics = T.toICS([T.create({ name: "a", date: "2027-01-01", status: "offer" }), T.create({ name: "b" })]);
  assert.ok(!ics.includes("BEGIN:VEVENT"));
});

test("long lines are folded without splitting a multi-byte character", () => {
  const folded = T.foldLine("DESCRIPTION:" + "₹".repeat(40));
  for (const part of folded.split("\r\n")) assert.ok(new TextEncoder().encode(part).length <= 75);
  assert.equal(folded.replace(/\r\n /g, ""), "DESCRIPTION:" + "₹".repeat(40));
});

test("CSV quotes commas, quotes and newlines", () => {
  const csv = T.toCSV([T.create({ name: 'Say "hi", ok', notes: "line1\nline2" })]);
  assert.match(csv, /"Say ""hi"", ok"/);
  assert.match(csv, /"line1\nline2"/);
});

test("JSON round trip, and bad files are reported, not crashed on", () => {
  const apps = [T.create({ name: "A", template: "job", date: "2027-02-02" })];
  const back = T.fromJSON(T.toJSON(apps));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.apps, apps);
  assert.match(T.fromJSON("{oops").errors[0], /isn't valid JSON/);
  assert.match(T.fromJSON('{"a":1}').errors[0], /No list/);
  const partial = T.fromJSON('[{"name":"ok"},{"nope":1}]');
  assert.equal(partial.apps.length, 1);
  assert.match(partial.errors[0], /Entry 2/);
});

test("imported data can't inject HTML or calendar lines", () => {
  const { apps } = T.fromJSON(JSON.stringify([{
    id: '"><img src=x onerror=alert(1)>', name: "X", kind: "constructor", tz: "toString",
    link: "https://example.com\r\nBEGIN:VEVENT", created: "nonsense",
  }]));
  const a = apps[0];
  assert.match(a.id, /^[a-z0-9]+$/i);
  assert.equal(a.kind, "other");
  assert.equal(a.tz, "Asia/Kolkata");
  assert.equal(a.link, "");
  assert.ok(!Number.isNaN(Date.parse(a.created)));
});

test("CSV cells that look like formulas are kept as text", () => {
  const a = T.normalise({ name: "=HYPERLINK(\"http://evil\")", notes: "+1 2", detail: "@sum" });
  const row = T.toCSV([a]).split("\r\n")[1];
  assert.ok(row.includes(`"'=HYPERLINK(""http://evil"")"`), row);
  assert.ok(row.includes("'+1 2") && row.includes("'@sum"), row);
});

test("safeLink accepts normal links and rejects tricks", () => {
  assert.equal(T.safeLink("https://www.polimi.it/en "), "https://www.polimi.it/en");
  for (const bad of ["javascript:alert(1)", "https://a b.com", "data:text/html,x", "https://x\u0000y"]) assert.equal(T.safeLink(bad), "", bad);
});
