'use client';
import {Icon} from '@vxture/design-system';

export const workflowStages=[['analysis','招标解读'],['requirements','需求确认'],['planning','编制规划'],['writing','正文编写'],['layout','成果排版'],['export','成果导出']] as const;
export function WorkflowNav({projectId,versionId,stage,onNavigate}:{projectId:string;versionId:string;stage:string;onNavigate:(url:string)=>void}){
 const current=stage==='review'?'writing':stage;
 return <nav className="workflow-nav" aria-label="编制流程">{workflowStages.map(([path,label],i)=><a key={path} href={`/projects/${projectId}/versions/${versionId}/${path}`} aria-current={current===path?'step':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onNavigate(e.currentTarget.getAttribute('href')!);}}}><span>{String(i+1).padStart(2,'0')}</span><strong>{label}</strong>{current===path&&<Icon name="arrow-right"/>}</a>)}</nav>;
}
