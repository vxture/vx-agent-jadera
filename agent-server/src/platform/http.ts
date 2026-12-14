import { request as tlsRequest } from "node:https";
import { request as loopbackRequest } from "node:http";
import { CloudError } from "../errors.js";

export interface WireResponse { readonly status:number; readonly headers:Readonly<Record<string,string>>; readonly body:AsyncIterable<Uint8Array> }
export interface WireRequest { readonly method?:"GET"|"POST"; readonly headers?:Readonly<Record<string,string>>; readonly body?:string; readonly signal?:AbortSignal }
export interface HttpPort { send(path:string,options?:WireRequest):Promise<WireResponse> }
export class ProviderWireError extends CloudError {
  constructor(readonly httpStatus:number,readonly providerCode:string){super("CAPABILITY_PROTOCOL");}
}
/** Fixed configured origin. No redirects, ambient credentials, caller URLs or automatic retries. */
export function createHttpPort(origin:string,options:{loopbackTest?:boolean;verifiedTunnel?:boolean;headerMs?:number;encryptedMeshHosts?:readonly string[]}={}):HttpPort {
  const base=new URL(origin),headerMs=options.headerMs??10000;
  const test=(options.loopbackTest===true||options.verifiedTunnel===true)&&base.protocol==="http:"&&["127.0.0.1","[::1]"].includes(base.hostname);
  const octets=base.hostname.split(".").map(Number);
  const mesh=base.protocol==="http:"&&options.encryptedMeshHosts?.includes(base.hostname)===true&&octets.length===4
    &&octets[0]===100&&octets[1]!>=64&&octets[1]!<=127&&octets.every(n=>Number.isInteger(n)&&n>=0&&n<=255);
  if((base.protocol!=="https:"&&!test&&!mesh)||base.username||base.password||base.search||base.hash||base.pathname!=="/"
    ||!Number.isInteger(headerMs)||headerMs<1||headerMs>60000)throw new CloudError("CONTRACT_INVALID");
  return Object.freeze({send(path:string,input:WireRequest={}){
    if(!path.startsWith("/")||path.startsWith("//")||path.includes("\\")||new URL(path,base).origin!==base.origin)throw new CloudError("CONTRACT_INVALID");
    return new Promise<WireResponse>((resolve,reject)=>{
      const request=(test||mesh?loopbackRequest:tlsRequest)(new URL(path,base),{method:input.method??"GET",headers:input.headers??{},signal:input.signal??AbortSignal.timeout(15000)},response=>{
        clearTimeout(timer);
        const headers:Record<string,string>={};
        for(const [key,value] of Object.entries(response.headers))if(typeof value==="string")headers[key]=value;
        resolve({status:response.statusCode??0,headers,body:response});
      });
      const timer=setTimeout(()=>request.destroy(new Error("HEADER_TIMEOUT")),headerMs);
      request.on("error",()=>{clearTimeout(timer);reject(new CloudError("CAPABILITY_TRANSPORT"));});
      request.end(input.body);
    });
  }});
}
export async function readBytes(response:WireResponse,limit=1048576):Promise<Uint8Array>{
  const chunks:Uint8Array[]=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>limit){throw new CloudError("CAPABILITY_PROTOCOL");}chunks.push(chunk);}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}
export function object(value:unknown):Record<string,unknown>{
  if(!value||Array.isArray(value)||typeof value!=="object")throw new CloudError("CAPABILITY_PROTOCOL");
  return value as Record<string,unknown>;
}
export async function readJson(response:WireResponse):Promise<Record<string,unknown>>{
  try{return object(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await readBytes(response))));}
  catch{throw new CloudError("CAPABILITY_PROTOCOL");}
}
