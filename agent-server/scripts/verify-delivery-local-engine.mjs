/** R35 local-only reproducible engine harness; never imported by production. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const args=process.argv.slice(2);assert.equal(args.length,3,'Usage: node scripts/verify-delivery-local-engine.mjs R35-local-6 input.docx unique-case-name');
assert.equal(args[0],'R35-local-6');assert(/^[a-z0-9-]{1,60}$/.test(args[2]));
const dir=path.join(root,'out/r35-engine'),ledger=path.join(dir,'conversion-budget.json'),input=path.resolve(args[1]),provenance=JSON.parse(fs.readFileSync(path.join(dir,'provenance.json'),'utf8'));
const expected='a3313b65ea5503d1460295914e4406f8cae766745d8696de49912730692f783f';assert.equal(provenance.sha256,expected);
const hash=b=>createHash('sha256').update(b).digest('hex');assert.equal(hash(fs.readFileSync(path.join(dir,'onlyoffice-documentbuilder-windows-x64.zip'))),expected);
const bytes=fs.readFileSync(input);assert(bytes.length>0&&bytes.length<=32*1024*1024);
const output=path.join(dir,'cases',args[2]);assert(output.startsWith(dir+path.sep));assert(!fs.existsSync(output),'Never overwrite an earlier case');
const lock=path.join(dir,'conversion-budget.lock'),fd=fs.openSync(lock,'wx');
try{
 const budget=fs.existsSync(ledger)?JSON.parse(fs.readFileSync(ledger,'utf8')):{limit:6,attempts:[]};assert.equal(budget.limit,6);assert(budget.attempts.length<6,'Do not reset exhausted or unknown attempts');
 fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'input.docx'),bytes,{flag:'wx'});
 const record={number:budget.attempts.length+1,sample:args[2],sourceHash:hash(bytes),state:'started',startedUtc:new Date().toISOString()};budget.attempts.push(record);
 const persist=()=>{const f=fs.openSync(ledger,'w');try{fs.writeFileSync(f,JSON.stringify(budget,null,2));fs.fsyncSync(f);}finally{fs.closeSync(f);}};persist();
 const q=name=>JSON.stringify(path.join(output,name).replaceAll('\\','/'));
 const script='builder.OpenFile('+q('input.docx')+');\nvar doc = Api.GetDocument();\ndoc.UpdateAllTOC(false);\ndoc.UpdateAllFields();\nbuilder.SaveFile("docx", '+q('normalized.docx')+');\nbuilder.SaveFile("pdf", '+q('output.pdf')+');\nbuilder.CloseFile();\n';
 const scriptFile=path.join(output,'convert.docbuilder');fs.writeFileSync(scriptFile,script,{flag:'wx'});
 const engineDir=path.join(dir,'documentbuilder-10.0.0'),r=spawnSync(path.join(engineDir,'docbuilder.exe'),[scriptFile],{cwd:engineDir,timeout:60000,maxBuffer:1024*1024,windowsHide:true,encoding:'utf8'});
 fs.writeFileSync(path.join(output,'engine.log'),(r.stdout??'')+(r.stderr??''));record.state=r.error?'unknown':'returned';record.exitCode=r.status;record.licensed=/license is invalid/i.test((r.stdout??'')+(r.stderr??''))?false:null;record.physicalVerified=false;
 record.outputs=['normalized.docx','output.pdf'].filter(n=>fs.existsSync(path.join(output,n))).map(n=>{const b=fs.readFileSync(path.join(output,n));assert(b.length<=32*1024*1024);return {name:n,sha256:hash(b),bytes:b.length};});persist();
 console.log(JSON.stringify({attempt:record.number,limit:6,state:record.state,licensed:record.licensed,physicalVerified:false,output:record.outputs,scope:'local engine technical evidence only; independent file/page verification still required'}));
 if(r.error||r.status!==0)process.exitCode=1;
}finally{fs.closeSync(fd);fs.unlinkSync(lock);}
