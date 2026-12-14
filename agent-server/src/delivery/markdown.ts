import {validateSnapshot,bytesHash,type RenderSnapshot} from './contracts.js';
import type {Block} from '../writing/content.js';

/** Content is text; only this renderer supplies Markdown structure. */
const escape=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/([\\`*_[\]{}()#+!|~])/g,'\\$1');
const cell=(value:string)=>escape(value).replace(/\r?\n/g,' / ');
const paragraph=(value:string)=>escape(value).replace(/\r\n/g,'\n');

export function assembleMarkdown(input:RenderSnapshot){
 const snapshot=validateSnapshot(input),lines=['# '+cell(snapshot.documentName),'',cell(snapshot.projectName),''];
 if(snapshot.tenderNumber)lines.push('招标编号：'+cell(snapshot.tenderNumber),'');
 if(snapshot.bidder)lines.push('编制单位：'+cell(snapshot.bidder),'');
 lines.push('> '+(snapshot.draft?'内容草稿：尚有内容或资料待核对。':'内容校核稿：正文已采用并完成当前依据下的检查。')+' Markdown 不包含正式分页、签章或版式核验。','');
 if(snapshot.diagnostics.length){lines.push('## 核对说明','');for(const d of snapshot.diagnostics)lines.push('- '+(d.blocking?'待处理：':'提示：')+paragraph(d.message));lines.push('');}
 const containers=new Set<string>(),references:{kind:string;text:string}[]=[],keys=new Map<string,number>();
 function render(block:Block,level:number){
  if(block.kind==='heading')lines.push('#'.repeat(Math.min(6,level+(block.level??1)))+' '+cell(block.text!),'');
  else if(block.kind==='paragraph')lines.push(paragraph(block.text!),'');
  else {
   if(block.text)lines.push(paragraph(block.text),'');
   if(block.kind==='list'){for(const value of block.items!)lines.push('- '+paragraph(value).replace(/\n/g,'\n  '));lines.push('');}
   else{lines.push('| '+block.columns!.map(cell).join(' | ')+' |','| '+block.columns!.map(()=>'---').join(' | ')+' |');for(const row of block.rows!)lines.push('| '+row.map(cell).join(' | ')+' |');lines.push('');}
  }
 }
 for(const section of snapshot.outline??snapshot.chapters){
  const chapter=snapshot.chapters.find(c=>c.key===section.key);
  for(const container of section.containers??[])if(!containers.has(container.key)){lines.push('#'.repeat(Math.min(5,container.level+1))+' '+cell(container.title),'');containers.add(container.key);}
  const level=Math.min(5,section.level+1);lines.push('#'.repeat(level)+' '+cell(section.title),'');
  if(!chapter){
   lines.push('> 本节尚无已采用正文，保留目录位置；以下原文要求尚未完成响应。','');
   for(const r of section.requirements)lines.push('- 原文要求：'+paragraph(r.text));
   if('waiting' in section)for(const reason of section.waiting)lines.push('- 待补：'+paragraph(reason));
   lines.push('');continue;
  }
  for(const [index,block] of chapter.content.blocks.entries()){
   if(!(index===0&&block.kind==='heading'&&block.text===chapter.title))render(block,level);
   const cited=block.evidence.map(id=>chapter.evidence.find(e=>e.id===id)!);
   if(cited.length){const numbers=cited.map(e=>{const key=JSON.stringify([e.kind,e.text,e.hash]);let number=keys.get(key);if(number===undefined){references.push({kind:e.kind,text:e.text});number=references.length;keys.set(key,number);}return number;});lines.push('依据：'+[...new Set(numbers)].map(n=>'〔'+n+'〕').join(' '),'');}
  }
 }
 if(references.length){lines.push('## 引用依据','');for(const [index,e] of references.entries())lines.push(String(index+1)+'. '+({source:'招标原文',enterprise:'已提供企业资料',commitment:'已确认承诺'}[e.kind]??'依据')+'：'+paragraph(e.text).replace(/\n/g,'\n   '),'');}
 const bytes=Buffer.from(lines.join('\n').trimEnd()+'\n','utf8');
 return {bytes,report:{schemaVersion:1,method:'jadera-markdown-1',format:'md',draft:snapshot.draft,contentVerified:!snapshot.draft,physicalVerified:false,chapters:snapshot.chapters.length,sections:snapshot.outline?.length??snapshot.chapters.length,missingChapters:snapshot.outline?.filter(n=>!snapshot.chapters.some(c=>c.key===n.key)).length??0,blocks:snapshot.chapters.reduce((n,c)=>n+c.content.blocks.length,0),references:references.length,diagnostics:snapshot.diagnostics,contentHash:bytesHash(bytes)}};
}
