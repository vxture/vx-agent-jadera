import test from 'node:test';
import assert from 'node:assert/strict';
import {privateDraft,newerWritingChapters,type DraftCommand,type DraftReceipt,type DraftStatus} from '../ui/draft-checkpoint';
const base={chapterId:'chapter-a',revision:'4',revisionId:'public-a',draftRevision:'2'};
function deferred<T>(){let resolve!:(value:T)=>void,reject!:(error:unknown)=>void;const promise=new Promise<T>((ok,no)=>{resolve=ok;reject=no;});return {promise,resolve,reject};}
function fixture(){const requests:{command:DraftCommand<string>;reply:ReturnType<typeof deferred<DraftReceipt>>}[]=[],states:DraftStatus[]=[],acknowledged:unknown[]=[];let key=0;
 const draft=privateDraft<string>({key:()=>String(++key),changed:s=>states.push(s),acknowledged:a=>acknowledged.push(a),send:command=>{const reply=deferred<DraftReceipt>();requests.push({command,reply});return reply.promise;}});
 draft.begin(base,'original');const receipt=(index:number)=>({saved:true,chapterRevision:String(5+index),draftRevision:String(3+index),baseRevisionId:'public-a'} as const);
 return {draft,requests,states,acknowledged,receipt};}
test('checkpoint allows newer typing while one original command is in flight',async()=>{
 const f=fixture();f.draft.change('first');const pending=f.draft.flush();f.draft.change('second');assert.equal(f.draft.flush(),pending);assert.equal(f.requests.length,1);
 f.requests[0]!.reply.resolve(f.receipt(0));await pending;assert.equal(f.draft.snapshot().dirty,true);assert.equal(f.draft.snapshot().state,'idle');
 const second=f.draft.flush();assert.equal(f.requests[1]!.command.payload.content,'second');assert.equal(f.requests[1]!.command.expectedRevision,'3');f.requests[1]!.reply.resolve(f.receipt(1));await second;
 assert.equal(f.draft.snapshot().dirty,false);assert.equal(f.draft.snapshot().state,'saved');
});
test('lost receipt freezes new writes and explicitly replays the identical command',async()=>{
 const f=fixture();f.draft.change('first');const failed=f.draft.flush();f.draft.change('typed before connection failed');f.requests[0]!.reply.reject(Object.assign(Error('lost'),{status:503}));await assert.rejects(failed);
 f.draft.change('must not be accepted while unknown');assert.equal(f.draft.snapshot().version,2);assert.equal(f.draft.snapshot().state,'unknown');
 const retry=f.draft.flush();assert.equal(f.requests[1]!.command,f.requests[0]!.command);f.requests[1]!.reply.resolve(f.receipt(0));await retry;
 const remaining=f.draft.flush();assert.equal(f.requests[2]!.command.payload.content,'typed before connection failed');assert.equal(f.requests[2]!.command.expectedRevision,'3');f.requests[2]!.reply.resolve(f.receipt(1));await remaining;
});
test('permission or CAS rejection cannot silently rebase or auto retry',async()=>{
 for(const status of [401,403,409]){const f=fixture();f.draft.change('mine');const pending=f.draft.flush();f.requests[0]!.reply.reject(Object.assign(Error('blocked'),{status}));await assert.rejects(pending);await assert.rejects(f.draft.flush());assert.equal(f.requests.length,1);assert.equal(f.draft.snapshot().dirty,true);}
});
test('a late response cannot acknowledge a different chapter or editing session',async()=>{
 const f=fixture();f.draft.change('old chapter');const pending=f.draft.flush();f.draft.begin({...base,chapterId:'chapter-b'},'new chapter');f.draft.change('new typing');f.requests[0]!.reply.resolve(f.receipt(0));await pending;assert.equal(f.acknowledged.length,0);assert.equal(f.draft.snapshot().dirty,true);
 const next=f.draft.flush();assert.equal(f.requests[1]!.command.payload.chapterId,'chapter-b');f.requests[1]!.reply.resolve(f.receipt(0));await next;
});
test('a definite content validation rejection permits corrections without blind retry',async()=>{
 const f=fixture();f.draft.change('incomplete');const first=f.draft.flush();f.requests[0]!.reply.reject(Object.assign(Error('invalid block'),{status:400}));await assert.rejects(first);assert.equal(f.draft.snapshot().state,'invalid');await assert.rejects(f.draft.flush());
 f.draft.change('corrected');const corrected=f.draft.flush();assert.equal(f.requests[1]!.command.payload.content,'corrected');assert.notEqual(f.requests[1]!.command.idempotencyKey,f.requests[0]!.command.idempotencyKey);f.requests[1]!.reply.resolve(f.receipt(0));await corrected;assert.equal(f.draft.snapshot().dirty,false);
});
test('unknown or malformed acknowledgement never marks input as persisted',async()=>{
 const f=fixture();f.draft.change('mine');const pending=f.draft.flush();f.requests[0]!.reply.resolve({...f.receipt(0),baseRevisionId:'wrong'});await assert.rejects(pending);assert.equal(f.draft.snapshot().state,'unknown');assert.equal(f.draft.snapshot().dirty,true);assert.equal(f.acknowledged.length,0);
});
test('old polls retain an acknowledged private draft while newer public revisions still win',()=>{
 const old={chapters:[{id:'a',rev:'8',draft:{rev:'5',content:'private'}}]};
 assert.equal(newerWritingChapters(old,{chapters:[{id:'a',rev:'7',draft:{rev:'4',content:'old'}}]}).chapters[0],old.chapters[0]);
 assert.equal(newerWritingChapters(old,{chapters:[{id:'a',rev:'8',draft:{rev:'4',content:'old'}}]}).chapters[0],old.chapters[0]);
 assert.equal(newerWritingChapters(old,{chapters:[{id:'a',rev:'9',draft:{rev:'6',content:'new'}}]}).chapters[0]!.rev,'9');
});
