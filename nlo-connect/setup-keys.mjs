// Used by deploy.sh only. `node setup-keys.mjs rpt` / `signing` print a NEW secret straight into `gcloud secrets create`
// (never onto the screen); `node setup-keys.mjs publish` reads the key pair (RPT_KEY) and puts its PUBLIC half in
// meta/rptKey with Dr. A's own gcloud sign-in (ACCESS_TOKEN), so NLO Cases knows what to seal its report copies to.
import { newKeyPair, randId, toFields } from './lib.mjs';
import { randomBytes } from 'node:crypto';
const what = process.argv[2];
if (what === 'rpt') { const k = await newKeyPair(); process.stdout.write(JSON.stringify({ kid: 'nc' + randId(4), pub: k.pub, priv: k.priv })); }
else if (what === 'signing') process.stdout.write(randomBytes(32).toString('base64'));
else if (what === 'publish') {
  const k = JSON.parse(process.env.RPT_KEY), project = process.env.PROJECT_ID;
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/meta/rptKey`;
  const fields = toFields({ pub: k.pub, kid: k.kid }); fields.at = { timestampValue: new Date().toISOString() };
  const r = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer ' + process.env.ACCESS_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (!r.ok) { console.error('Could not save meta/rptKey:', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  console.log('NLO Cases will seal its report copies to key', k.kid);
} else { console.error('usage: node setup-keys.mjs rpt|signing|publish'); process.exit(2); }
