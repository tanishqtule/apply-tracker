# Learning notes: apply-tracker

## Read in this order
1. `tracker.js` → `offsetMinutes` and `zonedToUtc`: the time-zone trick. Why is the correction done twice?
2. `daysLeft`, `urgency`, `upcoming`: what counts as "due".
3. `toICS`, `foldLine`, `toCSV`: file formats and their escaping rules.
4. `app.js`: rendering lists, the `<dialog>` editor, downloads with Blob URLs.

## Concepts to be able to explain
- [ ] UTC vs local time; why you store the original time zone, not just a converted time
- [ ] Daylight saving: why Italy is UTC+1 in winter and UTC+2 in summer, and India never changes
- [ ] RFC 5545 (iCalendar): VEVENT, VALARM, line folding
- [ ] CSV quoting rules
- [ ] Why `esc()` is used before putting user text into HTML (cross-site scripting)
- [ ] Why only `http(s)` links are accepted
- [ ] CSS grid `minmax(0, 1fr)`: the bug where a wide board stretched the whole page on phones
- [ ] Security: what the Content-Security-Policy in `index.html` blocks, why bar widths are set with `el.style.width` instead of `style=""`, and why imported data is rebuilt field by field (see SECURITY.md)

## My notes
_(write here as you go)_
