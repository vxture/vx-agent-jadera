import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {hostname} from 'node:os';
const steps=['fence','import','identity','candidate','route','enable','verify'];
const hex=/^[a-f0-9]{64}$/,revision=/^[a-f0-9]{40}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const releaseDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>{throw Object.assign(new Error(code),{code});};
export function releasePlan(input){
 const allowed=['sourceRevision','candidateRevision','image','sourceFingerprint','migrationPlanHash','configurationHash','platformPlanHash','rollbackArtifactHash','productCode','productUuid','finalProtocolClient','sourceDatabase','targetDatabase'];
 if(!input||Object.keys(input).some(k=>!allowed.includes(k)))fail('RELEASE_PLAN_INVALID');
 if(!input||!uuid.test(input.productUuid)||!revision.test(input.sourceRevision)||!revision.test(input.candidateRevision)||!/^ghcr\.io\/vxture\/jadera-app@sha256:[a-f0-9]{64}$/.test(input.image)||!hex.test(input.sourceFingerprint)||!hex.test(input.migrationPlanHash)||!hex.test(input.configurationHash)||!hex.test(input.platformPlanHash)||!hex.test(input.rollbackArtifactHash)||input.productCode!=='jadera'||input.finalProtocolClient!=='jadera'||input.sourceDatabase===input.targetDatabase||![input.sourceDatabase,input.targetDatabase].every(s=>typeof s==='string'&&/^[a-z][a-z0-9_]{2,62}$/.test(s)))fail('RELEASE_PLAN_INVALID');
 const body={schema:'jadera-release-plan/1',...input,steps,productionReady:false,automaticDispatch:false};return {...body,planHash:releaseDigest(body)};
}
function pinned(plan,expected){const {planHash,...body}=plan;if(expected!==planHash||releaseDigest(body)!==planHash)fail('RELEASE_PLAN_CHANGED');}
function validJournal(state,plan){
 if(state.schema!=='jadera-release-journal/1'||state.planHash!==plan.planHash||!Array.isArray(state.records)||state.records.length>steps.length||state.records.some((r,i)=>r.step!==steps[i]||!hex.test(r.beforeHash)||!['pending','unknown','succeeded'].includes(r.status)||r.status==='succeeded'&&!hex.test(r.afterHash)||i<state.records.length-1&&r.status!=='succeeded'))fail('RELEASE_JOURNAL_PLAN_CHANGED');
}
function fresh(v,now){if(!v||!Number.isFinite(Date.parse(v.observedAt))||Date.parse(v.observedAt)>now||now-Date.parse(v.observedAt)>120000)fail('RELEASE_OBSERVATION_STALE');}
function idle(v){return v.oldStopped===true&&v.candidateStopped===true&&v.inFlight===0&&v.unknownCalls===0;}
function identityMatches(v,p){return v.productCode===p.productCode&&v.productUuid===p.productUuid&&v.protocolClient===p.finalProtocolClient&&v.platformPlanHash===p.platformPlanHash&&v.atlasVerified===true&&v.documentsDrained===true&&v.oldTicketsExpired===true&&v.commercialContinuityVerified===true;}
function migrationMatches(v,p){return v.sourceFingerprint===p.sourceFingerprint&&v.migrationPlanHash===p.migrationPlanHash&&v.migrationVerified===true&&v.provisioningVerified===true;}
function candidateMatches(v,p){return v.candidateRevision===p.candidateRevision&&v.image===p.image&&v.configurationHash===p.configurationHash&&v.readiness==='ready';}
function matches(step,v,p){
 switch(step){
 case 'fence':return idle(v);
 case 'import':return idle(v)&&migrationMatches(v,p);
 case 'identity':return idle(v)&&identityMatches(v,p);
 case 'candidate':return idle(v)&&candidateMatches(v,p)&&v.releaseMode==='read-only';
 case 'route':return idle(v)&&migrationMatches(v,p)&&identityMatches(v,p)&&candidateMatches(v,p)&&v.releaseMode==='read-only'&&v.currentWriterCount===0&&v.routeRevision===p.candidateRevision&&v.route==='candidate';
 case 'enable':return migrationMatches(v,p)&&identityMatches(v,p)&&candidateMatches(v,p)&&v.oldStopped===true&&v.candidateStopped===false&&v.releaseMode==='active'&&v.activeConfigurationVerified===true&&v.normalIdentityVerified===true&&v.currentWriterCount===1&&v.route==='candidate'&&v.routeRevision===p.candidateRevision;
 case 'verify':return matches('enable',v,p)&&v.onlineAcceptanceVerified===true&&v.currentWriterCount===1;
 default:return false;
 }
}
/** Durable operator journal, outside application data. No shell, SQL, arbitrary
 * command or production adapter is accepted from a request or plan JSON. */
