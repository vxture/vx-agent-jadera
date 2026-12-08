import type { Scope } from "./scope.js";
import type { PersistencePort } from "./ports.js";
import { createExecutionRepository } from "./execution/repository.js";
import { createExecutionWorker,type WorkerOptions } from "./execution/worker.js";
import { createCallLedger } from "./execution/calls.js";
import { bindGoalBudget } from "./execution/delegation.js";
import type { ArtifactStore } from "./execution/artifacts.js";
import { parseExecutionCommand,type Registry,type ProviderRequest,type Data } from "./execution/contracts.js";
import { createCapabilityProvider,type CapabilityBinding,type CapabilityServices,type ToolBinding } from "./capabilities/provider.js";
import { randomUUID } from "node:crypto";
import { CloudError,errorEnvelope,type ErrorCode } from "./errors.js";
import { assertProposalInput } from "./proposals/service.js";

export interface OutcomeObservation {readonly runId:string;readonly stepId:string;readonly state:"reported"|"unconfirmed";readonly code?:ErrorCode}
function record(value:unknown):value is Data{return !!value&&typeof value==="object"&&!Array.isArray(value);}
function completedToolSteps(event:Data):string[]{
  if(event.state!=="succeeded"||!Array.isArray(event.steps)||!Array.isArray(event.calls))return [];
  const tools=new Set(event.calls.filter(record).filter(call=>call.provider==="runos"&&call.status==="succeeded"&&typeof call.receipt==="string").map(call=>call.stepId));
  return event.steps.filter(record).filter(step=>step.state==="succeeded"&&typeof step.stepId==="string"&&tools.has(step.stepId)).map(step=>String(step.stepId));
}

/** Explicit composition for approved integration/tests and future business routing.
 * No environment lookup, listener, production database or scheduler is started here.
 */
export function createIntegration(options:{persistence:PersistencePort;artifacts:ArtifactStore;getScope:()=>Promise<Scope>;services:CapabilityServices;
  binding:CapabilityBinding;registry:Registry;budget:{calls:number;input:number;output:number};
  context:(request:ProviderRequest,scope:Scope)=>Promise<readonly Data[]>;authorizeTool:(scope:Scope,args:Data,tool:ToolBinding)=>Promise<void>;worker?:WorkerOptions;
  observeOutcome?:(value:OutcomeObservation)=>void}){
  const {persistence,artifacts,getScope}=options;
  const ledger=createCallLedger(persistence,getScope,artifacts,Object.freeze({...options.budget}));
  const provider=createCapabilityProvider(getScope,ledger,options.services,options.binding,options.context,options.authorizeTool);
  const repository=createExecutionRepository(persistence,options.registry);
  const worker=createExecutionWorker(persistence,provider,options.registry,options.worker,{refreshScope:getScope,validateInput:assertProposalInput},artifacts);
  const reportStepOutcome=async(runId:string,stepId:string)=>{
    let report:OutcomeObservation={runId,stepId,state:"reported"};
    try{
      const signal=AbortSignal.timeout(10000),scope=await getScope();
      const token=await options.services.token("runos",scope,signal);
      const result=await options.services.runos("runos_report_outcome",{task_id:stepId,outcome:"success"},{token,taskId:stepId,requestId:randomUUID()},signal);
      if(result.status==="known_failed"||result.status==="not_sent")throw new CloudError("CAPABILITY_UNAVAILABLE");
    }catch(error){report={...report,state:"unconfirmed",code:errorEnvelope(error,"outcome").error.code};}
    // Feedback and its observer cannot undo an acknowledged business event.
    try{options.observeOutcome?.(Object.freeze(report));}catch{/* Observer is best effort too. */}
  };
  return Object.freeze({
    async control(value:unknown){
      const command=parseExecutionCommand(value),scope=await getScope(),result=await repository.control(scope,command);
      if(command.operation==="start")await bindGoalBudget(persistence,scope,String(result.runId),options.budget);
      return repository.read(await getScope(),String(result.runId));
    },
    async read(runId:string){return repository.read(await getScope(),runId);},
    async tick(owner:string,signal?:AbortSignal){return worker.tick(await getScope(),owner,signal);},
    async publish(owner:string,send:(event:Data)=>Promise<void>,reportOutcome=false){
      const delivered:Data[]=[];
      const published=await repository.publishOne(await getScope(),owner,10000,async event=>{await send(event);delivered.push(event);});
      const event=delivered[0];
      if(published&&reportOutcome&&event){
        for(const stepId of completedToolSteps(event))await reportStepOutcome(String(event.runId),stepId);
      }
      return published;
    },
  });
}
