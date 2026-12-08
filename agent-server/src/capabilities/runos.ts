import { CloudError } from "../errors.js";
import { data,type Data } from "../execution/contracts.js";
import { object,readJson,type HttpPort } from "../platform/http.js";
import { createHash } from "node:crypto";

export function createRunos(http:HttpPort){
  return async(name:"runos_discover"|"runos_resolve"|"runos_invoke"|"runos_report_outcome",args:Data,context:{token:string;taskId:string;requestId:string},signal:AbortSignal):Promise<Data>=>{
    const response=await http.send("/v1/mcp",{method:"POST",headers:{authorization:"Bearer "+context.token,"content-type":"application/json",accept:"application/json, text/event-stream","mcp-protocol-version":"2025-06-18"},body:JSON.stringify({jsonrpc:"2.0",id:context.requestId,method:"tools/call",params:{name,arguments:args,_meta:{vxture:{task_id:context.taskId,agent_version:"jadera-r22"}}}}),signal});
    if(response.status!==200)throw new CloudError("CAPABILITY_TRANSPORT");
    const rpc=await readJson(response);
    if(rpc.jsonrpc!=="2.0"||rpc.id!==context.requestId||rpc.error!==undefined)throw new CloudError("CAPABILITY_PROTOCOL");
    const result=object(rpc.result);
    if(result.isError===true){
      const error=object(result.structuredContent);
      // Only the formal pre-execution refusal can be classified as not sent.
      if(error.code==="RATE_LIMITED")return {status:"not_sent",code:"RATE_LIMITED"};
      return {status:"known_failed",code:"RUNOS_REFUSED"};
    }
    if(result.isError!==undefined&&result.isError!==false||result.structuredContent===undefined&&!Array.isArray(result.content))throw new CloudError("CAPABILITY_PROTOCOL");
    return data(result,1048576);
  };
}
export interface SkillTrust { readonly contract:string;verify(digest:string,capability:string,version:string,meta:Data):Promise<boolean> }
/** Integrity and publisher trust are distinct. No trust adapter means no executable package. */
export async function verifySkill(result:Data,capability:string,version:string,trust?:SkillTrust):Promise<{content:string;digest:string}>{
  const blocks=result.content;if(!Array.isArray(blocks)||!blocks.length)throw new CloudError("CAPABILITY_PROTOCOL");
  const first=object(blocks[0]);if(first.type!=="text"||typeof first.text!=="string")throw new CloudError("CAPABILITY_PROTOCOL");
  const structured=object(result.structuredContent),meta=data(object(structured._meta).vxture),prefix="skill://"+capability+"/"+version+"/";
  const paths=new Set<string>();
  const resources=blocks.slice(1).map(block=>{
    const outer=object(block),resource=object(outer.resource);
    if(outer.type!=="resource"||typeof resource.uri!=="string"||!resource.uri.startsWith(prefix)||typeof resource.text!=="string"||resource.blob!==undefined)throw new CloudError("CAPABILITY_PROTOCOL");
    const path=resource.uri.slice(prefix.length);
    if(!path||path.includes("\\")||path.split("/").some(s=>!s||s==="."||s==="..")||paths.has(path))throw new CloudError("CAPABILITY_PROTOCOL");
    paths.add(path);return {...(resource.mimeType===undefined?{}:{mimeType:resource.mimeType}),path,text:resource.text};
  });
  const digest=createHash("sha256").update(JSON.stringify({content:first.text,resources})).digest("hex");
  if(meta.delivery_digest_format!=="skill-package-v1"||meta.delivery_digest!==digest||meta.version_resolved!==version)throw new CloudError("CAPABILITY_PROTOCOL");
  if(!trust||!trust.contract||!await trust.verify(digest,capability,version,meta))throw new CloudError("CAPABILITY_UNAVAILABLE");
  return {content:first.text,digest};
}
