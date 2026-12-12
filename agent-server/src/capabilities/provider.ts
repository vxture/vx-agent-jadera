import type { Scope } from "../scope.js";
import { assertScope } from "../scope.js";
import { CloudError } from "../errors.js";
import { data,digest,type Data,type Provider,type ProviderRequest,type Progress,type ProviderResult } from "../execution/contracts.js";
import { isIdentifier } from "../contracts.js";
import type { CallLedger } from "../execution/calls.js";
import type { AtlasResult } from "./atlas.js";
import { conforms } from "./schema.js";
import { object } from "../platform/http.js";

export interface ToolBinding {readonly name:string;readonly capabilityId:string;readonly version:string;readonly operation:string;readonly inputSchema:Data;readonly outputSchema:Data;readonly description:string}
export interface CapabilityBinding {readonly endpointCode:string;readonly version:string;readonly maxTokens:number;readonly maxRounds:number;readonly outputSchema:Data;readonly tools:readonly ToolBinding[];readonly purpose:"business"|"acceptance";readonly thinking?:"off"|"on"}
export interface CapabilityServices {
  atlas(input:{token:string;tenantId:string;taskId:string;requestId:string;messages:readonly Data[];endpointCode:string;maxTokens:number;tools?:readonly Data[];purpose:"business"|"acceptance";thinking?:"off"|"on"},progress:(p:Progress)=>Promise<void>,signal:AbortSignal):Promise<AtlasResult>;
  runos(name:"runos_resolve"|"runos_invoke"|"runos_report_outcome",args:Data,context:{token:string;taskId:string;requestId:string},signal:AbortSignal):Promise<Data>;
  token(audience:"atlas"|"runos",scope:Scope,signal:AbortSignal):Promise<string>;
}
/** One immutable scoped composition; every model/tool operation uses the same durable CallLedger. */
export function createCapabilityProvider(getScope:()=>Promise<Scope>,ledger:CallLedger,services:CapabilityServices,binding:CapabilityBinding,
  context:(request:ProviderRequest,scope:Scope)=>Promise<readonly Data[]>,authorizeTool:(scope:Scope,args:Data,tool:ToolBinding)=>Promise<void>):Provider{
  const config=data(binding,65536) as unknown as CapabilityBinding;
  if(!Number.isInteger(config.maxRounds)||config.maxRounds<1||config.maxRounds>4||!Number.isInteger(config.maxTokens)||config.maxTokens<1||config.maxTokens>4096
    ||config.tools.some(t=>!t.version||["stable","latest"].includes(t.version)))throw new CloudError("CONTRACT_INVALID");
  const workflow=async(request:ProviderRequest,signal:AbortSignal,progress:(p:Progress)=>Promise<void>):Promise<ProviderResult>=>{
    try{
      const messages=[...await context(request,await getScope())];let text=0,reasoning=0,tools=0;
      for(let round=0;round<config.maxRounds;round++){
        const scope=await getScope();assertScope(scope,"capability.invoke");
        const toolDefinitions=config.tools.map(t=>data({name:t.name,description:t.description,parameters:t.inputSchema}));
        const input=data({messages,endpointCode:config.endpointCode,tools:toolDefinitions,purpose:config.purpose,...(config.thinking?{thinking:config.thinking}:{})});
        const modelTicket=await services.token("atlas",await getScope(),signal);
        const result=await ledger.call(request,{slot:"model-"+round,provider:"atlas",operation:"chat",version:config.version,input,inputLimit:Buffer.byteLength(JSON.stringify(input))+512,outputLimit:config.maxTokens},async id=>{
          const response=await services.atlas({token:modelTicket,tenantId:scope.tenantId,taskId:request.stepId,requestId:id,messages,endpointCode:config.endpointCode,maxTokens:config.maxTokens,tools:toolDefinitions,purpose:config.purpose,...(config.thinking?{thinking:config.thinking}:{})},async p=>{await progress({...p,textChars:text+p.textChars,reasoningChars:reasoning+p.reasoningChars,toolCalls:tools+(p.toolCalls??0)});},signal);
          return {value:data(response),receipt:id,usage:response.usage};
        });
        const message=data(result.message);messages.push(message);
        text+=Array.from(String(message.content??"")).length;
        reasoning+=Number(data(result.counts).reasoningChars);
        // Prior private reasoning envelopes stay in message history; raw thought is not projected.
        const calls=message.toolCalls;
        if(result.finishReason==="stop"){
          const answer=JSON.parse(String(message.content));
          if(!conforms(answer,config.outputSchema))throw new CloudError("CAPABILITY_PROTOCOL");
          return {kind:"success",value:data(answer),receipt:"call-chain-"+request.attemptId};
        }
        if(!Array.isArray(calls)||!calls.length||round+1>=config.maxRounds)throw new CloudError("CAPABILITY_PROTOCOL");
        for(const candidate of calls){
          const call=data(candidate),tool=config.tools.find(t=>t.name===call.name),args=data(call.arguments);
          if(!tool||!conforms(args,tool.inputSchema))throw new CloudError("FORBIDDEN");
          const current=await getScope();await authorizeTool(current,args,tool);
          const ticket=await services.token("runos",await getScope(),signal);
          const output=await ledger.call(request,{slot:"tool-"+(tools++),provider:"runos",operation:tool.operation,version:tool.version,input:data({capabilityId:tool.capabilityId,arguments:args}),inputLimit:0,outputLimit:0},async id=>{
            const meta={token:ticket,taskId:request.stepId,requestId:id};
            const resolved=await services.runos("runos_resolve",{capability_id:tool.capabilityId,version:tool.version},meta,signal);
            const contract=object(resolved.structuredContent),ops=object(contract.contract).operations;
            const operation=Array.isArray(ops)?ops.map(object).find(o=>o.operation===tool.operation):undefined;
            if(contract.capability_id!==tool.capabilityId||contract.version!==tool.version||!operation||operation.interactionMode!=="sync"||operation.riskLevel!=="read")throw new CloudError("CAPABILITY_UNAVAILABLE");
            if(digest(operation.inputSchema)!==digest(tool.inputSchema)||digest(operation.outputSchema)!==digest(tool.outputSchema))throw new CloudError("CAPABILITY_UNAVAILABLE");
            const result=await services.runos("runos_invoke",{capability_id:tool.capabilityId,version:tool.version,operation:tool.operation,arguments:args},{...meta,token:await services.token("runos",await getScope(),signal)},signal);
            if(result.status==="not_sent")return {value:result,receipt:id,usage:null,state:"not_sent"};
            if(result.status==="known_failed")return {value:result,receipt:id,usage:null,state:"failed"};
            const structured=data(result.structuredContent),vxture=object(structured._meta).vxture,receipt=object(vxture);
            const { _meta,...payload }=structured;
            if(receipt.version_resolved!==tool.version||!isIdentifier(receipt.call_id)||!conforms(payload,tool.outputSchema))throw new CloudError("CAPABILITY_PROTOCOL");
            return {value:data({structured:payload,content:result.content??[]}),receipt:receipt.call_id,usage:null};
          });
          messages.push(data({role:"tool",toolCallId:call.id,name:tool.name,content:JSON.stringify(output)}));
        }
        await progress({textChars:text,reasoningChars:reasoning,toolCalls:tools,hasData:true});
      }
      throw new CloudError("EXECUTION_BUDGET_EXHAUSTED");
    }catch(error){
      if(error instanceof CloudError&&error.code==="EXECUTION_LEASE_LOST")throw error;
      if(error instanceof CloudError&&["AUTH_EXPIRED","FORBIDDEN","SCOPE_INVALID","SCOPE_MISMATCH"].includes(error.code))return {kind:"authorization_required",code:error.code};
      if(error instanceof CloudError&&error.code==="CAPABILITY_UNAVAILABLE")return {kind:"waiting_capability",code:error.code};
      if(error instanceof CloudError&&error.code==="CAPABILITY_RETRY_LATER")return {kind:"deferred",code:"RATE_LIMITED",retryAfterMs:1000};
      if(error instanceof CloudError&&["EXECUTION_BUDGET_EXHAUSTED","CAPABILITY_PROTOCOL"].includes(error.code))return {kind:"known_failed",code:error.code};
      return {kind:"unknown",code:error instanceof CloudError?error.code:"CAPABILITY_PROTOCOL"};
    }
  };
  return Object.freeze<Provider>({querySupported:true,execute:(request,progress,signal)=>workflow(request,signal,progress),query:(request,signal,progress=async()=>{})=>workflow(request,signal,progress)});
}
