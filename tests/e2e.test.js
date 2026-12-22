const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

let chromium;
try { ({ chromium } = require("playwright")); } catch { chromium = null; }
const PAGE = "file://" + path.resolve(__dirname, "..", "index.html");

test("application tracker in a real browser", { skip: chromium ? false : "playwright not installed" }, async (t) => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (vp = { width: 1300, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: vp, timezoneId: "Asia/Kolkata", acceptDownloads: true });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); }); // CSP violations fail the run
    page.on("dialog", (d) => d.accept());
    await page.goto(PAGE);
    return page;
  };
  try {
    await t.test("add an Italian deadline and see it in IST", async () => {
      const page = await open();
      await page.click("#add");
      await page.fill("[name=name]", "Test University");
      await page.fill("[name=date]", "2030-03-15");
      await page.fill("[name=time]", "23:59");
      await page.selectOption("[name=tz]", "Europe/Rome");
      assert.match(await page.textContent("#ed-ist"), /16 Mar, 04:29 in India/);
      await page.click("#save");
      assert.match(await page.textContent("#next"), /Test University/);
      assert.match(await page.textContent("#next"), /04:29 IST \(23:59 Italy\)/);
    });

    await t.test("checklist progress shows on the card", async () => {
      const page = await open();
      await page.click("#add");
      await page.fill("[name=name]", "Docs test");
      await page.check("#docs li:nth-child(1) input");
      await page.check("#docs li:nth-child(2) input");
      await page.click("#save");
      assert.match(await page.textContent(".app"), /2 of 9 documents ready/);
    });

    await t.test("name is required, bad links rejected", async () => {
      const page = await open();
      await page.click("#add");
      await page.click("#save");
      assert.match(await page.textContent("#ed-error"), /Give the application a name/);
      await page.fill("[name=name]", "X");
      await page.fill("[name=link]", "javascript:alert(1)");
      await page.click("#save");
      assert.match(await page.textContent("#ed-error"), /http/);
    });

    await t.test("moving to Submitted removes it from Next deadlines", async () => {
      const page = await open();
      await page.click("#add");
      await page.fill("[name=name]", "Mover");
      await page.fill("[name=date]", "2030-01-01");
      await page.click("#save");
      await page.click(".app");
      await page.selectOption("[name=status]", "submitted");
      await page.click("#save");
      assert.doesNotMatch(await page.textContent("#next"), /Mover/);
      assert.match(await page.textContent('[data-status="submitted"]'), /Mover/);
    });

    await t.test("calendar export downloads a valid .ics", async () => {
      const page = await open();
      await page.click("#add");
      await page.fill("[name=name]", "Cal");
      await page.fill("[name=date]", "2030-05-01");
      await page.click("#save");
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ics")]);
      const text = fs.readFileSync(await dl.path(), "utf8");
      assert.match(text, /BEGIN:VEVENT/);
      assert.match(text, /SUMMARY:Deadline: Cal/);
    });

    await t.test("survives reload; delete works", async () => {
      const page = await open();
      await page.click("#add");
      await page.fill("[name=name]", "Keeper");
      await page.click("#save");
      await page.reload();
      assert.match(await page.textContent("#board"), /Keeper/);
      await page.click(".app");
      await page.click("#delete");
      assert.doesNotMatch(await page.textContent("#board"), /Keeper/);
    });

    await t.test("phone: page itself doesn't scroll sideways", async () => {
      const page = await open({ width: 390, height: 844 });
      await page.click(".more summary");
      await page.click("#sample");
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
    });

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
