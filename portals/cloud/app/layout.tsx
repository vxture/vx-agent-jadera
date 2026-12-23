import type {Metadata} from 'next';
import './styles.css';
import './workflow-restoration.css';
import './web-restoration.css';
export const metadata:Metadata={title:'Jadera · 标书工作台',description:'智能协作，从招标依据到投标成果'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="zh-CN" className="dark"><body>{children}</body></html>;}
