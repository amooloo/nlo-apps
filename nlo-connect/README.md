# NLO Connect

Claude's own secure connection to Dr. A's NLO apps, so Claude can answer questions ("what's being delivered this week?",
"which supplies are low?", "who's clocked in?") and make the few case changes he asks for ("move Jane's delivery to Friday").

Amir, 13–14 Dec 2026: "Is there any secure way where I can give you some sort of like login specifically to you … give me
reports" / "I want them all to be connected. So you can just answer my questions." / "if I tell you to change the date for
delivery for this patient … you're not gonna do anything that is like irreversible."

## How it stays safe

- **Only Dr. A gets in.** Claude connects with OAuth 2.1 and PKCE; Google checks the account, and only the email set at
  deploy (`ALLOW_EMAILS`) is let in. Only Claude's own sign-in address can register. Sign-ins last 30 days; raising
  `TOKEN_VERSION` ends every one at once.
- **Inside the covered Google project.** It runs on Cloud Run in `nlo-cases` (Google Cloud BAA, Oct 2026), with its keys in
  Secret Manager. Nothing goes to any other company. It logs no request contents.
- **It never has the office key.** NLO Cases writes it a small sealed copy of each case (`rpt/<case>`, `src/report.js`):
  first name and last initial, kind of case, stage and its steps, who's on it, the dates, the lab. No chart #, notes,
  instructions, Rx, photos, phone numbers or emails.
