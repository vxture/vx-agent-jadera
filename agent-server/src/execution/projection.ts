import { data,revision,uuid,type Data } from "./contracts.js";
import { CloudError } from "../errors.js";

/** Shared client-independent reducer. Failure/gaps retain the last known snapshot. */
export function createExecutionView(runId:string){
  uuid(runId);let value:Data|undefined,stale=true;
  return Object.freeze({
    read:()=>Object.freeze({snapshot:value,stale}),
    unavailable(){stale=true;},
    accept(input:unknown,source:"snapshot"|"event"){
      const next=data(input);
      if(next.schemaVersion!==2||next.runId!==runId)throw new CloudError("CONTRACT_INVALID");
      const seq=BigInt(revision(next.sourceSequence)),prev=BigInt(String(value?.sourceSequence??"0"));
      if(value&&seq<=prev)return "ignored";
      if(source==="event"&&seq!==prev+1n){stale=true;return "snapshot_required";}
      value=next;stale=false;return "accepted";
    },
  });
}
