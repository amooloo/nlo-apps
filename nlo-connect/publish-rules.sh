#!/bin/bash
# Publishes nlo-cases-src/firestore.rules to the project's Firestore, keeping the owner email the live rules already use.
# Prints the earlier ruleset's name so it can be put back. Run in Cloud Shell from the repo: ./nlo-connect/publish-rules.sh
set -euo pipefail
P=${1:-nlo-cases}; cd "$(dirname "$0")/.."
T=$(gcloud auth print-access-token); H="Authorization: Bearer $T"; API=https://firebaserules.googleapis.com/v1
OLD=$(curl -sf -H "$H" "$API/projects/$P/releases/cloud.firestore" | python3 -c "import json,sys;print(json.load(sys.stdin)['rulesetName'])")
curl -sf -H "$H" "$API/$OLD" | python3 -c "import json,sys;print(json.load(sys.stdin)['source']['files'][0]['content'])" > /tmp/live.rules
EMAIL=$(grep -oE "request\.auth\.token\.email == '[^']+'" /tmp/live.rules | head -1 | sed -E "s/.*'([^']+)'/\1/")
[ -n "$EMAIL" ] && [ "$EMAIL" != "__OWNER_EMAIL__" ] || { echo "Could not find the owner email in the live rules; nothing changed."; exit 1; }
sed "s/__OWNER_EMAIL__/$EMAIL/" nlo-cases-src/firestore.rules > /tmp/new.rules
echo "Changes (- live, + new):"; diff /tmp/live.rules /tmp/new.rules | grep -E '^[<>]' | sed -E 's/^</-/; s/^>/+/' | cut -c1-110 || true
NEW=$(python3 -c "import json;print(json.dumps({'source':{'files':[{'name':'firestore.rules','content':open('/tmp/new.rules').read()}]}}))" \
  | curl -sf -X POST -H "$H" -H 'Content-Type: application/json' -d @- "$API/projects/$P/rulesets" | python3 -c "import json,sys;print(json.load(sys.stdin)['name'])")
python3 -c "import json,sys;print(json.dumps({'release':{'name':'projects/$P/releases/cloud.firestore','rulesetName':'$NEW'}}))" \
  | curl -sf -X PATCH -H "$H" -H 'Content-Type: application/json' -d @- "$API/projects/$P/releases/cloud.firestore" > /dev/null
echo "RULES PUBLISHED: $NEW (earlier: $OLD)"
