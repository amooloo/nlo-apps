# Post-Op & Consents (`nlo-postop-consent.html`)

Print-ready post-op instruction sheets (10) and consents (12) for Next Level Orthodontics, in English and Spanish.
Redesigned from the ground up on 27 Dec 2026 (Apple-style: a library, a details panel, and the page itself shown
live as it will print). Stores no patient information: what is typed stays on the screen until Clear or the page
is closed. Only the language choice is remembered (`nlo-pc-lang`).

## Files
- `src/content.js`  **every word that prints**, English and Spanish, per document (`PC_DOCS`) plus the shared
  lines (`PC_TEXT`). This is the one place to change wording. A Spanish list is matched to the English list line
  by line; where a Spanish line is missing the English one prints.
- `src/app.js`      the app: library, sidebar search, details panel, the sheets (`build`, `lay`, `paginate`), printing.
- `src/app.css`     screen and paper styles. The sheets on screen are the sheets that print (US Letter, 96 px = 1 in,
  `@page` margin 0, margins inside the sheet). If a page runs onto another sheet, `lay(true)` tries slightly
  tighter spacing (`.snug`) and keeps it only when it saves a sheet.
- `src/icons.js`    line icons drawn for this app.
- `src/body.html`   the page shell.
- `src/inter-latin.woff2`  Inter (SIL Open Font License, `src/inter-LICENSE.txt`), built into the page so the
  sheets measure and print the same on every computer. No fonts or scripts are loaded from other sites.
- `src/logo.datauri` the black NLO logo for the letterhead.
- `tools/extract_from_legacy.py`  how the wording was moved out of the old single-file app (by script, nothing retyped).

## Build
    python3 build.py            # writes dist/nlo-postop-consent.html (+ dist/artifact/ for a preview)
    cp dist/nlo-postop-consent.html ../nlo-postop-consent.html

## Check (run after every change)
    python3 test/check.py       # needs: pip install playwright pypdf, and Playwright's Chromium

It opens the built page in Chromium and checks, for all 22 documents in both languages, that the printed wording is
the same as `test/legacy-print.json` (recorded from the old app on 27 Dec 2026), that no document needs more
sheets than it did, that nothing runs off a sheet, that the PDF has exactly the sheets shown, and how the fields,
tracker, Clear, language and search behave. **When wording is changed on purpose, update `legacy-print.json` to
match in the same change**, so the check keeps guarding everything else.

## What changed in what prints (27 Dec 2026)
- New letterhead and layout; wording unchanged.
- Yes/No questions (TAD consent, gingivectomy consent and post-op) now print, start unanswered, and print as
  empty boxes to tick by hand when left unanswered. Before, they never reached paper and started pre-ticked.
- Activation Days prints with the other fields; Turns per Day prints its words ("2 turns / day"), not "2".
- The visit Date starts on today.
- The section headings and "Page 1 of 2" follow the page language.
- Page 2 carries the document title and the patient's name.
- Footer website is thenextlevelorthodontics.com (was nextlevelortho.com).
- Saving as PDF from the print window names the file "Document - Patient - date".

## MARPE paces (28 Dec 2026, asked for by Dr. Akhavan)
The MARPE Activation sheet's "Swings per Day" has two slower paces besides 1, 2 and 3 a day:
- **1 swing every other day** (for after the suture releases or the gap opens): the tracker gives a box on the 1st, 3rd,
  5th... day and shows the days between as rest days.
- **2 swings / week (very slow)**: a box on the 1st and 4th day of each week counted from the visit date; the patient's
  page says "2 swings / week" (`printAs` in `content.js`).
With either one picked, the first instruction ("1-2 swings per day ... Do NOT skip days") is replaced by the matching
line in `slowSchedule` in `content.js` (English and Spanish), so the page does not contradict itself.

## Known wording gaps (not changed here; they need Dr. Akhavan's wording)
- Spanish MARPE / MSE consent: the Spanish list is an older version (8 items) than the English one (9), so the
  Spanish page mixes items and ends with one English line.
- Records & Photos consent: the five authorizations and the note have no Spanish.
- Mouthguard waiver prints "Orthodontist Signature"; the old screen (never printed) said Recipient / Parent-Guardian.
- A few subtitles that print are notes to staff ("Review all risks verbally with patient/RP, then print.").
- The clinical items listed in the October 2026 app review (MARPE screw numbers, who places MARPE TADs,
  retainer wear schedule, debond sheet) are still as they were.
