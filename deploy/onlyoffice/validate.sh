#!/usr/bin/env bash
# Retained engine inventory only. Platform owns Office deployment and secrets.
set -euo pipefail
test "${1:-inspect}" = inspect || {
  echo '[office] Engine deployment belongs to the platform workflow' >&2
  exit 1
}
python3 - <<'PY'
import json,subprocess
def call(args):
    return subprocess.run(args,check=True,capture_output=True,text=True).stdout
records=[]
for name in call(['docker','ps','-a','--format','{{.Names}}']).splitlines():
    if 'office' not in name.lower():
        continue
    value=json.loads(call(['docker','inspect',name]))[0]
    labels=value['Config'].get('Labels') or {}
    paths=[labels.get('com.docker.compose.project.working_dir','')]+[m['Source'] for m in value.get('Mounts',[])]
    records.append({'name':name,'image':value['Config']['Image'],
        'running':value['State']['Running'],'health':value['State'].get('Health',{}).get('Status'),
        'paths':paths,'productOwnedPaths':[p for p in paths if any(p==root or p.startswith(root+'/') for root in ['/srv/md0/bidproposal','/srv/md0/jadera'])]})
print(json.dumps({'schema':'platform-office-host-inventory/1','readOnly':True,'engineOwner':'platform','containers':records}))
PY
