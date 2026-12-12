import type {ContentView} from './content';
/** One shared projection; an unavailable response is never an empty new job. */
export function mergeContentView(old:ContentView|null,next:ContentView):ContentView{
 if(!old?.execution)return next;
 if(!next.execution)throw Error('尚未读到当前任务记录，保留上次进展。');
 if(old.execution.runId!==next.execution.runId)return next;
 if(BigInt(next.execution.sourceSequence)<BigInt(old.execution.sourceSequence))return old;
 if(old.childExecution&&next.childExecution?.runId===old.childExecution.runId&&BigInt(next.childExecution.sourceSequence)<BigInt(old.childExecution.sourceSequence))return {...next,childExecution:old.childExecution};
 return next;
}
