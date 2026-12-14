import {Document,Packer,Paragraph,TextRun,HeadingLevel,Table,TableRow,TableCell,WidthType,TableLayoutType,Header,Footer,PageNumber,AlignmentType,TableOfContents,Bookmark,ShadingType,LevelFormat} from 'docx';
import {CloudError} from '../errors.js';
import {validateSnapshot,bytesHash,type RenderSnapshot} from './contracts.js';
import {analyzeTemplate,readPackage,readXml,writePackage,putXml,type TemplatePlan} from './package.js';
import {blockText} from '../writing/content.js';
export async function assembleDocx(input:RenderSnapshot,template?:Uint8Array){
 const s=validateSnapshot(input),plan=template?analyzeTemplate(template):null;if(s.templateHash&&(!template||bytesHash(template)!==s.templateHash))throw new CloudError('FILE_INTEGRITY_FAILED');
 if(s.furniture.source==='template'&&!plan)throw new CloudError('CONFIGURATION_INCOMPLETE');
 const page=plan?.page??{width:11906,height:16838,top:1440,bottom:1440,left:1440,right:1440},font=plan?.font??'Microsoft YaHei',width=page.width-page.left-page.right;
 const run=(text:string)=>new TextRun({text,font:{ascii:'Arial',hAnsi:'Arial',eastAsia:font}});
 const para=(text:string,extra:ConstructorParameters<typeof Paragraph>[0] extends string?never:object={})=>new Paragraph({children:[run(text)],spacing:{after:120,line:360},...extra});
 const body:(Paragraph|Table)[]=[];const headings=[HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3,HeadingLevel.HEADING_4];
 const containers=new Set<string>();for(const chapter of s.chapters){
  for(const container of chapter.containers??[])if(!containers.has(container.key)){body.push(para(container.title,{heading:headings[container.level-1],pageBreakBefore:container.level===1}));containers.add(container.key);}
  const first=chapter.content.blocks[0],titleAnchor='j_'+bytesHash(Buffer.from(chapter.id+':'+(first?.kind==='heading'&&first.text===chapter.title?first.id:'title'))).slice(0,36);body.push(new Paragraph({children:[new Bookmark({id:titleAnchor,children:[run(chapter.title)]})],heading:headings[chapter.level-1]!,pageBreakBefore:chapter.level===1}));
  for(const [i,b] of chapter.content.blocks.entries()){
   if(i===0&&b.kind==='heading'&&b.text===chapter.title)continue;
   const mark='j_'+bytesHash(Buffer.from(chapter.id+':'+b.id)).slice(0,36);const anchor=(text:string,extra:object={})=>new Paragraph({children:[new Bookmark({id:mark,children:[run(text)]})],spacing:{after:120,line:360},...extra});
   if(b.kind==='heading')body.push(anchor(b.text!,{heading:headings[Math.min(3,chapter.level+(b.level??1)-1)]}));
   else if(b.kind==='paragraph')body.push(anchor(b.text!));
   else if(b.kind==='list'){if(b.text)body.push(anchor(b.text));for(const text of b.items!)body.push(para(text,{numbering:{reference:'jadera-bullet',level:0}}));}
   else {if(b.text)body.push(anchor(b.text));else body.push(anchor('',{spacing:{after:0,line:20}}));const columns=b.columns!,colwidths=columns.map((_,n)=>Math.floor(width/columns.length)+(n===0?width%columns.length:0));
    body.push(new Table({width:{size:width,type:WidthType.DXA},columnWidths:colwidths,layout:TableLayoutType.FIXED,rows:[columns,...b.rows!].map((row,index)=>new TableRow({tableHeader:index===0,cantSplit:false,children:row.map((text,n)=>new TableCell({width:{size:colwidths[n]!,type:WidthType.DXA},...(index===0?{shading:{type:ShadingType.CLEAR,fill:'EDF2F7'}}:{}),children:[para(text,{spacing:{after:80,line:300}})]}))}))}));}
  }
 }
 const furniture=(row:'header'|'footer')=>{const cfg=s.furniture[row] as Record<string,string>;return new Paragraph({children:['left','center','right'].flatMap((slot,index)=>{const v=cfg[slot];const children=index?[new TextRun('\t')]:[];return [...children,...(v==='none'?[]:v==='page'?[new TextRun({children:[PageNumber.CURRENT,' / ',PageNumber.TOTAL_PAGES]})]:[run(v==='projectName'?s.projectName:v==='fileName'?s.documentName:s.tenderNumber)])];}),tabStops:[{type:'center',position:Math.floor(width/2)},{type:'right',position:width}]});};
 const defaults={page:{size:{width:page.width,height:page.height},margin:{top:page.top,bottom:page.bottom,left:page.left,right:page.right},pageNumbers:{start:Number(s.furniture.start)}}};
 const doc=new Document({creator:'Jadera',title:s.documentName,description:s.draft?'草稿：未满足正式交付条件':'待用户正式确认',features:{updateFields:true},numbering:{config:[{reference:'jadera-bullet',levels:[{level:0,format:LevelFormat.BULLET,text:'•',alignment:AlignmentType.LEFT,style:{paragraph:{indent:{left:480,hanging:240}}}}]}]},styles:{default:{document:{run:{font,size:22,color:'000000'},paragraph:{spacing:{line:360}}}},paragraphStyles:[{id:'Title',name:'Title',basedOn:'Normal',run:{font,size:40,bold:true,color:'000000'}},...[1,2,3,4].map((n)=>({id:'Heading'+n,name:'Heading '+n,basedOn:'Normal',next:'Normal',run:{font,size:34-n*2,bold:true,color:'000000'},paragraph:{spacing:{before:240,after:160},keepNext:true,outlineLevel:n-1}}))]},sections:[
  {properties:defaults,children:[para(s.projectName,{heading:HeadingLevel.TITLE,alignment:AlignmentType.CENTER,spacing:{before:1800,after:500}}),para(s.documentName,{heading:HeadingLevel.TITLE,alignment:AlignmentType.CENTER}),para(s.draft?'草稿 · 尚未完成正式交付核验':'成果候选 · 待正式确认',{alignment:AlignmentType.CENTER}),para(s.bidder,{alignment:AlignmentType.CENTER})]},
  {properties:defaults,children:[para('目录',{spacing:{after:240},alignment:AlignmentType.LEFT}),new TableOfContents('目录',{hyperlink:true,headingStyleRange:'1-4'})]},
  {properties:defaults,headers:{default:new Header({children:[furniture('header')]})},footers:{default:new Footer({children:[furniture('footer')]})},children:body}
 ]});
 const packed=new Uint8Array(await Packer.toBuffer(doc));const parts=readPackage(packed);
 if(parts['docProps/core.xml'])putXml(parts,'docProps/core.xml',readXml(parts,'docProps/core.xml').replace(/(<dcterms:(?:created|modified)[^>]*>)[^<]*(<\/dcterms:(?:created|modified)>)/g,'$12020-01-01T00:00:00Z$2'));
 if(plan&&s.furniture.source==='template')applyFurniture(parts,plan);
 const out=writePackage(parts);const text=s.chapters.flatMap(c=>c.content.blocks.map(blockText));
 return {bytes:out,report:{schemaVersion:1,method:'jadera-ooxml-1',draft:s.draft,chapters:s.chapters.length,blocks:s.chapters.reduce((n,c)=>n+c.content.blocks.length,0),templateSampleBodyExcluded:!!plan?.hasBody,font,page,physicalVerified:false,diagnostics:[...s.diagnostics,...(plan?.hasBody?[{code:'TEMPLATE_BODY_EXCLUDED',message:'模板示例正文未导入成果',blocking:false}]:[]),{code:'FIELDS_PENDING_ENGINE',message:'目录、页码与实际分页等待ONLYOFFICE核验',blocking:true}],contentHash:bytesHash(Buffer.from(text.join('\n')))}};
}
function applyFurniture(parts:Record<string,Uint8Array>,plan:TemplatePlan){
 // First-version style templates accept text-only furniture. Resources and
 // complex relationship graphs fail explicitly instead of being silently lost.
 for(const [type,names] of [['header',plan.headers],['footer',plan.footers]] as const){
  if(names.length!==1)throw new CloudError('DOCUMENT_FORMAT_INVALID');const original=readXml(plan.parts,names[0]!);if(/<(?:w:drawing|w:pict|w:object)|r:(?:embed|link|id)=/.test(original))throw new CloudError('DOCUMENT_FORMAT_INVALID');
  const target=Object.keys(parts).find(p=>new RegExp('word/'+type+'\\d*\\.xml$').test(p));if(!target)throw new CloudError('DOCUMENT_FORMAT_INVALID');putXml(parts,target,original);
 }
}
