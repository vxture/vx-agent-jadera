import type {Data} from '../execution/contracts.js';

export interface NavigationTiming {run_id:string;kind:string;status:string;started_at:Date|null;completed_at:Date|null}
const stages=['analysis','requirements','planning','writing','layout','export'] as const;
const blocked=new Set(['needs_input','waiting_capability','authorization_required','unknown_outcome','cancelled']);
type NavigationRuns={tender?:string|undefined;writing?:string|undefined;delivery?:string|undefined;parentState?:string|undefined};
function belongsTo(stage:string,t:NavigationTiming,runs:NavigationRuns){
 switch(stage){
  case 'analysis':return t.run_id===runs.tender&&['tender_read','tender_extract'].includes(t.kind);
  case 'requirements':return t.run_id===runs.tender&&t.kind==='tender_confirm';
  case 'planning':return t.run_id===runs.tender&&t.kind==='tender_plan';
  case 'writing':return t.run_id===runs.writing;
  case 'export':return t.run_id===runs.delivery;
  default:return false;
 }
}
function phaseStatus(steps:NavigationTiming[],fact:Data|undefined,complete:boolean,parentState?:string){
 const states=steps.map(s=>s.status);
 if(fact?.state==='stale'||states.includes('stale'))return 'stale';
 if(complete)return 'complete';
 if(steps.some(s=>s.started_at)&&parentState==='paused')return 'paused';
 if(states.includes('failed'))return 'failed';
 if(states.some(s=>blocked.has(s)))return 'blocked';
 if(states.includes('paused'))return 'paused';
 if(states.some(s=>['running','verifying','reconciling','waiting_retry'].includes(s)))return 'active';
 if(!steps.length&&fact?.state==='available')return 'available';
 return 'pending';
}
/** Navigation is a read-only display of existing work, never a workflow controller. */
export function navigationFacts(facts:Record<string,Data>,timings:NavigationTiming[],runs:NavigationRuns){
 return Object.fromEntries(stages.map(stage=>{
  if(stage==='layout')return [stage,{...facts[stage],status:'not_required',detail:'当前交付Markdown内容稿，无需分页排版',startedAt:null,completedAt:null}];
  const steps=timings.filter(t=>belongsTo(stage,t,runs)),complete=steps.length>0&&steps.every(s=>s.status==='succeeded');
  const status=phaseStatus(steps,facts[stage],complete,runs.parentState);
  const starts=steps.flatMap(s=>s.started_at?[s.started_at.getTime()]:[]),ends=steps.flatMap(s=>s.completed_at?[s.completed_at.getTime()]:[]);
  return [stage,{...facts[stage],status,startedAt:starts.length?new Date(Math.min(...starts)).toISOString():null,
   completedAt:complete&&ends.length===steps.length?new Date(Math.max(...ends)).toISOString():null}];
 }));
}
