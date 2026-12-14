"""Offline evidence and design archival; never runtime code."""
from pathlib import Path
import json,hashlib,subprocess,re,html,sys
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote
R=Path(__file__).resolve().parents[2]
A=R/'docs/30-design/assets/jadera-cloud-rebuild-2026-12-02'
D=A/'design'
E=R/'docs/40-implementation/assets'
def canonical(p):return p.read_bytes().replace(b'\r\n',b'\n')
def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,value):p.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
def git(*args):return subprocess.run(['git','-C',str(R),*args],capture_output=True,check=True).stdout
assert '--write' in sys.argv
execution=json.loads((R/'out/r21-evidence/execution-results.json').read_text())
assert execution['status']=='passed' and len(execution['cases'])==30
for directory,dest,count in [
 ('out/r21-evidence','r21-execution-2026-12-08.json',30),
 ('out/r12-evidence','r21-r1-data-regression-2026-12-08.json',30),
 ('out/r13-evidence','r21-r1-file-regression-2026-12-08.json',24),
]:
    source=next(p for p in (R/directory).glob('*.json') if len(json.loads(p.read_text()).get('cases',[]))==count)
    value=json.loads(source.read_text(encoding='utf-8'));write(E/dest,value);write(A/dest,value)
unit=(R/'out/r21-unit-tests.log').read_text(encoding='utf-8')
assert re.search(r'pass 59\b',unit) and re.search(r'fail 0\b',unit)
protected=[
 'deploy/database/ddl/incr/0004_jadera_data_foundation.sql',
 next((R/'deploy/database/ddl/incr').glob('0005_*.sql')).relative_to(R).as_posix(),
 'docs/30-design/assets/r12-physical-model-2026-12-06.json',
 'docs/30-design/assets/r13-physical-model-2026-12-06.json',
 'agent-server/pnpm-lock.yaml','agent-server/src/main.ts','agent-server/src/lifecycle.ts',
 'docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/jadera-system-architecture-2026-12-02.html']
for name in protected:assert canonical(R/name)==git('show','dae6bf8:'+name),name+' changed'
source_paths=sorted(set(
 [p.relative_to(R).as_posix() for p in (R/'agent-server/src').rglob('*.ts')]+
 [p.relative_to(R).as_posix() for p in (R/'agent-server/test-support').glob('r21-*.mjs')]+
 ['agent-server/scripts/generate-execution-ddl.py','agent-server/scripts/check-database.mjs',
  'agent-server/package.json','agent-server/scripts/archive-r21.py','.github/workflows/ci.yml',
  'deploy/database/ddl/incr/0006_jadera_durable_execution.sql',
  'docs/30-design/110-cloud-execution-r21.md','docs/70-workplan/460-cloud-execution-r21-plan.md',
  'docs/40-implementation/140-cloud-execution-r21.md']))
evidence={
 'schema':'jadera-r21-delivery/1','date':'2026-12-08','timezone':'Asia/Shanghai',
 'implementationBase':'dae6bf8','branch':git('branch','--show-current').decode().strip(),
 'ownerAuthorization':'R2.1 A-F full implementation and verification',
 'state':'local technical delivery passed; owner acceptance pending',
 'unitTests':59,'dataGroups':30,'fileGroups':24,'executionGroups':30,'catalog':execution['catalog'],
 'providerTransport':'independent private local IPC; persistent provider disk ledger',
 'realPostgres':True,'realWorkerTermination':True,'virtualLongStreamSeconds':360,
 'realAtlasRunosOffice':False,'remoteCI':'not run; existing test-coverage wired',
 'productionOperations':0,'paidCalls':0,'pushed':False,'published':False,
 'defaultScheduler':'disabled','runtimeDependencies':{'pg':'8.23.1','ali-oss':'6.23.0'},
 'protectedBaselinePaths':protected,'protectedBaselineUnchanged':True,
 'sources':[{'path':n,'sha256CanonicalLF':sha(canonical(R/n))} for n in source_paths],
 'compiledFiles':[{'path':p.relative_to(R).as_posix(),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())} for p in sorted((R/'agent-server/dist').rglob('*')) if p.is_file()]}
write(E/'r21-delivery-verification-2026-12-08.json',evidence);write(A/'r21-delivery-verification-2026-12-08.json',evidence)
write(A/'r21-physical-model-2026-12-07.json',json.loads((R/'docs/30-design/assets/r21-physical-model-2026-12-07.json').read_text()))
def sections(text):
    out={}
    for block in re.split(r'(?m)^## ',text)[1:]:
        title,body=block.split('\n',1);out[int(re.match(r'\d+',title)[0])]=(title,body.strip())
    return out
