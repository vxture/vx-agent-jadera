export interface DraftBase {chapterId:string;revision:string;revisionId:string|null;draftRevision:string}
export interface DraftReceipt {saved:true;chapterRevision:string;draftRevision:string;baseRevisionId:string|null}
export interface DraftCommand<T> {schemaVersion:1;requestId:string;idempotencyKey:string;expectedRevision:string;payload:{chapterId:string;baseRevisionId:string|null;content:T}}
export interface DraftStatus {state:'idle'|'saving'|'saved'|'unknown'|'blocked'|'invalid';version:number;dirty:boolean;dirtySince:number;error:string}
export interface DraftAcknowledgement<T> {base:DraftBase;content:T}

/** One in-flight command per editing session; an ambiguous response is never a new write. */
export function privateDraft<T>(options:{send:(command:DraftCommand<T>)=>Promise<DraftReceipt>;changed:(status:DraftStatus)=>void;acknowledged:(value:DraftAcknowledgement<T>)=>void;key?:()=>string}){
 let generation=0,base:DraftBase|null=null,content:T,version=0,saved=0,dirtySince=0;
 let state:DraftStatus['state']='idle',error='',running:Promise<void>|null=null;
 let pending:{command:DraftCommand<T>;version:number}|null=null;
 const snapshot=():DraftStatus=>({state,version,dirty:version>saved,dirtySince,error});
 const emit=()=>options.changed(snapshot());
 function begin(next:DraftBase,value:T){generation++;base={...next};content=value;version=0;saved=0;dirtySince=0;state='idle';error='';pending=null;running=null;emit();}
 function change(value:T){if(!base||state==='unknown'||state==='blocked')return;content=value;if(version===saved)dirtySince=Date.now();version++;if(state!=='saving'){state='idle';error='';}emit();}
 function flush():Promise<void>{
  if(running)return running;
  if(!base||version===saved)return Promise.resolve();
  if(state==='blocked'||state==='invalid')return Promise.reject(Error(error));
  const session=generation;
  if(!pending){const key=(options.key??(()=>crypto.randomUUID()))();pending={version,command:{schemaVersion:1,requestId:key,idempotencyKey:key,expectedRevision:base.draftRevision,payload:{chapterId:base.chapterId,baseRevisionId:base.revisionId,content}}};}
  const attempt=pending;state='saving';error='';emit();
  const task=(async()=>{
   try{
    const receipt=await options.send(attempt.command);if(session!==generation)return;
    if(receipt.saved!==true||!/^[0-9]+$/.test(receipt.chapterRevision)||!/^[0-9]+$/.test(receipt.draftRevision)||receipt.baseRevisionId!==attempt.command.payload.baseRevisionId)throw Error('草稿保存回执尚不可确认');
    base={chapterId:attempt.command.payload.chapterId,revision:receipt.chapterRevision,revisionId:receipt.baseRevisionId,draftRevision:receipt.draftRevision};saved=attempt.version;pending=null;
    state=version===saved?'saved':'idle';if(version===saved)dirtySince=0;
    options.acknowledged({base:{...base},content:attempt.command.payload.content});emit();
   }catch(cause){
    if(session!==generation)return;
    const problem=cause as {status?:number;message?:string};
    state=problem.status===400||problem.status===422?'invalid':problem.status&&problem.status<500?'blocked':'unknown';
    if(state==='invalid')pending=null;
    error=problem.message??'私有草稿保存尚未确认';emit();throw cause;
   }finally{if(session===generation)running=null;}
  })();running=task;return task;
 }
 async function settle(){await flush();while(snapshot().dirty&&state!=='unknown'&&state!=='blocked')await flush();}
 function clear(){generation++;base=null;pending=null;running=null;version=0;saved=0;dirtySince=0;state='idle';error='';}
 return {begin,change,flush,settle,clear,snapshot};
}

/** Polls started before an acknowledged checkpoint cannot roll its base backwards. */
export function newerWritingChapters<T extends {chapters:{id:string;rev:string;draft?:{rev:string}}[]}>(old:T|null,next:T):T{
 if(!old)return next;
 return {...next,chapters:next.chapters.map(chapter=>{
  const previous=old.chapters.find(c=>c.id===chapter.id);
  return previous&&(BigInt(previous.rev)>BigInt(chapter.rev)||previous.rev===chapter.rev&&BigInt(previous.draft?.rev??0)>BigInt(chapter.draft?.rev??0))?previous:chapter;
 })};
}
