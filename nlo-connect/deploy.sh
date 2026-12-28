#!/usr/bin/env bash
# NLO Connect: set up and deploy, in Google Cloud Shell, signed in as Dr. A (the owner of the nlo-cases project).
#   cd nlo-apps/nlo-connect && ./deploy.sh
# It asks for your Google sign-in email and the OAuth client you made (README step 1). Running it again updates the server
# and keeps the keys. Nothing here touches NLO Cases' data except meta/rptKey (the PUBLIC half of NLO Connect's key).
set -euo pipefail
PROJECT=nlo-cases; REGION=us-east1; SVC=nlo-connect; SA="nlo-connect@${PROJECT}.iam.gserviceaccount.com"
gcloud config set project "$PROJECT" >/dev/null
# On a re-run, reuse the email and OAuth client ID the running service already has (no typing).
EMAIL=""; CID=""; ERR=$(mktemp)
if CUR=$(gcloud run services describe "$SVC" --region "$REGION" --format=json 2>"$ERR"); then
  EMAIL=$(printf '%s' "$CUR" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=(JSON.parse(s).spec.template.spec.containers[0].env||[]);process.stdout.write((e.find(x=>x.name==="ALLOW_EMAILS")||{}).value||"")})')
  CID=$(printf '%s' "$CUR" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=(JSON.parse(s).spec.template.spec.containers[0].env||[]);process.stdout.write((e.find(x=>x.name==="GOOGLE_CLIENT_ID")||{}).value||"")})')
elif ! grep -qiE 'cannot find service|could not be found|not been used|SERVICE_DISABLED' "$ERR"; then
  # (Google didn't answer, e.g. Cloud Shell isn't authorized yet: stop here instead of asking for things the service already has)
  echo "STOPPED, nothing was changed: Google Cloud did not answer. If a window asks to authorize Cloud Shell, press Authorize, then run the same line again."
  head -3 "$ERR"; exit 1
fi
[ -n "$EMAIL" ] || read -rp "Your Google sign-in email (the only account that can use NLO Connect): " EMAIL
[ -n "$CID" ] || read -rp "OAuth client ID (ends in .apps.googleusercontent.com): " CID
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)'); URL="https://${SVC}-${NUM}.${REGION}.run.app"
echo "Address: $URL"
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com

# its own service account, with a role that can read, add and update Firestore documents - no delete permission at all
# (update is for Office Calendar entries, NLO Inventory's cart and orders - the cart, a new order, "It's ordered" - and
#  Month-End months only, and to take a topic off the Staff Meeting Hub's agenda or put it back, or set its core value and tags;
#  the code changes nothing else there, and logs each change so it can be undone)
PERMS=datastore.entities.get,datastore.entities.list,datastore.entities.create,datastore.entities.update,datastore.databases.getMetadata
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || gcloud iam service-accounts create "$SVC" --display-name "NLO Connect"
if gcloud iam roles describe nloConnect --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam roles update nloConnect --project "$PROJECT" --permissions "$PERMS" >/dev/null
else
  gcloud iam roles create nloConnect --project "$PROJECT" --title "NLO Connect" \
    --description "Read NLO data; add change requests and their log; add and change Office Calendar entries; NLO Inventory cart and orders. Never deletes." --permissions "$PERMS"
fi
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" --role "projects/$PROJECT/roles/nloConnect" --condition=None >/dev/null

# secrets (made once; never shown on screen)
have() { gcloud secrets describe "$1" >/dev/null 2>&1; }
have nlo-connect-rpt-key || node setup-keys.mjs rpt | gcloud secrets create nlo-connect-rpt-key --data-file=- --replication-policy=automatic
have nlo-connect-signing-key || node setup-keys.mjs signing | gcloud secrets create nlo-connect-signing-key --data-file=- --replication-policy=automatic
if ! have nlo-connect-google-secret; then read -rsp "OAuth client secret (not shown): " GS; echo; printf '%s' "$GS" | gcloud secrets create nlo-connect-google-secret --data-file=- --replication-policy=automatic; unset GS; fi
# the read key for AISA's office manual (the same value goes into the AISA worker as KB_READ_KEY; see the end)
NEW_AISA=0; have nlo-connect-aisa-key || NEW_AISA=1
[ "$NEW_AISA" = 0 ] || node -e "process.stdout.write(require('crypto').randomBytes(36).toString('base64url'))" | gcloud secrets create nlo-connect-aisa-key --data-file=- --replication-policy=automatic
for s in nlo-connect-rpt-key nlo-connect-signing-key nlo-connect-google-secret nlo-connect-aisa-key; do
  gcloud secrets add-iam-policy-binding "$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
done

# the public half of the key goes where NLO Cases reads it
RPT_KEY=$(gcloud secrets versions access latest --secret nlo-connect-rpt-key) ACCESS_TOKEN=$(gcloud auth print-access-token) PROJECT_ID="$PROJECT" node setup-keys.mjs publish

gcloud run deploy "$SVC" --quiet --source . --region "$REGION" --service-account "$SA" --max-instances 1 --min-instances 0 --allow-unauthenticated \
  --set-env-vars "PROJECT_ID=$PROJECT,PUBLIC_URL=$URL,ALLOW_EMAILS=$EMAIL,GOOGLE_CLIENT_ID=$CID" \
  --set-secrets "GOOGLE_CLIENT_SECRET=nlo-connect-google-secret:latest,SIGNING_KEY=nlo-connect-signing-key:latest,RPT_KEY=nlo-connect-rpt-key:latest,AISA_KB_KEY=nlo-connect-aisa-key:latest"
echo
echo "NLO Connect is deployed. (First time only: in Claude, add a custom connector with the address $URL/mcp)"
echo
if [ "$NEW_AISA" = 1 ]; then
  echo "LAST STEP: copy the key on the next line, then in Cloudflare open aisa-worker > Settings > Variables and Secrets >"
  echo "Add > type Secret, name KB_READ_KEY, paste it, Deploy."
  echo
  gcloud secrets versions access latest --secret nlo-connect-aisa-key; echo
else
  echo "Done. In Claude, reconnect NLO Connect (Settings > Connectors) so the new tools show up."
fi