def inline(text):
    text=html.escape(text,quote=False)
    text=re.sub(chr(96)+r'([^'+chr(96)+']+)'+chr(96),r'<code>\1</code>',text)
    def link(m):
        target=m[2]
        if target.endswith('.json'):return '<a href="../'+target.split('/')[-1]+'">'+m[1]+'</a>'
        if '140-cloud-execution-r21' in target:return '<a href="execution-acceptance-r21.html#delivery">'+m[1]+'</a>'
        return m[1]
    return re.sub(r'\[([^\]]+)\]\(([^)]+)\)',link,text)
def render(body):
    out=[];lines=body.splitlines();i=0
    while i<len(lines):
        line=lines[i].strip()
        if not line:i+=1;continue
        if line.startswith('|'):
            table=[]
            while i<len(lines) and lines[i].strip().startswith('|'):
                row=[x.strip() for x in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r'[: -]+',x) for x in row):table.append(row)
                i+=1
            out.append('<div class="table-wrap"><table><thead><tr>'+''.join('<th scope="col">'+inline(x)+'</th>' for x in table[0])+'</tr></thead><tbody>')
            out.extend('<tr>'+''.join('<td>'+inline(x)+'</td>' for x in row)+'</tr>' for row in table[1:]);out.append('</tbody></table></div>');continue
        if line.startswith('- ') or re.match(r'^\d+\. ',line):
            out.append('<ul class="checks">')
            while i<len(lines) and (lines[i].strip().startswith('- ') or re.match(r'^\d+\. ',lines[i].strip())):
                out.append('<li>'+inline(re.sub(r'^(?:- |\d+\. )','',lines[i].strip()))+'</li>');i+=1
            out.append('</ul>');continue
        out.append('<p>'+inline(line)+'</p>');i+=1
    return ''.join(out)
design=sections((R/'docs/30-design/110-cloud-execution-r21.md').read_text(encoding='utf-8'))
delivery=sections((R/'docs/40-implementation/140-cloud-execution-r21.md').read_text(encoding='utf-8'))
plan=sections((R/'docs/70-workplan/460-cloud-execution-r21-plan.md').read_text(encoding='utf-8'))
base=(D/'execution-r21.html').read_text(encoding='utf-8')
rail=re.sub(r' class="active"','',re.search(r'<aside class="rail">.*?</aside>',base,re.S)[0])
rail=re.sub(r'<p class="foot">.*?</p>','<p class="foot">2026-12-08 · R2.1 实施交付<br>A–F 本地验证通过<br>待用户验收 / 未发布</p>',rail,flags=re.S)
for name,title,lead,groups in [
 ('execution-r21.html','让任务真正脱离页面运行','执行v2、任务图、租约与fence已完成。真实PG和独立进程验证证明后台执行不依赖页面存活。',[(design,k,'d') for k in [1,2,3,4,7,12]]),
 ('recovery-r21.html','中断之后，承接已完成的工作','未知调用先核对，已保存结果只恢复核验。暂停、取消、重新执行与输入变化分别处理。',[(design,k,'d') for k in [5,6,8,12]]),
 ('execution-acceptance-r21.html','用故障证据验收后台可靠性','59项单元、30组数据、24组文件、30组执行验收通过。这里展示实际交付及验证边界，等待用户验收。',[(delivery,k,'v') for k in range(1,8)]+[(design,k,'d') for k in [9,10,11]]+[(plan,9,'p')])]:
    toc=''.join('<a href="#'+prefix+str(k)+'">'+html.escape(source[k][0])+'</a>' for source,k,prefix in groups)
    content=''.join('<section id="'+prefix+str(k)+'"><h2>'+html.escape(source[k][0])+'</h2>'+render(source[k][1])+'</section>' for source,k,prefix in groups)
    nav=rail.replace('href="'+name+'"','class="active" href="'+name+'"')
    # Reuse the existing, reviewed document shell and stylesheet.
    doc=base[:base.index('<aside class="rail">')]+nav+'<main id="main" class="main"><header class="hero"><div class="crumb"><a href="index.html">Jadera 云端详细设计</a><span>/ R2.1</span></div><div class="eyebrow">DURABLE EXECUTION / IMPLEMENTATION VERIFIED</div><h1>'+title+'</h1><p class="lead">'+lead+'</p><div class="meta"><span class="pill">R1 用户验收通过</span><span class="pill">R2.1 A–F 本地验证通过</span><span class="pill">真实 AI / 生产未接入</span></div><nav class="local-toc">'+toc+'</nav></header><div id="delivery" class="callout"><b>2026-12-08 · 待用户验收</b><p>独立后台、断点恢复与统一状态的实现和故障验证完成。远端CI尚未运行，正式业务和真实能力另批推进。</p></div>'+content+'<aside class="related"><h2>分别审阅</h2><div class="related-links"><a href="execution-r21.html">执行内核与契约</a><a href="recovery-r21.html">恢复与控制</a><a href="execution-acceptance-r21.html">实际任务与验收</a></div><p><a href="../r21-delivery-verification-2026-12-08.json">交付指纹</a> · <a href="../r21-execution-2026-12-08.json">30组执行证据</a> · <a href="../r21-plan-validation-2026-12-06.json">保留的原规划记录</a></p></aside><footer class="footer">2026-12-08（Asia/Shanghai）· 实施140 / 设计110 / 任务460<br>本地技术交付完成，待用户验收；未推送、未发布，未执行真实AI或生产任务。</footer></main><script src="site.js"></script></body></html>'
    doc=re.sub(r'<title>.*?</title>','<title>'+title+' · Jadera R2.1</title>',doc,count=1)
    (D/name).write_text(doc,encoding='utf-8',newline='\n')
