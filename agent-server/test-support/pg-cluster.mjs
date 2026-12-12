import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import assert from 'node:assert/strict';

export function assertTestTarget(value){
 let u;try{u=new URL(value);}catch{throw Error('Explicit R12 test URL required');}
 assert(['postgres:','postgresql:'].includes(u.protocol),'Test protocol');
 assert(['127.0.0.1','[::1]','localhost'].includes(u.hostname),'Only an explicitly isolated loopback PG is accepted');
 assert(u.port&&u.username&&u.password,'Explicit test host/port/credentials required');
 assert(/^\/jadera_r12_test_[a-z0-9_]+$/.test(u.pathname),'Refusing non-test database');
 assert(!u.search,'No test URL parameter overrides');
 return u;
}
export async function startTestCluster(){
 if(process.env.R12_TEST_ADMIN_URL){
  assert.equal(process.env.R12_TEST_INSTANCE_OWNED,'true','Explicit ownership of a disposable PostgreSQL instance is required; fixed test roles must never touch a shared instance');
  const u=assertTestTarget(process.env.R12_TEST_ADMIN_URL);
  assert(decodeURIComponent(u.username)==='r12_admin','Dedicated test administrator required');
  const c=new pg.Client({connectionString:u.href});await c.connect();
  const version=(await c.query('SHOW server_version_num')).rows[0].server_version_num;
  await c.end();assert(Number(version)>=160000&&Number(version)<170000,'PG16 required');
  return {adminUrl:u.href,ownedCluster:false,async close(){}};
 }
 const bin=process.env.R12_PG_BIN;assert(bin&&path.isAbsolute(bin),'R12_PG_BIN or R12_TEST_ADMIN_URL is required; database checks cannot skip');
 const exe=name=>path.join(bin,name+(process.platform==='win32'?'.exe':''));
 const version=spawnSync(exe('postgres'),['--version'],{encoding:'utf8',windowsHide:true});
 assert.equal(version.status,0,'Postgres executable');assert(/PostgreSQL\) 16\./.test(version.stdout),'PG16 binary required');
 const parent=fs.realpathSync(os.tmpdir()),dir=fs.mkdtempSync(path.join(parent,'jadera-r12-'));
 const data=path.join(dir,'data'),password=randomBytes(32).toString('hex'),pw=path.join(dir,'init-password');
 fs.writeFileSync(pw,password,{mode:0o600});
 const run=(name,args)=>{const p=spawnSync(exe(name),args,{encoding:'utf8',stdio:name==='pg_ctl'?'ignore':'pipe',windowsHide:true,timeout:30_000});if(p.error||p.status!==0)throw Error(name+' failed: '+(p.error?.code??p.stderr));};
 let started=false;
 const close=async()=>{
  assert.equal(path.dirname(path.resolve(dir)),parent);assert(path.basename(dir).startsWith('jadera-r12-'));
  if(started||fs.existsSync(path.join(data,'postmaster.pid'))){run('pg_ctl',['-D',data,'stop','-m','fast','-w','-t','15']);started=false;}
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});
 };
 try{
  run('initdb',['-D',data,'-U','r12_admin','--pwfile='+pw,'--auth-host=scram-sha-256','--auth-local=scram-sha-256','--encoding=UTF8','--locale=C']);
  fs.unlinkSync(pw);
  // Debian binaries default to /var/run/postgresql, which a non-root CI runner
  // cannot use. These owned clusters are loopback TCP only on every platform.
  fs.appendFileSync(path.join(data,'postgresql.conf'),"\nunix_socket_directories = ''\n");
  const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
  try{
   run('pg_ctl',['-D',data,'-l',path.join(dir,'postgres.log'),'-o',`-h 127.0.0.1 -p ${port} -c shared_buffers=32MB -c max_connections=20 -c logging_collector=off`,'start','-w','-t','15']);
  }catch{
   // Before any client connects, only owned test-server startup diagnostics can
   // exist. Retain a bounded message before close removes the disposable data.
   const log=path.join(dir,'postgres.log'),detail=fs.existsSync(log)?fs.readFileSync(log,'utf8').slice(-4000):'No startup log';
   throw Error('Owned PostgreSQL startup failed: '+detail);
  }
  started=true;
  const u=new URL(`postgresql://r12_admin@127.0.0.1:${port}/postgres`);u.password=password;
  const c=new pg.Client({connectionString:u.href});await c.connect();await c.query('CREATE DATABASE jadera_r12_test_control');await c.end();u.pathname='/jadera_r12_test_control';
  return {adminUrl:u.href,ownedCluster:true,binaryVersion:version.stdout.trim(),async close(){await close();}};
 }catch(error){await close();throw error;}
}

export async function createTestDatabase(adminUrl,name){
 const u=assertTestTarget(adminUrl);assert(/^jadera_r12_test_[a-z0-9_]+$/.test(name));
 const c=new pg.Client({connectionString:u.href});await c.connect();
 try{await c.query('CREATE DATABASE '+name);}finally{await c.end();}
 u.pathname='/'+name;return u.href;
}
export async function dropTestDatabase(adminUrl,name){
 const u=assertTestTarget(adminUrl);assert(/^jadera_r12_test_[a-z0-9_]+$/.test(name));
 assert(u.pathname!=='/'+name,'Never drop the control database');
 const c=new pg.Client({connectionString:u.href});await c.connect();
 try{await c.query('DROP DATABASE '+name+' WITH (FORCE)');}finally{await c.end();}
}