export function fileReleaseJournal(directory){
 if(!path.isAbsolute(directory))fail('RELEASE_JOURNAL_PATH');
 const root=path.resolve(directory),file=path.join(root,'journal.json'),lock=path.join(root,'operation.lock');
 return {
  async locked(work){await fs.mkdir(root,{recursive:true,mode:0o700});let held;try{held=await fs.open(lock,'wx',0o600);}catch{fail('RELEASE_OPERATION_BUSY');}
   await held.writeFile(JSON.stringify({schema:'jadera-release-lock/1',pid:process.pid,host:hostname(),token:randomUUID()}));await held.sync();
   try{return await work();}finally{await held.close();await fs.unlink(lock);}
  },
  async read(){try{const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1024*1024)fail('RELEASE_JOURNAL_INVALID');return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}},
  async write(value){const temp=path.join(root,'receipt-'+randomUUID()+'.tmp'),f=await fs.open(temp,'wx',0o600);try{await f.writeFile(JSON.stringify(value,null,2));await f.sync();}finally{await f.close();}await fs.rename(temp,file);},
  async inspectLock(){return JSON.parse(await fs.readFile(lock,'utf8'));},
  async recoverLock(expected){
   const current=JSON.parse(await fs.readFile(lock,'utf8'));if(releaseDigest(current)!==releaseDigest(expected)||current.host!==hostname()||!Number.isSafeInteger(current.pid)||current.pid<=0)fail('RELEASE_LOCK_CHANGED');
   try{process.kill(current.pid,0);fail('RELEASE_OWNER_STILL_ALIVE');}catch(error){if(error.code!=='ESRCH')throw error;}
   if(releaseDigest(JSON.parse(await fs.readFile(lock,'utf8')))!==releaseDigest(expected))fail('RELEASE_LOCK_CHANGED');await fs.unlink(lock);
  },
 };
}
export function createReleaseController({journal,observe,perform,now=Date.now}){
 return {
  async advance(plan,expectedPlanHash){return journal.locked(async()=>{
   pinned(plan,expectedPlanHash);const saved=await journal.read(),state=saved??{schema:'jadera-release-journal/1',planHash:plan.planHash,records:[]};validJournal(state,plan);
   if(state.records.some(r=>r.status!=='succeeded'))fail('RELEASE_OUTCOME_UNKNOWN');
   const step=steps[state.records.length];if(!step)return {complete:true,planHash:plan.planHash};
   const before=await observe();fresh(before,now());
   const index=steps.indexOf(step);
   if(index>=2&&!migrationMatches(before,plan))fail('RELEASE_MIGRATION_CHANGED');
   if(index>=3&&!identityMatches(before,plan))fail('RELEASE_IDENTITY_CHANGED');
   if(index>=4&&!candidateMatches(before,plan))fail('RELEASE_CANDIDATE_CHANGED');
   if(step!=='fence'&&step!=='verify'&&(!idle(before)||before.oldStopped!==true))fail('RELEASE_WRITERS_NOT_FENCED');
   if(step==='route'&&(before.releaseMode!=='read-only'||before.currentWriterCount!==0))fail('RELEASE_ROUTE_NOT_READ_ONLY');
   if(step==='enable'&&!matches('route',before,plan))fail('RELEASE_ROUTE_CHANGED');
   if(step==='enable'&&before.normalIdentityVerified!==true)fail('RELEASE_NORMAL_IDENTITY_UNVERIFIED');
   if(step==='verify'&&!matches('enable',before,plan))fail('RELEASE_ACTIVE_WRITER_CHANGED');
   const record={step,status:'pending',beforeHash:releaseDigest(before)};state.records.push(record);await journal.write(state);
   try{await perform(step,plan);const after=await observe();fresh(after,now());if(!matches(step,after,plan))fail('RELEASE_EFFECT_UNCONFIRMED');record.status='succeeded';record.afterHash=releaseDigest(after);await journal.write(state);return {step,status:'succeeded',complete:state.records.length===steps.length};}
   catch(error){record.status='unknown';await journal.write(state);throw error;}
  });},
  async reconcile(plan,expectedPlanHash){return journal.locked(async()=>{
   pinned(plan,expectedPlanHash);const state=await journal.read();if(!state)fail('RELEASE_JOURNAL_PLAN_CHANGED');validJournal(state,plan);const record=state.records.at(-1);if(!record||!['pending','unknown'].includes(record.status))fail('RELEASE_NOT_UNKNOWN');
   const actual=await observe();fresh(actual,now());if(!matches(record.step,actual,plan))fail('RELEASE_EFFECT_UNCONFIRMED');record.status='succeeded';record.afterHash=releaseDigest(actual);record.reconciled=true;await journal.write(state);return {step:record.step,status:'succeeded',reconciled:true};
  });},
 };
}
export function rollbackPlan(plan,observation){
 const failures=[];if(!idle(observation))failures.push('WRITERS_NOT_FENCED');if(observation.routeRevision!==plan.candidateRevision)failures.push('ROUTE_CHANGED');if(!Number.isSafeInteger(observation.newWrites)||observation.newWrites<0)failures.push('DELTA_UNKNOWN');
 const hasWrites=observation.newWrites>0;if(hasWrites&&(!hex.test(observation.deltaHash)||observation.deltaVerified!==true))failures.push('DELTA_NOT_PRESERVED');
 if(observation.newWrites===0&&observation.rollbackIdentityVerified!==true)failures.push('ROLLBACK_IDENTITY_UNVERIFIED');
 return {ready:failures.length===0,failures,restoreOverNewData:false,enableOldWriter:failures.length===0&&!hasWrites,mode:hasWrites?'preserve-delta-and-reconcile':'restore-previous-route',planHash:plan.planHash};
}
