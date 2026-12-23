'use client';
import type {MouseEvent,RefObject} from 'react';
import {Button,Icon,ShellHeader,ShellIconButton,DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from '@vxture/design-system';

export function WebHeader({name,workflow,narrow,history,navigationOpen,navTrigger,assistantTrigger,assistantOpen,onNavigation,onAssistant,onNavigate,onRefresh}:Readonly<{name?:string;workflow:boolean;narrow:boolean;history:boolean;navigationOpen:boolean;navTrigger:RefObject<HTMLButtonElement|null>;assistantTrigger:RefObject<HTMLButtonElement|null>;assistantOpen:boolean;onNavigation:()=>void;onAssistant:()=>void;onNavigate:(url:string)=>void;onRefresh:()=>void}>){
 const follow=(event:MouseEvent<HTMLAnchorElement>,url:string)=>{if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();onNavigate(url);}};
 return <ShellHeader height="md" className="cloud-header jadera-web-header"
  leading={<div className="jadera-web-leading">
   <DropdownMenu><DropdownMenuTrigger asChild><Button className="jadera-web-launcher" variant="ghost" size="icon-md" aria-label="功能板块"><Icon name="app-grid"/></Button></DropdownMenuTrigger><DropdownMenuContent align="start"><DropdownMenuItem asChild><a href="/projects" onClick={e=>follow(e,'/projects')}>标书项目</a></DropdownMenuItem><DropdownMenuItem asChild><a href="/projects/history" onClick={e=>follow(e,'/projects/history')}>历史项目与资料</a></DropdownMenuItem></DropdownMenuContent></DropdownMenu>
   {workflow&&<Button variant="ghost" size="icon-md" ref={navTrigger} aria-label={navigationOpen?'收起导航':'展开导航'} onClick={onNavigation}><Icon name="list"/></Button>}
   <a className="cloud-brand jadera-web-brand" href="/projects" aria-label="Jadera 标书工作台" onClick={e=>follow(e,'/projects')}><svg width="24" height="24" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="m34 8 22 22-21 21-26 5 5-26L34 8Zm-3 18a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM9 56l18-18-4-4L6 51l3 5Z"/></svg><strong>JADERA</strong><span>智能标书</span></a>
   <span className="jadera-web-divider" aria-hidden="true"/>
   <nav aria-label="产品导航"><a href="/projects" aria-current={!history?'page':undefined} onClick={e=>follow(e,'/projects')}>标书项目</a><a href="/projects/history" aria-current={history?'page':undefined} onClick={e=>follow(e,'/projects/history')}>历史项目与资料</a></nav>
  </div>}
  trailing={<div className="jadera-web-tools">
   <ShellIconButton icon="refresh" label="刷新当前页面" onClick={onRefresh}/>
   <Button ref={assistantTrigger} size="sm" variant={assistantOpen?'secondary':'ghost'} aria-label="小瑜" aria-pressed={assistantOpen} onClick={onAssistant}><Icon name="sparkles"/><span className={narrow?'jadera-mobile-assistant-label':''}>小瑜</span></Button>
   {name&&<DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-md" aria-label={'账户：'+name}><span className="cloud-avatar">{name.slice(0,1)}</span></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><div className="jadera-account-name">{name}</div><DropdownMenuItem asChild><a href="https://accounts.vxture.com/" target="_blank" rel="noopener noreferrer">账户中心</a></DropdownMenuItem></DropdownMenuContent></DropdownMenu>}
  </div>}/>
}