- **Changes are narrow and reversible.** Only a case's delivery date, delivery time, due date, stage and who's assigned, one
  case at a time, only open cases, only after Dr. A confirms (`confirmed: true`). The request goes into the office inbox
  sealed to the inbox key; an open NLO Cases app applies it like a person's save, so the case history keeps the copy it
  replaced (Saved versions can restore it). The app refuses a value someone changed since, the last step (completing is a
  person's), a step that needs something first, and any other field. Every request is logged with its old and new value
  (`cxlog`, sealed), and `undo_change` puts the old value back.
- **Office Calendar: add and change, never delete.** Claude can add an event or a task and change an event's or task's
  title, dates, time or notes, only after Dr. A confirms. Time off, HR entries, holidays and birthdays can't be changed,
  and HR entries aren't shown at all. Before a change, the entry's whole earlier copy goes into the sealed log; the change
  only goes in if nobody edited the entry since it was read; `undo_change` puts the earlier copy back (and leaves it alone
  if someone edited it again since). An entry Claude added is taken off in the Office Calendar itself.
- **Month-End Numbers: read, and fill only with Dr. A's yes.** One month at a time, only the app's own boxes (each TC's
  new-patient outcomes and starts; production and collections; patients at month end; accounts). `month_end_fill` first
  shows each box with its old and new value and saves nothing; it saves only when called again with `confirmed: true`
  after his yes, only if nobody changed the month since Claude read it, never a month marked complete. The totals are
  worked out exactly as the app does (the tests compare them with `month-end.html`), so the Staff Meeting Hub's KPI tiles
  follow by themselves. Each section's "filled by" line says "Dr. A via Claude". The whole earlier copy goes into the
  sealed log and `undo_change` puts it back. Practice totals only: no patient names.
- **Staff Meeting Hub: add a topic to the agenda** (Amir, 24 Dec 2026: "I need you to be able to add stuff to the agenda as
  I go along when I brainstorm and I talk to you."). `meeting_topic_add` puts one topic on the coming meeting's agenda (or a
  running meeting's list) the way the Hub's own bar does for Dr. A: a new record in `mtgInbox`, sorted with the Hub's rules
  (`agenda.mjs`; the tests run the Hub's own code beside it). His ask is the yes, so there is no `confirmed` step; Claude
  reads back what it added. It only ever makes a new record, so other topics and anything being typed in the Hub at that
  moment can't be touched; a topic already there isn't added twice. The topic and its sealed log line go in together.
  `undo_change` takes it off unless someone changed or handled it since: the record is emptied (its stamps stay), which the
  Hub reads as not there. No patient names. Meetings, minutes, to-dos and decisions stay read only.
- **Staff Meeting Hub: take a topic off the agenda** (Amir, 24 Dec 2026: "take stuff off the agenda, the old ones").
  `meeting_topic_off` closes one open topic, whoever raised it, as the Hub's own "Resolved" button does: it moves to
  "Resolved & closed" with today's date, and with what came of it when he said so. Nothing is deleted; `undo_change` or the
  Hub's Reopen puts it back. His ask is the yes, but words that fit no topic, or more than one, change nothing. Only the
  topic's status, outcome and push date are written, and only if nobody changed it since it was read. Topics on the list of
  a meeting that's running are left to the Hub's Run screen.
- **Staff Meeting Hub: tags on agenda topics** (Amir, 27 Dec 2026: a way to tag agenda topics by area, Financial, Front
  desk, Clinical, New patients ..., "so related topics can be pulled together and discussed as a group"). The tags are the
  Hub's own (Hub 3.1): a topic carries a short list of tag ids, and the tag list is kept by Dr. A in the Hub's Settings
  (`mtgState/config.tags`; until he changes it, the starting eight: Financial, Front desk, Scheduling, New patients,
  Clinical, Lab, Marketing, Team). `meeting_topic_add` takes `tags` (left out, the Hub's own keyword rules suggest them,
  as its bar does; `agenda.mjs` carries the Hub's list and rules word for word and the tests compare the two).
  `meetings` returns the tag list, each topic's tags and the waiting topics grouped by tag. `meeting_topic_tags` puts tags
  on one topic that is already there or takes them off, as the Hub's tag picker does: his ask is the yes; only that
  topic's `tags` is written, only if nobody changed the topic since it was read; words that fit no topic or several, or a
  tag that isn't on the list, change nothing. A tag is never made here: the list is his. Logged sealed with the tags it
  had; `undo_change` puts those back unless its tags were changed since.
  To turn it on: the Hub page is live from main; redeploy NLO Connect (`./deploy.sh` in Cloud Shell), then reconnect it
  in Claude. No rules change (the Hub's rules don't restrict a record's fields).
- **Staff Meeting Hub: core values, the bigger buckets** (Amir, 27 Dec 2026: "the four core values are the bigger buckets,
  the small ones are more functional buckets, so I want both" ... "We literally say everything we do is guided by them").
  Hub 3.2: every topic belongs under one of the four (Great Finish, Great Hospitality, Great Accountability, Great
  Communication; `value`, one id), with its tags as the areas inside it. `meeting_topic_add` takes `core_value` (left out,
  the Hub's own rules suggest one when the wording is clear); `meetings` returns `coreValues`, each topic's core value and
  `waitingByCoreValue`; `meeting_topic_tags` sets or takes off a topic's core value together with its tags: the same
  write (only `value` and `tags`), sealed log and undo. The four are fixed; Dr. A can reword a name in the Hub's Settings.
- **No deletes.** Its Google role can read, add and update Firestore documents, with no delete permission at all, and
  there are no delete tools. (Google can't limit the update permission to one collection, so the code does: the only
  updates it makes are to an Office Calendar entry, NLO Inventory's cart and orders as below, a
  Month-End month, and an agenda topic being taken off or put back or having its core value and tags set.)
- **Staff Hub: a sealed copy only Dr. A's connection can open.** `staff_list` reads the roster (`hubRoster/live`: names and
  roles). `staff_details` reads the one copy an unlocked Staff Hub writes (`hubRpt/digest`), sealed in his browser to NLO
  Connect's own key: the rules let only his login write it and no login read it, not even his; the key that opens it is in
  Secret Manager, and only his Google account gets into NLO Connect. It holds each person's work record and his notes (15 Dec
  2026) and, since 24 Dec 2026 (Amir: "you can have more information in there"), phone numbers and emails (from the profile,
  else the new-hire record or job application, each marked with where it came from), performance reviews and incident
  write-ups. Reviews and write-ups are kept apart from the staff list in the copy and come out only for one named person with
  `reviews: true`. Read only. Never pay, Social Security or bank numbers, birth year, home address, emergency contacts,
  paperwork, ID copies or signatures; in the typed text of reviews and write-ups, anything shaped like a Social Security, card
  or account number is left out (other words stay as he typed them). Staff Hub's own data stays in `nlo-staff-hub`, which NLO
  Connect can't reach. After a change to what the copy holds: merge (the page is served from main), deploy, then load Staff Hub
  once, unlocked.
- **NLO Inventory: the cart and placing orders** (Amir, 14 Dec 2026: "Need you to be able to add to the cart and send
  emails for the ones I approve (place the order) and then move them ordered."). Done the way the app's own buttons do it
  (`invcart.mjs` is ported from `nlo-inventory-src`, and the tests run the app's own code beside it): `cart_add` and
  `cart_change` as Dr. A (his adds carry his OK); `order_email` writes the vendor's email word for word as the app's Email
  button does, and sends nothing; Claude shows Dr. A the whole email and sends it from his Gmail only on his yes to it;
  `mark_ordered` then does what "It's ordered" does: the lines leave the cart and become one open order, stamped as ordered
  by Dr. A, in one step with the change counter the alert script watches (and the "ordered" alert email when alerts are on).
  Every one needs `confirmed: true` after his yes, is logged sealed, and `undo_change` takes it back (an order is voided and
  its lines go back in the cart). Stock counts, vendors and prices stay with the app.
- **NLO Inventory: receiving** (Amir, 15 Dec 2026: "can you work on being able to move orders to received through your
  connector?"). `inventory_orders` now lists each open order's lines (qty, what it adds to stock, the price the Receive
  dialog would show). `mark_received` does what the app's Receive does, as Dr. A, in one Firestore commit: the order is
  received (stamped Dr. A, now), stock goes up by what came (a case of 10 adds 10 boxes), the dollars go in the activity log
  (receipt, shipping, tax: the budget reads them), the price paid is remembered on the supply for that vendor, a line that
  came short leaves a backorder for the rest, and the "received" alert goes out when alerts are on. Lines left out came as
  ordered. `count: false` is "Mark received, don't count". Only with `confirmed: true` after Dr. A's yes; logged sealed;
  `undo_change` reopens it as "Reopen (undo the receive)" does (stock and dollars taken back from the log entries) and
  voids the backorder it made if nobody touched it. The tests run the app's own `receiveOrder` and `planReopen` beside it.
- **NLO A/R: read only, notes included** (Amir, 16 Dec 2026: "can you give yourself access so you can use those going
  forward?"). Accounts are first name and last initial. From the A/R page's copy v3, each logged step carries the note as
  written in A/R (up to 500 characters on the 90-day log, 300 on an account's last 20 steps) with phone numbers, email
  addresses and long numbers taken out; a name typed into a note stays as typed. There are no A/R write tools.
- **NLO Time Off and staff benefits: read only** (Amir, 18 Dec 2026: "can you make a connector so it actually connects
  directly to staff benefits?" … "And time off request and staff benefits."). Time Off's records are sealed to its HR key,
  so an open Time Off page of someone who approves time off writes one copy, sealed to NLO Connect's key (`toRpt/digest`):
  balances, opening balances and adjustments (their notes with phone numbers, emails and long numbers taken out), the
  statement since Jan 1 last year, the year-end figure, requests by kind and date, the policy, and Celebrate Primary Care,
  401(k) and scrubs. Never request notes, HR notes, scrubs reasons or forms. There are no Time Off write tools.
  To turn it on: merge, publish the rules (NLO Cases as the owner → "One-time update: security rules": it shows until
  `meta/rules_20261218` reads), redeploy NLO Connect (`./deploy.sh` in Cloud Shell), then open Time Off once as Dr. A.
- **Read only:** Time Clock, Staff Hub's roster, the Staff Meeting Hub's action items, decisions and meetings, and
  Onboarding (training plans and progress, `onbPeople`, `onbMods`, `onbTracks`, `onbState/settings`; new hires as first
  name and last initial; quiz answers, sign-off notes, feedback and the paperwork in Staff Hub are never read). Amir, 14 Dec
  2026: "include the onboarding … give me a summary of what needs to be done for that day."
- The Office Calendar and the Staff Meeting Hub work here once each is moved onto the NLO Cases system (its Admin
  settings → "Move to the NLO Cases system"). Until then their data is in the older `nlo-inventory` database, outside this
  project, and the tools say so instead of reading it.

## Tools

| Tool | What it does |
|---|---|
| `cases_overview` | Open cases by kind and stage; deliveries in 7 days; dates passed with the case open; not shipped yet |
| `find_cases`, `upcoming`, `case_details` | Look cases up |
| `change_case`, `change_status`, `undo_change`, `recent_changes` | The case changes above |
| `inventory_low_stock`, `inventory_search`, `inventory_orders`, `inventory_cart` | NLO Inventory (read) |
| `cart_add`, `cart_change`, `order_email`, `mark_ordered`, `mark_received` | NLO Inventory's cart, placing an order and receiving it (`undo_change` and `recent_changes` cover these too) |
| `timeclock_today` | Who clocked in today |
| `staff_list` | Staff names and roles (Staff Hub) |
| `staff_details` | Staff Hub (read): phone, email, work record, color, certifications, topics to discuss and Dr. A's notes; with a name and `reviews: true`, that person's performance reviews and incident write-ups |
| `staff_add_note` | Staff Hub: add one new note about someone, after Dr. A's yes (append only) |
| `meeting_actions`, `meeting_decisions`, `meetings` | Staff Meeting Hub (read); `meetings` also gives the four core values and the Hub's tag list, each topic's core value and tags, and the waiting topics under each |
| `meeting_topic_add` | Staff Meeting Hub: put a topic on the coming meeting's agenda when Dr. A asks (`undo_change` and `recent_changes` cover it too) |
| `meeting_topic_off` | Staff Meeting Hub: take a topic off the coming meeting's agenda when Dr. A asks, kept under "Resolved & closed" (`undo_change` puts it back) |
| `meeting_topic_tags` | Staff Meeting Hub: set one agenda topic's buckets when Dr. A asks: its core value (one of the four) and its tags, from the Hub's own lists (`undo_change` puts back what it had) |
| `month_end`, `month_end_fill` | Month-End Numbers: a month (or a year) with its totals, the boxes still empty and where each is in Edge, and the Staff Meeting Hub tiles it fills; fill boxes with Dr. A's yes |
| `ar_overview`, `ar_accounts`, `ar_trends`, `ar_account_history`, `ar_activity`, `ar_activity_detail` | NLO A/R, read only, from the sealed copy an open A/R page writes (`arRpt/digest`, `../nlo-ar-src/src/rpt.js`): totals and goals, accounts, trends, each account's last 20 steps, who did the work, and (`ar_activity_detail`, A/R copy v3) every step of the last 90 days with its account and note |
| `calendar_list`, `calendar_add`, `calendar_change` | Office Calendar (`undo_change` and `recent_changes` cover these too); `calendar_list` also lists birthdays, holidays, who is out and admin days (read only) |
| `cadence_overview`, `cadence_lists`, `cadence_setup` | Cadence, read only (once moved onto the NLO Cases system): for a period, each person's lists due, certified on time, certified late and not done (who is behind), the lists missed most, today's past-due lists and lists nobody has, Cadence's own 30-day score; the lists themselves; checklists, duties and holders, and who is out on Cadence's board vs. the Office Calendar |
| `cadence_lines` | Cadence, read only: the lines on one checklist, the day it comes up, its due time and who gets it |
| `cadence_line_add` | Cadence: add a line to the end of a checklist, only with Dr. A's yes (called first without `confirmed`, it changes nothing and shows the line, the checklist, who gets it and its lines now). Lists already made stay as they are; the next ones have the line (`undo_change` takes it off, `recent_changes` lists it) |
| `cadence_week_split` | Cadence: spread a weekly checklist's lines over two to four office days, one checklist per day ("<name> (Monday)" ...), with the same duty and due time, only with Dr. A's yes (two steps, as above). Every line goes to exactly one day; the old checklist is archived whole, so past lists and scores stay (`undo_change` turns it back). In the on-time score the day lists count as one list a week, each its share (`nloShare`, the same function in `cadence.html`, `staff-meeting.html` and `cadence.mjs`), as long as they keep the day in their names |
| `cadence_assign`, `cadence_duty`, `cadence_mark_out` | Cadence changes, each only with Dr. A's yes (called first without `confirmed`, they change nothing and show who gets which lists on which day): give a day's lists to someone or take them off (back to the team); make someone a duty's holder for the quarter; mark someone out on Cadence's board and take that day's open lists off them. One commit each, with Cadence's activity log; never a delete (`undo_change` and `recent_changes` cover these too) |
| `timeoff_balances`, `timeoff_statement`, `timeoff_requests`, `timeoff_policy`, `staff_benefits` | NLO Time Off and staff benefits, read only, from the sealed copy an open Time Off page of someone who approves time off writes (`toRpt/digest`, `../nlo-timeoff-src/src/rpt.js`): each person's balances, opening balance, adjustments, this year's earned and used, the Dec 31 figure and statement; every request from Jan 1 last year (no notes); the policy; Celebrate Primary Care, 401(k) and scrubs. No HR notes, request notes, scrubs reasons or forms |
| `kb_search`, `kb_section` | The AISA office manual, read live from the AISA worker (read only): search it, or read a whole section |
| `onboarding_today` | Onboarding: for each new hire in training, what's due today (or a given date) with the items left, what's behind, what waits for a trainer's sign-off, what they finished that day and what's due the next office day |
| `onboarding_progress` | Onboarding: each new hire's plan, trainer, training day, percent done and modules behind; with a name, every module on the plan |

**The AISA manual.** `kb_search` and `kb_section` ask the AISA worker (`/kb-search`, `/kb-section`, worker 2.9.1+) with a
read-only key, so Claude always reads the same manual version the staff's AISA answers from; nothing is copied. The key
lives in Secret Manager as `nlo-connect-aisa-key` (made by `deploy.sh`) and in the worker as the secret `KB_READ_KEY`.
To turn it on: paste the new `aisa-worker.js` into Cloudflare and deploy, add `KB_READ_KEY` there (`deploy.sh` prints the
command that shows the key), and run `./deploy.sh` again. Until both are done the two tools say what is missing.

## Turning it on (Dr. A, about 15 minutes, once)

1. **Make the Google sign-in for it.** In the Google Cloud console for `nlo-cases`, APIs & Services → OAuth consent screen:
   External, app name "NLO Connect", your email, and add yourself as a test user. Then Credentials → Create credentials →
   OAuth client ID → Web application, with this authorized redirect URI:
   `https://nlo-connect-1050188201609.us-east1.run.app/oauth/google`. Keep the client ID and secret for step 2.
2. **Deploy.** Open Cloud Shell in the same project, then:
   `git clone https://github.com/amooloo/nlo-apps && cd nlo-apps/nlo-connect && git checkout nlo-connect && ./deploy.sh`
3. **Publish the new rules.** Merge the `nlo-connect` branch so the new NLO Cases page is live, then open NLO Cases as the owner → Team & security → "One-time update: security rules" → copy,
   publish, Check again. From then on every save writes its report copy, and your app writes the copies for every open case.
4. **Add it to Claude.** Settings → add a custom connector with the address
   `https://nlo-connect-1050188201609.us-east1.run.app/mcp`, then sign in with your Google account.

Changes go into NLO Cases the next time it's open on an office computer.

## Tests

`node test/run.mjs` — no network. Checks the sealing against NLO Cases' own `core.js`, the office app's checks on a change
(`report.js`), the whole sign-in, the tools, a case change made, checked and undone, and Office Calendar entries added,
changed and undone, and agenda topics added and taken off beside the Hub's own code.

## Not included yet

- **Staff Hub's paperwork, pay and the rest of its new-hire and candidate records** (its own project, `nlo-staff-hub`, sealed): not included.
- **Apps still in `nlo-inventory`'s Realtime Database** (outside the covered project): once moved, as above.
- **Leads, IPR Tracker, Letters**: sealed like cases; each needs its own report copy first.
- **Time Off forms** (complaints, salary advance and the rest; some sealed to Dr. A alone): never in the Time Off copy.
- **Vault**: never.
- **Lab PC apps** (Tray Maker, TAD Guide, Virtual Tech): on the lab PC only, not reachable from the cloud.
