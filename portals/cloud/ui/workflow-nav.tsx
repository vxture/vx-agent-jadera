'use client';
import {Button,Icon} from '@vxture/design-system';
import {minimalStages,minimalStage} from './minimal-workflow';

export function WorkflowLoading({title,error,onReload,className=''}:{title:string;error:string;onReload:()=>void;className?:string}){
 return <section className={'tender-workspace '+className} aria-busy="true"><header className="tender-context"><strong>{title}</strong><span className="cloud-tag">正在读取</span></header><div className="tender-scroll"><p className="cloud-message" role={error?'alert':'status'}>{error||'正在读取当前版本的已保存内容与工作状态…'}</p>{error&&<Button variant="outline" onClick={onReload}>重新读取</Button>}</div></section>;
}

export const workflowStages=[['analysis','招标解读'],['requirements','需求确认'],['planning','编制规划'],['writing','正文编写'],['layout','成果排版'],['export','成果导出']] as const;
export function WorkflowNav({minimal=false,projectId,versionId,stage,facts,onNavigate}:{minimal?:boolean;projectId:string;versionId:string;stage:string;facts?:Record<string,{state:string;detail:string}>;onNavigate:(url:string)=>void}){
 const current=minimal?minimalStage(stage):stage==='review'?'writing':stage;
 return <nav className="workflow-nav" data-minimal={minimal||undefined} aria-label="编制流程">{(minimal?minimalStages:workflowStages).map(([path,label],i)=><a key={path} data-state={facts?.[path]?.state} title={facts?.[path]?.detail} href={`/projects/${projectId}/versions/${versionId}/${path}`} aria-current={current===path?'step':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onNavigate(e.currentTarget.getAttribute('href')!);}}}><span>{String(i+1).padStart(2,'0')}</span><strong>{label}</strong>{facts?.[path]?.state==='available'&&<span className="workflow-result-dot" aria-label="已有结果"/>}{current===path&&<Icon name="arrow-right"/>}</a>)}</nav>;
}