notice='<div class="callout"><b>当前进展 · R1 已验收，R2.1 A–F 本地验证通过</b><p>独立执行v2、持久任务、断点恢复和统一状态已实施。59单元、30数据、24文件、30执行组通过；真实AI和生产未接入，R2.1等待用户验收。</p><a href="execution-acceptance-r21.html">查看实际交付、故障证据与待验边界 →</a></div>'
for name in ['index.html','implementation-plan.html']:
    p=D/name;content=p.read_text(encoding='utf-8')
    content,n=re.subn(r'<div class="callout"><b>当前进展 · R1 已验收，R2.1.*?</div>',lambda m:notice,content,count=1,flags=re.S);assert n==1
    content=content.replace('R1整批用户验收通过；R2.1仅规划，实施待审批。','R1整批用户验收通过；R2.1 A–F本地验证通过，待用户验收。')
    content=content.replace('R2.1规划完成，实施待批准。','R2.1本地交付完成，待用户验收。').replace('审批 R2.1 持久执行与断点恢复详细计划','验收 R2.1 持久执行与断点恢复交付')
    p.write_text(content,encoding='utf-8',newline='\n')
p=D/'ai-collaboration.html';content=p.read_text(encoding='utf-8')
content=re.sub(r'<div id="r21-status".*?</div>','',content,flags=re.S)
content=content.replace('<main id="main" class="main">','<main id="main" class="main"><div id="r21-status" class="callout"><b>R2.1 执行底座已完成本地验证</b><p><a href="execution-acceptance-r21.html">查看A–F实际交付与30组故障验收 →</a>。本页保留AI协作目标设计，真实AI接入在后续R2.2。</p></div>',1)
p.write_text(content,encoding='utf-8',newline='\n')
class Links(HTMLParser):
    def __init__(self):super().__init__();self.links=[];self.ids=set()
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.add(a['id'])
        for k in ['href','src']:
            if k in a:self.links.append(a[k])
parsed={}
for p in A.rglob('*.html'):
    parser=Links();parser.feed(p.read_text(encoding='utf-8'));parsed[p.resolve()]=parser
count=0
for p,parser in parsed.items():
    for href in parser.links:
        u=urlsplit(href)
        if u.scheme or u.netloc:continue
        target=(p.parent/unquote(u.path)).resolve() if u.path else p
        assert target.is_relative_to(A) and target.is_file(),str(p)+':'+href
        if u.fragment and target.suffix=='.html':assert unquote(u.fragment) in parsed[target].ids,str(p)+':'+href
        count+=1
manifest=json.loads((A/'archive-manifest.json').read_text(encoding='utf-8'))
manifest.update(status='R1 owner-accepted; R2.1 A-F locally verified, owner acceptance pending; no release',updatedAt='2026-12-08',localHtmlLinksVerified=count)
manifest['files']=[{'path':p.relative_to(A).as_posix(),'bytes':len(canonical(p)),'sha256':sha(canonical(p))} for p in sorted(A.rglob('*')) if p.is_file() and p.name!='archive-manifest.json']
write(A/'archive-manifest.json',manifest)
print(json.dumps({'status':'passed','executionGroups':30,'protectedBaselines':len(protected),'htmlLinks':count,'archivedFiles':len(manifest['files'])},ensure_ascii=False))
