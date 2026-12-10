"""Read-only worker02 identity check. No credentials or business rows are read."""
import json,subprocess,sys
from pathlib import Path

def call(args):
    return subprocess.run(args,check=True,capture_output=True,text=True).stdout

def inspect():
    failures=[];containers=[]
    names=call(['docker','ps','-a','--format','{{.Names}}']).splitlines()
    for old in [n for n in names if n.startswith('bidproposal')]:
        value=json.loads(call(['docker','inspect',old]))[0]
        if value['State']['Running']:
            failures.append({'code':'RETIRED_CONTAINER_RUNNING','object':old})
    for name in ['jadera-app','jadera-db','jadera-redis']+[n for n in names if 'office' in n.lower()]:
        if name not in names:
            failures.append({'code':'TARGET_CONTAINER_MISSING','object':name});continue
        value=json.loads(call(['docker','inspect',name]))[0];labels=value['Config'].get('Labels') or {}
        paths=[labels.get('com.docker.compose.project.working_dir','')]+[m['Source'] for m in value.get('Mounts',[])]
        for p in paths:
            if 'bidproposal' in p.lower():failures.append({'code':'RETIRED_ACTIVE_PATH','object':name,'path':p})
            if 'office' in name.lower() and (p=='/srv/md0/jadera' or p.startswith('/srv/md0/jadera/')):
                failures.append({'code':'PLATFORM_OFFICE_UNDER_PRODUCT_ROOT','object':name,'path':p})
        containers.append({'name':name,'running':value['State']['Running'],'image':value['Config']['Image'],'paths':paths})
    for p in ['/srv/md0/jadera/deploy/docker-compose.yml','/srv/md0/jadera/etc/.env']:
        if not Path(p).is_file():failures.append({'code':'TARGET_CONFIG_MISSING','path':p})
    if 'jadera-db' in names:
        query="SELECT json_build_object('database',current_database(),'oldRoles',(SELECT count(*) FROM pg_roles WHERE rolname ~ '^bidproposal'),'serviceRole',(SELECT count(*) FROM pg_roles WHERE rolname='jadera_svc' AND NOT rolsuper AND NOT rolbypassrls));"
        result=subprocess.run(['docker','exec','jadera-db','psql','-X','-U','postgres','-d','vxturebiz_jadera_prod','-At','-c',query],capture_output=True,text=True)
        if result.returncode:failures.append({'code':'TARGET_DATABASE_UNAVAILABLE'})
        else:
            roles=json.loads(result.stdout)
            if roles['oldRoles'] or roles['serviceRole']!=1:failures.append({'code':'DATABASE_IDENTITY_INCOMPLETE'})
    return {'schema':'jadera-host-identity/1','ready':not failures,'failures':failures,'containers':containers,'readOnly':True}

if __name__=='__main__':
    try:
        result=inspect();print(json.dumps(result));sys.exit(0 if result['ready'] else 2)
    except Exception:
        print(json.dumps({'ready':False,'code':'HOST_INSPECTION_UNAVAILABLE','readOnly':True}));sys.exit(1)
