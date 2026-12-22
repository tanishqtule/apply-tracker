# Security

## Reporting a problem

Please use GitHub's **private vulnerability reporting** for this repository (Security tab → "Report a vulnerability") rather than a public issue. This is a student project maintained in spare time, so there's no guaranteed response time.

## What's in place

- A Content-Security-Policy allows scripts, styles, fonts and images from this site only (plus images the page generates itself), with no inline scripts or styles, so injected HTML can't run code or load anything from elsewhere.
- Fonts are served from this site, so no request goes to Google Fonts or any other third party. `<meta name="referrer" content="no-referrer">` stops the page address leaking to links you open.
- Anything you typed is escaped before it is put into the page.
- Your data never leaves your browser. There is no server, no account and no analytics.
- Imported backups are rebuilt field by field: ids, dates, time zones and types are checked, text is length-limited, and only `http(s)` links with no spaces or control characters are kept.
- CSV export prefixes cells starting with `=`, `+`, `-` or `@` so spreadsheet apps treat them as text, not formulas (CSV injection).
- Calendar (.ics) text is escaped so a name or link can't add extra calendar lines.
- CI runs `npm audit` on the dependencies, and the browser tests fail if the page triggers any Content-Security-Policy violation.

Dependabot checks for updates to dependencies and GitHub Actions every week.
