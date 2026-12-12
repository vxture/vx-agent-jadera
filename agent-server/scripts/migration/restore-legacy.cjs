/* Source-side offline restore rehearsal. Keys stay in the old service process.
 * No source mutation, runtime import, dispatch, migration or SQL DDL. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function main(){
 const input=fs.readFileSync(0);if(input.length>128*1024*1024)throw Error('ARCHIVE_LIMIT');
 const value=JSON.parse(zlib.gunzipSync(input,{maxOutputLength:256*1024*1024}));
 if(value.schema!=='jadera-legacy-export/1'||!Array.isArray(value.encryptedSnapshots)||!value.encryptedSnapshots.length||typeof process.env.JADERA_LEGACY_EXPORTER!=='string')throw Error('RESTORE_INPUT_INVALID');
 const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'jadera-r4-restore-'));
 if(path.dirname(root)!==parent||!path.basename(root).startsWith('jadera-r4-restore-'))throw new Error('RESTORE_CLEANUP_BOUNDARY');fs.chmodSync(root,0o700);
 try{
  const seen=new Set();for(const file of value.encryptedSnapshots){
   if(typeof file.path!=='string'||file.path.includes('\\')||file.path.split('/').some(n=>!n||n==='.'||n==='..')||/[\x00-\x1f:]/.test(file.path)||seen.has(file.path))throw Error('RESTORE_PATH_INVALID');seen.add(file.path);
   const target=path.resolve(root,file.path);if(!target.startsWith(root+path.sep))throw Error('RESTORE_PATH_INVALID');const bytes=Buffer.from(file.base64,'base64');if(bytes.length!==file.size||sha(bytes)!==file.sha256)throw Error('RESTORE_HASH_INVALID');
   fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600});
  }
  const archive=execFileSync(process.execPath,['-e',process.env.JADERA_LEGACY_EXPORTER],{env:{...process.env,BID_RUNTIME_DATA_DIR:root},maxBuffer:128*1024*1024,timeout:45000});
  const restored=JSON.parse(zlib.gunzipSync(archive,{maxOutputLength:256*1024*1024}));
  for(const field of ['sourceFingerprint','sourceFiles','containers','objects','redactions'])if(JSON.stringify(value[field])!==JSON.stringify(restored[field]))throw Error('RESTORE_RECONCILIATION_FAILED');
  process.stdout.write(JSON.stringify({schema:'jadera-legacy-restore/1',archiveSha256:sha(input),sourceFingerprint:value.sourceFingerprint,snapshots:seen.size,containers:restored.containers.length,objects:restored.objects.length,rowCounts:Object.fromEntries(['kv','files','task_instances','audit_events','journal'].map(k=>[k,restored.containers.reduce((n,c)=>n+c.rows[k].length,0)])),decryptionAndHashesVerified:true,sourceMutation:false,automaticDispatch:false,checkedAt:new Date().toISOString()}));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
try{main();}catch(e){process.stderr.write(JSON.stringify({error:'LEGACY_RESTORE_FAILED',code:/^[A-Z_]+$/.test(e.message)?e.message:'RESTORE_FAILED'})+'\n');process.exitCode=1;}
