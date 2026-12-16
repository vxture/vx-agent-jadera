import { CloudError } from "../errors.js";
import { data,type Data,type Progress } from "../execution/contracts.js";
import { object,readJson,ProviderWireError,type HttpPort,type WireResponse } from "../platform/http.js";

export interface AtlasResult { readonly message:Data; readonly modelCode:string;readonly usage:Data|null;readonly finishReason:string;readonly counts:{readonly textChars:number;readonly reasoningChars:number} }
/** Atlas854e3fd9 StreamEvent, followed by [DONE]. Partial content is never a result. */
export async function readAtlas(response:WireResponse,progress:(value:Progress)=>Promise<void>,requestId:string,signal:AbortSignal):Promise<AtlasResult>{
  if(response.status!==200||!response.headers["content-type"]?.startsWith("text/event-stream")){
    let code="INVALID_STREAM";
    try{const body=await readJson(response),candidate=body.code??(body.error&&typeof body.error==="object"?object(body.error).code:undefined);if(typeof candidate==="string"&&/^[A-Z_]{1,64}$/.test(candidate)){code=candidate;}}catch{}
    throw new ProviderWireError(response.status,code);
  }
  const decoder=new TextDecoder("utf-8",{fatal:true});let buffer="",text="",textChars=0,reasoningChars=0,bytes=0;
  const tools:Data[]=[];let done:Record<string,unknown>|undefined,ended=false;
  const frame=async(raw:string)=>{
    if(Buffer.byteLength(raw)>1048576)throw new CloudError("CAPABILITY_PROTOCOL");
    const payload=raw.split(/\r?\n/).filter(s=>s.startsWith("data:")).map(s=>s.slice(5).replace(/^ /,"")).join("\n");
    if(!payload)return;
    if(ended)throw new CloudError("CAPABILITY_PROTOCOL");
    if(payload==="[DONE]"){if(!done){throw new CloudError("CAPABILITY_PROTOCOL");}ended=true;return;}
    const event=object(JSON.parse(payload));if(done)throw new CloudError("CAPABILITY_PROTOCOL");
    if(event.type==="text"||event.type==="reasoning"){
      if(typeof event.delta!=="string")throw new CloudError("CAPABILITY_PROTOCOL");
      if(!event.delta)return;
      bytes+=Buffer.byteLength(event.delta);if(bytes>1048576)throw new CloudError("CAPABILITY_PROTOCOL");
      if(event.type==="text"){text+=event.delta;textChars+=Array.from(event.delta).length;}else reasoningChars+=Array.from(event.delta).length;
      await progress({textChars,reasoningChars,hasData:true,providerRequestId:requestId,...(tools.length?{toolCalls:tools.length}:{})});
    }else if(event.type==="tool_call"){
      const call=object(event.toolCall);
      if(typeof call.id!=="string"||!call.id||typeof call.name!=="string"||!call.name||tools.length>=8||tools.some(t=>t.id===call.id))throw new CloudError("CAPABILITY_PROTOCOL");
      object(call.arguments);bytes+=Buffer.byteLength(JSON.stringify(call));if(bytes>1048576){throw new CloudError("CAPABILITY_PROTOCOL");}tools.push(data(call));
      await progress({textChars,reasoningChars,hasData:true,providerRequestId:requestId,toolCalls:tools.length});
    }else if(event.type==="done"){done=event;}
    else if(event.type==="error")throw new ProviderWireError(response.status,typeof event.code==="string"&&/^[A-Z_]{1,64}$/.test(event.code)?event.code:"INVALID_STREAM");
    else throw new CloudError("CAPABILITY_PROTOCOL");
  };
  try{
    for await(const chunk of response.body){
      signal.throwIfAborted();buffer+=decoder.decode(chunk,{stream:true});
      let match:RegExpExecArray|null;
      while((match=/\r?\n\r?\n/.exec(buffer))){const raw=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);await frame(raw);}
      if(Buffer.byteLength(buffer)>1048576)throw new CloudError("CAPABILITY_PROTOCOL");
      if(ended)break;
    }
    decoder.decode();signal.throwIfAborted();
    if(!ended||!done||typeof done.modelCode!=="string"||!done.modelCode||!["stop","tool_calls","length"].includes(String(done.finishReason)))throw new CloudError("CAPABILITY_PROTOCOL");
    if(done.finishReason==="tool_calls"&&!tools.length||done.finishReason==="stop"&&!text.trim())throw new CloudError("CAPABILITY_PROTOCOL");
    let usage:Data|null=null;
    if(done.usage!==undefined){const u=object(done.usage);if(!["promptTokens","completionTokens","totalTokens"].every(k=>Number.isSafeInteger(u[k])&&Number(u[k])>=0)){throw new CloudError("CAPABILITY_PROTOCOL");}usage=data(u);}
    const message=data({role:"assistant",content:text,...(tools.length?{toolCalls:tools}:{}),...(done.reasoning===undefined?{}:{reasoning:data(done.reasoning)})});
    return {message,modelCode:done.modelCode,usage,finishReason:String(done.finishReason),counts:{textChars,reasoningChars}};
  }catch(error){if(error instanceof ProviderWireError){throw error;}throw new CloudError("CAPABILITY_PROTOCOL");}
}
export const atlasMaxOutputTokens=4096;
export function createAtlas(http:HttpPort){
  return async(input:{token:string;tenantId:string;taskId:string;requestId:string;messages:readonly Data[];endpointCode:string;maxTokens:number;tools?:readonly Data[];thinking?:"off"|"on";purpose:"business"|"acceptance"},progress:(p:Progress)=>Promise<void>,signal:AbortSignal):Promise<AtlasResult>=>{
    if(!Number.isInteger(input.maxTokens)||input.maxTokens<1||input.maxTokens>atlasMaxOutputTokens)throw new CloudError("CONTRACT_INVALID");
    const body={tenantId:input.tenantId,taskId:input.taskId,requestId:input.requestId,messages:input.messages,endpointCode:input.endpointCode,maxTokens:input.maxTokens,
      ...(input.tools?{tools:input.tools}:{}),...(input.thinking?{thinking:input.thinking}:{}),stream:true,usageType:"normal"};
    const response=await http.send("/v1/chat",{method:"POST",headers:{authorization:"Bearer "+input.token,"content-type":"application/json",accept:"text/event-stream"},body:JSON.stringify(body),signal});
    // Keep reading the response while a progress update waits for the worker's
    // authorization and transaction. The latest cumulative counts replace older ones.
    let pending:Promise<void>|undefined,latest:Progress|undefined,failure:{error:unknown}|undefined;
    const flush=()=>{
      if(!latest||failure||signal.aborted)return;
      const update=latest;
      latest=undefined;
      pending=Promise.resolve().then(()=>progress(update)).catch(error=>{failure={error};}).finally(()=>{
        pending=undefined;
        flush();
      });
    };
    try{
      const result=await readAtlas(response,async value=>{
        if(failure)throw failure.error;
        latest=value;
        if(!pending)flush();
      },input.requestId,signal);
      while(pending)await pending;
      if(failure)throw failure.error;
      signal.throwIfAborted();
      return result;
    }finally{
      latest=undefined;
    }
  };
}
