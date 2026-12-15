import {runtime} from './runtime';
import {businessWritesAllowed} from './release-mode';
import {ERROR_DEFINITIONS} from '../../../agent-server/dist/errors.js';
function safeWorkerError(error:unknown){if(!error||typeof error!=='object')return 'UNEXPECTED';const code='code' in error?error.code:null;const publicCode=typeof code==='string'&&Object.hasOwn(ERROR_DEFINITIONS,code)?code:'UNEXPECTED';const cause='cause' in error&&error.cause&&typeof error.cause==='object'&&'code' in error.cause?error.cause.code:null;return publicCode+(typeof cause==='string'&&/^[A-Z0-9_]{5,40}$/.test(cause)?':'+cause:'');}
/** Host scheduling only. Every operation still uses R2 PG dispatch and fencing. */
export function startOfficeRunner(){
 if(!businessWritesAllowed()||process.env.JADERA_CLOUD_OFFICE_WORKER_ENABLED!=='true')return;
 const global=globalThis as typeof globalThis&{jaderaOfficeRunner?:boolean};if(global.jaderaOfficeRunner)return;global.jaderaOfficeRunner=true;
 const owner='office-'+crypto.randomUUID();let cursor='0',stopping=false;
 const stop=()=>{stopping=true;};process.once('SIGTERM',stop);process.once('SIGINT',stop);
 const cycle=async()=>{try{const result=await runtime().officeWork(owner,cursor);cursor=result.cursor;}catch{
  // Never log provider URLs, credentials, bodies or untrusted error messages.
  console.error('JADERA_OFFICE_WORK_UNAVAILABLE');
 }finally{if(!stopping)setTimeout(()=>void cycle(),2000).unref();}};
 void cycle();
}

export function startTenderRunner(){
 if(!businessWritesAllowed()||process.env.JADERA_CLOUD_TENDER_WORKER_ENABLED!=='true')return;
 const state=globalThis as typeof globalThis&{jaderaTenderRunner?:boolean};if(state.jaderaTenderRunner)return;state.jaderaTenderRunner=true;
 const abort=new AbortController(),owner='tender-'+crypto.randomUUID();let cursor='0',contentCursor='0';
 const stop=()=>abort.abort();process.once('SIGTERM',stop);process.once('SIGINT',stop);
 const cycle=async()=>{try{const content=await runtime().contentWork(owner,contentCursor,abort.signal);contentCursor=content.cursor;const result=await runtime().tenderWork(owner,cursor,abort.signal);cursor=result.cursor;}catch(error){console.error('JADERA_TENDER_WORK_UNAVAILABLE',safeWorkerError(error));}
  finally{if(!abort.signal.aborted)setTimeout(()=>void cycle(),1000).unref();}};
 void cycle();
}

export function startDeliveryRunner(){
 if(!businessWritesAllowed()||process.env.JADERA_CLOUD_DELIVERY_WORKER_ENABLED!=='true')return;
 const state=globalThis as typeof globalThis&{jaderaDeliveryRunner?:boolean};if(state.jaderaDeliveryRunner)return;state.jaderaDeliveryRunner=true;
 const abort=new AbortController(),owner='delivery-'+crypto.randomUUID();let cursor='0';const stop=()=>abort.abort();process.once('SIGTERM',stop);process.once('SIGINT',stop);
 const cycle=async()=>{try{const result=await runtime().deliveryWork(owner,cursor,abort.signal);cursor=result.cursor;}catch(error){console.error('JADERA_DELIVERY_WORK_UNAVAILABLE',safeWorkerError(error));}finally{if(!abort.signal.aborted)setTimeout(()=>void cycle(),1000).unref();}};void cycle();
}
