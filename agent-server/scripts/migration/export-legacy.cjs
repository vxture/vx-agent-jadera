/* Offline R4 source-side exporter. Run only in the retained legacy container.
 * It never enters the independent candidate's build/runtime closure.
 * stdout is a gzip archive containing PRIVATE customer data, not a log. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),{createRequire}=require('node:module');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const parse=raw=>{try{return JSON.parse(raw);}catch{return null;}};
function redact(value,counts){
 if(Array.isArray(value))return value.map(x=>redact(x,counts));
 if(value&&typeof value==='object'){const out={};for(const [key,v] of Object.entries(value)){if(/^(?:accessToken|refreshToken|subjectToken|clientSecret|password|credentialRef|credentials|jwt|cookie|sessionId)$/i.test(key)){counts.fields++;continue;}out[key]=redact(v,counts);}return out;}
 return value;
}
function cleanRow(table,row,counts){
 if(table==='kv'&&/^product-document:/.test(row.key)){const key=parse(row.key.slice(17));if(key&&/^(?:office_grant_|runtime_auth_session_)/.test(key[1])){counts.rows++;return null;}}
 const out={...row};for(const key of ['value','data'])if(typeof out[key]==='string'){const v=parse(out[key]);if(v!==null){if(v&&typeof v.markdown==='string'){const nested=parse(v.markdown);if(nested!==null)v.markdown=JSON.stringify(redact(nested,counts));}out[key]=JSON.stringify(redact(v,counts));}}
 return out;
}
function readFile(container,key,record){
 const file=path.join(container,'files',record.hash.slice(0,2),record.hash),bytes=fs.readFileSync(file);if(bytes.length<16||bytes.subarray(0,4).toString('ascii')!=='RYF1')throw Error('INVALID_FILE_FORMAT');const size=bytes.readUInt32LE(4);if(size<1||size>8*1024*1024||record.bytes>64*1024*1024)throw Error('FILE_LIMIT');let at=16,index=0;const output=[];
 while(at<bytes.length){const length=Math.min(28+size,bytes.length-at);if(length<=28)throw Error('FILE_TRUNCATED');const chunk=bytes.subarray(at,at+length),nonce=chunk.subarray(0,12),tag=chunk.subarray(12,28),decipher=crypto.createDecipheriv('aes-256-gcm',key,nonce),aad=Buffer.alloc(8);aad.writeBigUInt64LE(BigInt(index));decipher.setAAD(aad);decipher.setAuthTag(tag);output.push(Buffer.concat([decipher.update(chunk.subarray(28)),decipher.final()]));at+=length;index++;}
 const plain=Buffer.concat(output);if(hash(plain)!==record.hash||plain.length!==record.bytes)throw Error('FILE_INTEGRITY_FAILED');return plain;
}
function inventory(root){const entries=[];function walk(d){for(const item of fs.readdirSync(d,{withFileTypes:true})){const name=path.join(d,item.name);if(item.isSymbolicLink())throw Error('SOURCE_SYMLINK');if(item.isDirectory())walk(name);else if(!name.endsWith('-shm')){const bytes=fs.readFileSync(name);entries.push({path:path.relative(root,name).split(path.sep).join('/'),size:bytes.length,sha256:hash(bytes)});}}}walk(root);entries.sort((a,b)=>a.path.localeCompare(b.path,'en'));if(entries.reduce((n,x)=>n+x.size,0)>256*1024*1024)throw Error('SOURCE_LIMIT');return entries;}
function main(){
 const root=process.env.BID_RUNTIME_DATA_DIR,master=process.env.BID_RUNTIME_MASTER_KEY;if(!root||!path.isAbsolute(root)||!/^[a-f0-9]{64}$/i.test(master??''))throw Error('SOURCE_NOT_CONFIGURED');
 const runtime=require.resolve('@vxture/ruyin-node-runtime',{paths:[process.cwd(),'/app/portals/app']}),Database=createRequire(runtime)('better-sqlite3-multiple-ciphers');
 const before=inventory(root),containers=[],objects=new Map(),redactions={fields:0,rows:0};
 for(const namespace of fs.readdirSync(root).sort()){
  if(!/^[a-f0-9]{64}$/.test(namespace))throw Error('INVALID_NAMESPACE');const base=path.join(root,namespace);
  for(const area of ['libraries','projects']){const dir=path.join(base,area);if(!fs.existsSync(dir))continue;for(const name of fs.readdirSync(dir).sort()){
   const container=path.join(dir,name),file=path.join(container,'project.db');if(!fs.existsSync(file))continue;const relative=path.relative(base,container).split(path.sep).join('/'),key=crypto.createHmac('sha256',Buffer.from(master,'hex')).update(JSON.stringify(['bid-runtime-v1',namespace,relative])).digest(),db=new Database(file,{readonly:true,fileMustExist:true});
   db.pragma("cipher='sqlcipher'");db.pragma('key='+JSON.stringify('x'+String.fromCharCode(39)+key.toString('hex')+String.fromCharCode(39)));db.pragma('query_only=ON');db.exec('BEGIN');
   try{const rows={};for(const table of ['kv','files','task_instances','audit_events','journal']){const present=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);if(!present)throw Error('SOURCE_SCHEMA_MISSING');const order=table==='kv'?'key':table==='files'||table==='task_instances'?'id':'seq';rows[table]=db.prepare('SELECT * FROM "'+table+'" ORDER BY "'+order+'"').all();}
    for(const f of rows.files){if(!/^[a-f0-9]{64}$/.test(f.hash)||!Number.isSafeInteger(f.bytes)||f.bytes<0)throw Error('INVALID_FILE_METADATA');const value=readFile(container,key,f);if(!objects.has(f.hash))objects.set(f.hash,{sha256:f.hash,size:value.length,base64:value.toString('base64')});}
    const originalCounts=Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length]));for(const [table,records] of Object.entries(rows))rows[table]=records.map(row=>cleanRow(table,row,redactions)).filter(Boolean);
    containers.push({namespace,container:relative,sourceCounts:originalCounts,rows});
   }finally{db.exec('ROLLBACK');db.close();key.fill(0);}
  }}
 }
 const after=inventory(root);if(JSON.stringify(before)!==JSON.stringify(after))throw Error('SOURCE_CHANGED_DURING_EXPORT');
 const snapshots=before.map(x=>({...x,base64:fs.readFileSync(path.join(root,...x.path.split('/'))).toString('base64')}));
 const value={schema:'jadera-legacy-export/1',sourceMethod:'sqlcipher-readonly-transaction-v1',exportedAt:new Date().toISOString(),sourceFingerprint:hash(Buffer.from(JSON.stringify(before))),sourceFiles:before,containers,objects:[...objects.values()],encryptedSnapshots:snapshots,redactions,executionPolicy:'historical-only-no-automatic-dispatch',includesCredentials:false};
 process.stdout.write(zlib.gzipSync(Buffer.from(JSON.stringify(value)),{level:6}));
}
try{main();}catch(e){process.stderr.write(JSON.stringify({error:'LEGACY_EXPORT_FAILED',code:/^[A-Z_]+$/.test(e.message)?e.message:'SOURCE_READ_FAILED'})+'\n');process.exitCode=1;}
