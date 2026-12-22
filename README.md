# apply-tracker

**A local-first application tracker for university, job and scholarship applications.**

Live demo: https://tanishqtule.github.io/apply-tracker/

![Application tracker interface](docs/screenshot.png)

The project is designed around a practical international-application problem: a deadline published in another time zone must be understood in the applicant's local time. Every deadline stores its source date, time and IANA time-zone name, then displays the matching time in India Standard Time (IST).

## Features

- Sort open applications by urgency and show overdue, upcoming and later deadlines.
- Track an application through configurable stages from research and preparation to submission and final outcome.
- Start from document checklist templates and customise the items for each application.
- Convert deadlines across time zones using the browser's `Intl.DateTimeFormat` time-zone database, including daylight-saving changes.
- Export reminders as an iCalendar (`.ics`) file for Google Calendar, Apple Calendar and Outlook.
- Export CSV for spreadsheets and JSON for backup/restore.
- Keep application data in browser storage; no account or server upload is required.

## Run locally

Open `index.html` in a browser, or start a local static server:

```bash
python3 -m http.server
```

Tests require Node.js 18 or newer:

```bash
npm install
npx playwright install chromium
npm test
```

## Time-zone handling

A deadline is stored as a calendar date, wall-clock time and IANA zone (for example, `Europe/Rome`). The app asks the browser's time-zone database to resolve the offset for that date, rather than hard-coding a fixed offset. This handles daylight-saving transitions. The displayed “days left” value is calculated on the IST calendar.

Calendar exports use UTC timestamps and RFC 5545 escaping and line-folding rules. Tests include daylight-saving boundaries and long calendar lines containing multibyte characters.

## Architecture

| File | Responsibility |
|---|---|
| `tracker.js` | Deadline conversion, sorting, checklist and export logic |
| `app.js` | Browser interface, state updates and storage |
| `index.html` / `style.css` | App structure and responsive design |
| `tests/` | Engine and browser-level tests |

## Data and privacy

Application details and document checklists can be sensitive. This project stores them locally in the browser; it does not provide account sync or server-side storage. Back up data to a secure location and avoid entering information on a shared device. Clearing site data removes local records.

## Scope

Checklist templates are starting points, not authoritative admissions advice. University requirements and deadlines vary by programme and intake. Confirm every deadline and document requirement on the institution's official admissions page.

## Learning notes and security

See [`docs/LEARNING.md`](docs/LEARNING.md) for a guided code walkthrough and [`SECURITY.md`](SECURITY.md) for the project's input-handling and reporting notes.

## Development transparency

AI-assisted code generation was used during parts of development. The repository includes tests and learning notes to support review and understanding of the implementation.

## License

MIT. See [`LICENSE`](LICENSE).
