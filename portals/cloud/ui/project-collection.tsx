'use client';
import {useMemo,useState} from 'react';
import {Button,Icon,InputGroup,InputGroupAddon,InputGroupInput,ViewHeader,ViewModeSwitch,EmptyState} from '@vxture/design-system';

export type ProjectSummary={id:string;name:string;business_number:string;version_count:number;updated_at:string;execution?:{label:string;completed:number;total:number}};
export function ProjectCollection({projects,loading,canWrite,resumeDraft,onNavigate}:Readonly<{projects:ProjectSummary[];loading:boolean;canWrite:boolean;resumeDraft:string;onNavigate:(url:string)=>void}>){
 const [query,setQuery]=useState(''),[mode,setMode]=useState<'cards'|'list'>('cards');
 const rows=useMemo(()=>projects.filter(p=>(p.name+' '+p.business_number).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b)=>b.updated_at.localeCompare(a.updated_at)),[projects,query]);
 const create=()=>onNavigate('/projects/new/project?draft='+crypto.randomUUID());
 return <div className="cloud-frame jadera-project-collection">
  <ViewHeader className="jadera-page-heading" icon="file-text" title="标书项目" description="选择一份标书，接着已有进展继续。" action={<Button size="xl" disabled={!canWrite||loading} onClick={create}><Icon name="plus" size="sm"/>新建标书</Button>}/>
  {resumeDraft&&<div className="cloud-resume"><Icon name="file-text"/><span>有一份尚未提交的创建草稿</span><Button variant="secondary" onClick={()=>onNavigate('/projects/new/project?draft='+resumeDraft)}>继续草稿</Button></div>}
  <div className="jadera-collection-toolbar">
   <div><ViewModeSwitch ariaLabel="项目展示方式" value={mode} onChange={setMode} labels={{cards:'卡片视图',list:'列表视图'}}/><span>{rows.length} 个项目</span></div>
   <InputGroup className="jadera-collection-search"><InputGroupAddon align="start"><Icon name="search" size="sm"/></InputGroupAddon><InputGroupInput aria-label="搜索标书项目" placeholder="搜索项目名称或编号" value={query} onChange={e=>setQuery(e.target.value)}/></InputGroup>
  </div>
  {loading?<p role="status">正在读取项目…</p>:rows.length?<div className={'cloud-project-grid jadera-project-rows '+mode}>{rows.map(p=><a className="cloud-project-card" href={'/projects/'+p.id} key={p.id}>
   <div className="cloud-project-card-top"><span className="cloud-project-icon"><Icon name="file-text"/></span><span className="cloud-tag">{p.version_count} 个版本</span></div><div className="jadera-project-description"><h2>{p.name}</h2><p>{p.business_number}</p><span className="jadera-project-state">{p.execution?p.execution.label+' · '+p.execution.completed+'/'+p.execution.total:'继续编制'}</span></div>
   <div className="cloud-card-bottom"><time dateTime={p.updated_at} title={new Date(p.updated_at).toLocaleString('zh-CN')}>{new Date(p.updated_at).toLocaleDateString('zh-CN')}</time><span>打开项目<Icon name="arrow-right" size="sm"/></span></div>
  </a>)}</div>:<EmptyState title={query?'没有匹配的项目':'建立第一份标书'} description={query?'请调整项目名称或编号后重试。':'上传招标原件，配置项目与首版编制要求。'} action={!query?<Button disabled={!canWrite} onClick={create}>创建标书项目</Button>:undefined}/>}
 </div>;
}
