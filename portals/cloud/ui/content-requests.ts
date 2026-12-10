export interface ContentRequest {key:string;kind?:string;title:string;reason:string;requirements:string[];units:string[]}
export function requestDestination(projectId:string,versionId:string,r:ContentRequest){
 const project='/projects/'+projectId,version=project+'/versions/'+versionId,unit=r.units[0]?'&unit='+encodeURIComponent(r.units[0]):'';
 if(r.kind==='identity')return {href:version+'/edit?focus=bidder',label:'补齐投标主体',hint:'确认本版响应主体。'};
 if(r.kind==='decision'||r.key.startsWith('issue-'))return {href:version+'/requirements?focus=decisions',label:'核对原文事项',hint:'查看依据和选项后作出选择。'};
 if(['qualification','performance','price','commitment'].includes(r.kind??''))return {href:version+'/writing?focus=facts'+unit,label:r.kind==='price'||r.kind==='commitment'?'确认本次商务依据':'关联已采用资料',hint:'使用本版材料中的准确原句确认事实或承诺。'};
 return {href:version+'/planning',label:'查看编制条件',hint:'核对影响本节的要求和资料条件。'};
}
export function progressTime(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date):'等待同步';}
