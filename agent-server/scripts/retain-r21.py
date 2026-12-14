"""Explicit independent local retention after a clean R2.1 commit."""
from pathlib import Path
import subprocess,hashlib,json,zipfile
from datetime import datetime,timezone
R=Path(__file__).resolve().parents[2]
P=Path(r'D:\MyWebSite\backups\jadera\2026-12-02-desktop-preservation-154546').resolve(strict=True)
B=P/'r21-durable-execution-2026-12-08'
assert B.parent==P and not B.exists(),'Refusing to overwrite an earlier backup'
def git(*args):return subprocess.run(['git','-C',str(R),*args],capture_output=True,check=True).stdout
def sha(b):return hashlib.sha256(b).hexdigest()
assert not git('status','--porcelain'),'Commit the reviewed delivery before retention'
branch=git('branch','--show-current').decode().strip()
assert branch=='codex/jadera-r21-durable-execution'
commit=git('rev-parse','HEAD').decode().strip()
paths=set(git('diff','--name-only','dae6bf8','HEAD').decode().splitlines())
paths.update(git('ls-files','--','agent-server','docs/30-design/assets/jadera-cloud-rebuild-2026-12-02').decode().splitlines())
e=json.loads((R/'docs/40-implementation/assets/r21-delivery-verification-2026-12-08.json').read_text())
paths.update(e['protectedBaselinePaths'])
B.mkdir()
sources=[]
for name in sorted(paths):
    raw=git('show','HEAD:'+name)
    assert raw==(R/name).read_bytes().replace(b'\r\n',b'\n'),name
    target=B/'repository'/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(raw)
    sources.append({'path':name,'bytes':len(raw),'sha256':sha(raw)})
bundle=B/'jadera-r21.bundle';git('bundle','create',str(bundle),branch)
verified=subprocess.run(['git','-C',str(R),'bundle','verify',str(bundle)],capture_output=True,text=True,check=True)
(B/'git-bundle-verify.txt').write_text(verified.stdout+verified.stderr,encoding='utf-8')
archive='docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/'
zpath=B/'jadera-cloud-design.zip'
with zipfile.ZipFile(zpath,'w',zipfile.ZIP_DEFLATED) as z:
    for name in sorted(paths):
        if name.startswith(archive):z.write(B/'repository'/name,name[len(archive):])
with zipfile.ZipFile(zpath) as z:
    assert z.testzip() is None
    for name in z.namelist():assert z.read(name)==(B/'repository'/archive/name).read_bytes()
for item in e['compiledFiles']:
    source=R/item['path'];raw=source.read_bytes();assert sha(raw)==item['sha256']
    dest=B/'compiled'/source.relative_to(R/'agent-server/dist');dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw)
for source in ['out/r21-evidence/execution-results.json','out/r21-evidence/gitleaks.json','out/r21-execution-tests.log','out/r21-unit-tests.log','out/r21-build.log']:
    p=R/source;assert p.is_file()
    dest=B/'verification'/p.name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(p.read_bytes())
manifest={
 'schema':'jadera-r21-retention/1','createdAt':datetime.now(timezone.utc).isoformat(),
 'commit':commit,'sourceRoot':str(R),'workingTreeClean':True,
 'bundleVerified':True,'zipBytesVerified':True,'earlierBackups':'untouched',
 'sourceFiles':sources,'unitTests':59,'dataGroups':30,'fileGroups':24,'executionGroups':30,
 'ownerAcceptance':'pending','productionChanges':0,'pushed':False,'published':False,
 'files':[{'path':p.relative_to(B).as_posix(),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())} for p in sorted(B.rglob('*')) if p.is_file()]}
(B/'retention-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
for item in manifest['files']:assert sha((B/item['path']).read_bytes())==item['sha256']
assert not git('status','--porcelain')
receipt={'status':'passed','commit':commit,'backup':str(B),'sourceFiles':len(sources),'retainedFiles':len(manifest['files'])+1,'bundleVerified':True,'zipBytesVerified':True,'workingTreeClean':True}
(R/'out/r21-evidence/retention-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(receipt,ensure_ascii=False,indent=2))
