import { parseCommandEnvelope,type JsonValue } from "../contracts.js";
import { CloudError } from "../errors.js";

export interface ProjectConfiguration {number:string;name:string;shortName:string;tenderNumber:string;customer:string;agency:string;ownerId:string;deadline:string;timeZone:string;description:string}
export interface VersionConfiguration {label:string;ownerId:string;bidder:string;authorizedRepresentative:string;scopeMode:"all"|"lots"|"custom";lot:string;title:string;documentName:string;templateFileId:string;requirements:Record<string,JsonValue>;pageFurniture:Record<string,JsonValue>}
export interface SourceInput {displayName?:string;fileVersionId:string;purpose:"main"|"attachment"|"clarification"|"template"|"asset";issuer:string;sourceRef:string;publishedAt:string}
export interface SetupConfiguration {schemaVersion:1;step:number;project:ProjectConfiguration;version:VersionConfiguration;files:SourceInput[]}
export interface Member {id:string;name:string;active:boolean}
export const emptyProject=():ProjectConfiguration=>({number:"",name:"",shortName:"",tenderNumber:"",customer:"",agency:"",ownerId:"",deadline:"",timeZone:"Asia/Shanghai",description:""});
export const emptyVersion=():VersionConfiguration=>({label:"建设方案",ownerId:"",bidder:"",authorizedRepresentative:"",scopeMode:"all",lot:"",title:"",documentName:"投标文件",templateFileId:"",requirements:{volume:"comprehensive",quality:"high",targetPages:80},pageFurniture:{source:"custom",header:{left:"projectName",center:"none",right:"none"},footer:{left:"none",center:"page",right:"none"},start:1}});
export const emptySetup=():SetupConfiguration=>({schemaVersion:1,step:1,project:emptyProject(),version:emptyVersion(),files:[]});
function plain(value:unknown):Record<string,JsonValue>{
 const copy=parseCommandEnvelope({schemaVersion:1,requestId:"configuration",idempotencyKey:"configuration",expectedRevision:0,payload:value}).payload;
 if(!copy||Array.isArray(copy)||typeof copy!=="object"||new TextEncoder().encode(JSON.stringify(copy)).length>65536)throw new CloudError("CONTRACT_INVALID");
 return copy as Record<string,JsonValue>;
}
function fields(input:unknown,defaults:Record<string,unknown>):Record<string,unknown>{
 const v=plain(input);
 if(Object.keys(v).some(k=>!Object.hasOwn(defaults,k)))throw new CloudError("CONTRACT_INVALID");
 return {...defaults,...v};
}
export function configuration(input:unknown,final=false):SetupConfiguration{
 const v=fields(input,emptySetup() as unknown as Record<string,unknown>),p=fields(v.project,emptyProject() as unknown as Record<string,unknown>),ver=fields(v.version,emptyVersion() as unknown as Record<string,unknown>);
 for(const [k,x] of Object.entries(p))if(typeof x!=="string"||x.length>(k==="description"?4000:200)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x))throw new CloudError("CONTRACT_INVALID");
 for(const [k,x] of Object.entries(ver))if(!["requirements","pageFurniture"].includes(k)&&(typeof x!=="string"||x.length>200||/[\x00-\x1f\x7f]/.test(x)))throw new CloudError("CONTRACT_INVALID");
 if(v.schemaVersion!==1||!Number.isInteger(v.step)||Number(v.step)<1||Number(v.step)>5||!["all","lots","custom"].includes(String(ver.scopeMode))||!Array.isArray(v.files)||v.files.length>15)throw new CloudError("CONTRACT_INVALID");
 const requirements=plain(ver.requirements);ver.requirements=requirements;ver.pageFurniture=plain(ver.pageFurniture);
 const pages=requirements.targetPages;if(pages!==undefined&&(!Number.isInteger(pages)||Number(pages)<1||Number(pages)>10000))throw new CloudError("CONTRACT_INVALID");
 const files=v.files.map(raw=>{
  const f=fields(raw,{fileVersionId:"",purpose:"attachment",issuer:"",sourceRef:"",publishedAt:"",displayName:""});
  if(typeof f.fileVersionId!=="string"||!uuidPattern.test(f.fileVersionId)||!["main","attachment","clarification","template","asset"].includes(String(f.purpose)))throw new CloudError("CONTRACT_INVALID");
  for(const k of ["issuer","sourceRef","publishedAt","displayName"])if(typeof f[k]!=="string"||String(f[k]).length>500)throw new CloudError("CONTRACT_INVALID");
  if(f.publishedAt!==""&&(!/^\d{4}-\d{2}-\d{2}$/.test(String(f.publishedAt))||!Number.isFinite(Date.parse(String(f.publishedAt)))||new Date(String(f.publishedAt)).toISOString().slice(0,10)!==f.publishedAt))throw new CloudError("CONTRACT_INVALID");
  return f as unknown as SourceInput;
 });
 if(new Set(files.map(f=>f.fileVersionId)).size!==files.length||files.filter(f=>f.purpose==="main").length>1||files.filter(f=>f.purpose==="template").length>1)throw new CloudError("CONTRACT_INVALID");
 if(p.deadline!==""){
  if(!/(Z|[+-]\d\d:\d\d)$/.test(String(p.deadline))||!Number.isFinite(Date.parse(String(p.deadline))))throw new CloudError("CONTRACT_INVALID");
  try{new Intl.DateTimeFormat("en",{timeZone:String(p.timeZone)});}catch{throw new CloudError("CONTRACT_INVALID");}
 }
 if(final&&ver.pageFurniture&&plain(ver.pageFurniture).source==="template"&&!ver.templateFileId)throw new CloudError("CONFIGURATION_INCOMPLETE");
 if(final&&(!String(p.name).trim()||!String(p.ownerId).trim()||!String(ver.label).trim()||!String(ver.ownerId).trim()||!String(ver.documentName).trim()||files.filter(f=>f.purpose==="main").length!==1||(ver.scopeMode!=="all"&&!String(ver.lot).trim())))throw new CloudError("CONFIGURATION_INCOMPLETE");
 return {schemaVersion:1,step:Number(v.step),project:p as unknown as ProjectConfiguration,version:ver as unknown as VersionConfiguration,files};
}
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function id(value:unknown):string{if(typeof value!=="string"||!uuidPattern.test(value))throw new CloudError("CONTRACT_INVALID");return value.toLowerCase();}
export function revision(value:unknown):string{if(typeof value!=="string"||!/^(0|[1-9][0-9]{0,18})$/.test(value)||BigInt(value)>9223372036854775807n)throw new CloudError("CONTRACT_INVALID");return value;}
