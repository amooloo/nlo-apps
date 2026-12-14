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
- **No deletes, no overwrites.** Its Google role can read and *add* Firestore documents only (no update, no delete
  permission at all). There are no delete tools.
- Inventory and Time Clock are read only.

## Tools

| Tool | What it does |
|---|---|
| `cases_overview` | Open cases by kind and stage; deliveries in 7 days; dates passed with the case open; not shipped yet |
| `find_cases`, `upcoming`, `case_details` | Look cases up |
| `change_case`, `change_status`, `undo_change`, `recent_changes` | The case changes above |
| `inventory_low_stock`, `inventory_search`, `inventory_orders` | NLO Inventory |
| `timeclock_today` | Who clocked in today |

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
(`report.js`), the whole sign-in, the tools, and a change made, checked and undone.

## Not included yet

- **Staff Hub** (its own project, `nlo-staff-hub`, with sealed HR and candidate records) and the older apps in
  `nlo-inventory`'s Realtime Database: waiting on Dr. A's say-so before they're added.
- **Leads, A/R, Time Off, IPR Tracker, Letters**: sealed like cases; each needs its own report copy first.
- **Vault**: never.
- **Lab PC apps** (Tray Maker, TAD Guide, Virtual Tech): on the lab PC only, not reachable from the cloud.
