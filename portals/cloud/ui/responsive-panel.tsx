'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {Drawer} from '@vxture/design-system';

export function useNarrowWorkspace(){
 const [narrow,setNarrow]=useState(false);
 useEffect(()=>{const query=window.matchMedia('(max-width:860px)'),update=()=>setNarrow(query.matches);update();query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
 return narrow;
}
export function ResponsivePanel({narrow,open,onClose,side,title,children}:{narrow:boolean;open:boolean;onClose:()=>void;side:'left'|'right';title:string;children:ReactNode}){
 if(narrow)return <Drawer open={open} onClose={onClose} side={side} width="sm" fallbackTitle={title} className="cloud-panel-drawer">{children}</Drawer>;
 return open?<>{children}</>:null;
}
