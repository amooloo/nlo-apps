# NLO Practice Health

The health of the practice on one page: production and collections, starts and conversion, patients, the schedule and
profit, against the staff-meeting goals and a year earlier. It began as a Claude dashboard on 27 Dec 2026; this is the
same page made into an NLO app.

Amir, 27 Dec 2026: he "should be the only one able to open it (no staff access)", with "the same password/security the
other NLO apps use now" (no separate login), and it should "keep working even if he stops using Claude".

## How it stays his

- **Sign-in:** the NLO Cases username and password, through the suite's shared layer (`../nlo-meeting-db.js`,
  `NLOM.forApp`), as in Month-End Numbers. Nothing is kept across a reload, NLO Cases' idle minutes lock it, and a login
  that is turned off is locked out at once. Only the **owner** login gets past the sign-in.
- **The database refuses everyone else too.** The numbers live on the NLO Cases system (`nlo-cases` Firestore) in
  `phData/<dataset>`, under the block "NLO Practice Health" at the end of `../nlo-cases-src/firestore.rules`: only the
  owner's login can read or write them, nobody can delete one, and every save first files the copy it replaces in
  `phLog/<dataset>_<time>` (added only, never changed). Marker: `meta/rules_ph_1`. Until those rules are published the
  page shows Dr. A a one-time card (Copy the new rules, paste in the Firebase console, Publish), like the other apps.
- **No number is in this repo or in the page.** The repo is public; the page is the layout and the sums only.
- **Counts and totals only, no patient names.** A numbers file is checked column by column against `PH_SETS`
  (`src/store.js`) before anything is saved; a column the page doesn't know is refused.
- The page allows only its own script (Content-Security-Policy with the script's SHA-256), the two shared files beside
  it and the pinned Firebase SDK; d3 is built in; it will not open inside another page. No Ask AISA on this page.
- Backups: the whole `nlo-cases` database is backed up daily with 7-day point-in-time recovery and the weekly locked
  copy, so these records are covered with nothing to add.

## The pieces

| File | What it is |
|---|---|
| `src/body.html`, `src/page.css`, `src/calcs.js`, `src/draws.js` | The dashboard as it was built in Claude: layout, sums (`dash.calc`) and drawings (`dash.draw`) |
| `src/runtime.js` | The small stand-in for Claude's dashboard runtime (`dash`), so that code runs by itself |
| `src/store.js` | The datasets and their columns, the numbers-file check, reading and saving `phData` |
| `src/app.js`, `src/shell.css`, `src/template.html` | Sign-in, the idle lock, the top bar, Update numbers, the rules card |
| `vendor/d3.min.js` | d3 7.9.0 (ISC licence), built into the page |
| `edge-parsers/` | The Python parsers that turned Edge's PDF exports into the datasets (to port for Manual upload) |

`python3 build.py` makes `dist/nlo-practice-health.html`; copy it to the repo root to publish.

## The numbers

Fifteen datasets (`PH_SETS`): twelve from Ortho2 Edge reports, NLO A/R's overview (`ar`) and QuickBooks' Profit and Loss
by month for this year and last (`qb`, `qbPrev`). They come in through **Update numbers → Choose a numbers file**:

    { "app": "nlo-practice-health", "v": 1, "made": "YYYY-MM-DD",
      "datasets": { "pm": { "rows": [...], "meta": [{ "label", "value" }], "asOf": "YYYY-MM-DD" },
                    "ar": { "raw": <NLO A/R overview> }, "qb": { "raw": <QuickBooks report> } } }

`raw` is NLO A/R's overview or QuickBooks' report as it came; the page's own loaders (`calcs.js`) turn it into rows. A
dataset whose numbers haven't changed is left alone; one that changed is replaced and the earlier copy kept.

## Still to build

- **Manual upload:** drop Edge's report PDFs in and have the page read them itself (as NLO A/R reads its report), with
  the same checks the parsers in `edge-parsers/` run, so no file from Claude is needed. Needs the real PDFs to build
  and check against. A profit and loss export from QuickBooks should come in the same way.
- **The monthly Edge pull** (and an Ortho2 feed, if Ortho2 grants one) writing to the same records.
- **Month by month history:** today a newer file replaces a whole dataset (the earlier copy is kept in `phLog`).
- NLO A/R's figures read straight from NLO A/R instead of a copy.

## Tests

    node test/unit.test.js                       # the file checks and every calc, on made-up numbers (60)
    # end to end on the Firebase emulators, a made-up office and made-up numbers (62):
    npm install firebase@10.12.2 firebase-tools playwright     # in test/ (node_modules is not committed)
    npx firebase emulators:start --only auth,firestore --project demo-nlo          # leave running
    (cd ../.. && python3 -m http.server 8770 --bind 127.0.0.1)                     # the repo, with the built page at its root
    NO_PROXY=localhost,127.0.0.1 CHROME=/usr/bin/google-chrome node test/e2e.mjs

`test/made-up-numbers.json` has the real files' shape and made-up figures (none of them comes from the practice's own).
