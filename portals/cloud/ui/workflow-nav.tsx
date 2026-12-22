'use client';
import {createContext,useContext,useMemo,type AnchorHTMLAttributes,type ReactNode} from 'react';
import {Button,Icon,Progress,ShellSidebarNav,Tooltip,TooltipContent,TooltipProvider,TooltipTrigger} from '@vxture/design-system';

export type StageFact={state:string;detail:string;status?:string;startedAt?:string|null;completedAt?:string|null};
const labels:Record<string,string>={pending:'未开始',active:'进行中',complete:'已完成',blocked:'待处理',paused:'已暂停',failed:'已失败',stale:'依据已变化',not_required:'无需排版',available:'已有结果',loading:'正在读取'};
const icons=['file-text','list-checks','tree-structure','edit','clipboard','download'] as const;
const Context=createContext<{stage:string;facts:Record<string,StageFact>;collapsed:boolean;versionSelector?:ReactNode;onNavigate:(url:string)=>void}>({stage:'',facts:{},collapsed:false,onNavigate:()=>{}});
export function stageDuration(start?:string|null,end?:string|null){
 if(!start||!end||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<Date.parse(start))return '未记录';
 const seconds=Math.round((Date.parse(end)-Date.parse(start))/1000);
 if(seconds<60)return seconds+' 秒';
 if(seconds<3600)return Math.floor(seconds/60)+' 分 '+seconds%60+' 秒';
 return Math.floor(seconds/3600)+' 小时 '+Math.floor(seconds%3600/60)+' 分';
}
const clock=(value?:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'未记录';
const fullTime=(value?:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('zh-CN',{hour12:false}):'未记录';
function WorkflowLink({href,children,...props}:AnchorHTMLAttributes<HTMLAnchorElement>){
 const {facts,collapsed,onNavigate,versionSelector}=useContext(Context),index=workflowStages.findIndex(([id])=>href?.endsWith('/'+id)),entry=workflowStages[index];
 const click:AnchorHTMLAttributes<HTMLAnchorElement>['onClick']=event=>{props.onClick?.(event);if(!event.defaultPrevented&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0&&href){event.preventDefault();onNavigate(href);}};
 if(href?.endsWith('?focus=version')&&!collapsed&&versionSelector)return <div className="jadera-version-context">{versionSelector}</div>;
 if(!entry)return <a {...props} href={href} onClick={click}>{children}</a>;
 const fact=facts[entry[0]],status=fact?.status??'loading',label=labels[status]??'待核对';
 return <div className={'jadera-flow-item '+status+(collapsed?' collapsed':'')} data-workflow-stage={entry[0]} data-state={status}>
  <TooltipProvider><Tooltip><TooltipTrigger asChild><a {...props} href={href} onClick={click} aria-label={entry[1]+' · '+label}>
   <span className="jadera-flow-entry"><span className="jadera-flow-symbol"><Icon name={status==='complete'?'check':icons[index]!} size="sm"/></span>{!collapsed&&<><strong>{entry[1]}</strong><span className="jadera-flow-status">{label}</span></>}</span>
   {!collapsed&&status!=='not_required'&&<span className="jadera-step-time" aria-label={entry[1]+'的环节时间'}><span className="jadera-step-range"><span><Icon name="play" size="xs"/><time dateTime={fact?.startedAt??undefined}>{clock(fact?.startedAt)}</time></span><span><Icon name="stop" size="xs"/><time dateTime={fact?.completedAt??undefined}>{clock(fact?.completedAt)}</time></span></span><span className="jadera-step-duration"><Icon name="timer" size="xs"/>{stageDuration(fact?.startedAt,fact?.completedAt)}</span></span>}
  </a></TooltipTrigger><TooltipContent side="right" className="jadera-step-time-tooltip"><strong>{entry[1]} · {label}</strong><div>开始：{fullTime(fact?.startedAt)}</div><div>完成：{fullTime(fact?.completedAt)}</div><div>耗时：{stageDuration(fact?.startedAt,fact?.completedAt)}</div><div>{fact?.detail??'正在读取工作状态'}</div></TooltipContent></Tooltip></TooltipProvider>
 </div>;
}

export function WorkflowLoading({title,error,onReload,className=''}:{title:string;error:string;onReload:()=>void;className?:string}){
 return <section className={'tender-workspace '+className} aria-busy="true"><header className="tender-context"><strong>{title}</strong><span className="cloud-tag">正在读取</span></header><div className="tender-scroll"><p className="cloud-message" role={error?'alert':'status'}>{error||'正在读取当前版本的已保存内容与工作状态…'}</p>{error&&<Button variant="outline" onClick={onReload}>重新读取</Button>}</div></section>;
}

export const workflowStages=[['analysis','招标解读'],['requirements','需求确认'],['planning','编制规划'],['writing','正文编写'],['layout','成果排版'],['export','成果导出']] as const;
const emptyFacts:Record<string,StageFact>={};
export function WorkflowNav({projectId,versionId,stage,facts=emptyFacts,collapsed=false,onToggle,versionSelector,onNavigate,stale=false}:Readonly<{projectId:string;versionId:string;stage:string;facts?:Record<string,StageFact>;collapsed?:boolean;onToggle:()=>void;versionSelector?:ReactNode;onNavigate:(url:string)=>void;stale?:boolean}>){
 const current=stage==='review'?'writing':stage,base=`/projects/${projectId}/versions/${versionId}`,completed=workflowStages.filter(([key])=>facts[key]?.status==='complete').length;
 const recorded=workflowStages.map(([key])=>facts[key]).filter(f=>f?.status==='complete'&&f.startedAt&&f.completedAt),duration=recorded.reduce((total,f)=>total+Math.max(0,Date.parse(f!.completedAt!)-Date.parse(f!.startedAt!)),0);
 const context=useMemo(()=>({stage:current,facts,collapsed,onNavigate,versionSelector}),[current,facts,collapsed,onNavigate,versionSelector]);
 let note='各环节状态以实际工作记录为准';
 if(facts.layout?.status==='not_required')note='Markdown无需排版，其余环节照常记录';
 if(stale)note='连接待恢复 · 保留上次状态';
 return <Context.Provider value={context}><div className="jadera-workflow-navigation" data-collapsed={collapsed}>
  {!collapsed&&<a className="jadera-flow-back" href="/projects" onClick={event=>{if(!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onNavigate('/projects');}}}><Icon name="arrow-left" size="xs"/>标书项目</a>}
  <div className="workflow-nav"><ShellSidebarNav sections={[{title:'编制版本',items:[{href:base+'/edit?focus=version',label:'编制版本',icon:'stack'},{href:base+'/edit',label:'版本设置',icon:'settings'},{href:'/projects/'+projectId,label:'项目与资料',icon:'folder'}]},{title:'编制流程',items:workflowStages.map(([key,label],i)=>({href:base+'/'+key,label,icon:icons[i]!}))}]} collapsed={collapsed} onToggleCollapsed={onToggle} isActive={href=>href.endsWith('/'+current)} linkComponent={WorkflowLink} storageKeyPrefix="jadera-cloud-workflow" labels={{collapseNav:'收起流程导航',expandNav:'展开流程导航',collapseAllGroups:'收起全部分组',expandAllGroups:'展开全部分组'}} footer={collapsed?<span className="jadera-collapsed-progress">{completed}/6</span>:<div className="jadera-flow-footer"><div><span>编制进展 <strong>{completed} / 6</strong></span><span title="有完整时间记录的已完成环节累计耗时"><Icon name="timer" size="xs"/>{recorded.length?stageDuration(new Date(0).toISOString(),new Date(duration).toISOString()):'未记录'}</span></div><Progress value={completed/6*100}/><p>{note}</p></div>}/></div>
 </div></Context.Provider>;
}
