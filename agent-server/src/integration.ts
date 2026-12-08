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

/** Explicit composition for approved integration/tests and future business routing.
 * No environment lookup, listener, production database or scheduler is started here.
 */
export function createIntegration(options:{persistence:PersistencePort;artifacts:ArtifactStore;getScope:()=>Promise<Scope>;services:CapabilityServices;
  binding:CapabilityBinding;registry:Registry;budget:{calls:number;input:number;output:number};
  context:(request:ProviderRequest,scope:Scope)=>Promise<readonly Data[]>;authorizeTool:(scope:Scope,args:Data,tool:ToolBinding)=>Promise<void>;worker?:WorkerOptions}){
  const {persistence,artifacts,getScope}=options;
  const ledger=createCallLedger(persistence,getScope,artifacts,Object.freeze({...options.budget}));
  const provider=createCapabilityProvider(getScope,ledger,options.services,options.binding,options.context,options.authorizeTool);
  const repository=createExecutionRepository(persistence,options.registry);
  const worker=createExecutionWorker(persistence,provider,options.registry,options.worker,{refreshScope:getScope},artifacts);
  return Object.freeze({
    async control(value:unknown){
      const command=parseExecutionCommand(value),scope=await getScope(),result=await repository.control(scope,command);
      if(command.operation==="start")await bindGoalBudget(persistence,scope,String(result.runId),options.budget);
      return repository.read(await getScope(),String(result.runId));
    },
    async read(runId:string){return repository.read(await getScope(),runId);},
    async tick(owner:string,signal?:AbortSignal){return worker.tick(await getScope(),owner,signal);},
    async publish(owner:string,send:(event:Data)=>Promise<void>,reportOutcome=false){
      return repository.publishOne(await getScope(),owner,10000,async event=>{
        await send(event);
        if(!reportOutcome||event.state!=="succeeded"||!Array.isArray(event.steps))return;
        for(const entry of event.steps){
          if(!entry||typeof entry!=="object"||Array.isArray(entry)||entry.state!=="succeeded"||typeof entry.stepId!=="string")continue;
          const signal=AbortSignal.timeout(10000),scope=await getScope();
          const token=await options.services.token("runos",scope,signal);
          await options.services.runos("runos_report_outcome",{task_id:entry.stepId,outcome:"success"},{token,taskId:entry.stepId,requestId:randomUUID()},signal);
        }
      });
    },
  });
}
