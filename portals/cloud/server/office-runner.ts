import {runtime} from './runtime';
/** Host scheduling only. Every operation still uses R2 PG dispatch and fencing. */
export function startOfficeRunner(){
 if(process.env.JADERA_CLOUD_OFFICE_WORKER_ENABLED!=='true')return;
 const global=globalThis as typeof globalThis&{jaderaOfficeRunner?:boolean};if(global.jaderaOfficeRunner)return;global.jaderaOfficeRunner=true;
 const owner='office-'+crypto.randomUUID();let cursor='0',stopping=false;
 const stop=()=>{stopping=true;};process.once('SIGTERM',stop);process.once('SIGINT',stop);
 const cycle=async()=>{try{const result=await runtime().officeWork(owner,cursor);cursor=result.cursor;}catch{
  // Never log provider URLs, credentials, bodies or untrusted error messages.
  console.error('JADERA_OFFICE_WORK_UNAVAILABLE');
 }finally{if(!stopping)setTimeout(()=>void cycle(),2000).unref();}};
 void cycle();
}
