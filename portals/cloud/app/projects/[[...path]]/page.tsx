import {Workspace} from '../../../ui/workspace';
import {Suspense} from 'react';
export default function Page(){return <Suspense fallback={<p>正在读取工作空间…</p>}><Workspace/></Suspense>;}
