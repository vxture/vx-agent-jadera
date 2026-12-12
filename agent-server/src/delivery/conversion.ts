import {CloudError} from '../errors.js';
import {readPackage,documentText,analyzeTemplate} from './package.js';
import {bytesHash,MAX_OUTPUT} from './contracts.js';
import type {Scope} from '../scope.js';
import type {Snapshot} from './service.js';
export interface ConversionProof {engine:'ONLYOFFICE';version:string;fontSetHash:string;pages:number;physicalVerified:boolean;diagnostics:{code:string;message:string;blocking:boolean}[];checks:{sourceHash:string;docxHash:string;pdfHash:string;textVerified:boolean;fieldsVerified:boolean;fontsVerified:boolean;licensed:boolean}}
export interface ConversionPort {
 readonly contractVersion:string;
 /** Trusted composition only. Product wire inputs cannot supply an adapter or
  * engine result. No guessed platform URL or native engine key is used here. */
 convert(input:{scope:Scope;requestId:string;docx:Uint8Array;sourceHash:string;snapshot:Snapshot},signal:AbortSignal,progress?:(event:{textChars:number;hasData:true})=>Promise<void>):Promise<{docx:Uint8Array;pdf:Uint8Array;proof:ConversionProof}>;
}

export function validateConversion(snapshot:Snapshot,response:Awaited<ReturnType<ConversionPort['convert']>>,sourceHash:string){
 const p=response?.proof;if(!p||p.engine!=='ONLYOFFICE'||typeof p.version!=='string'||!p.version||p.version.length>100||!Number.isSafeInteger(p.pages)||p.pages<1||p.pages>10000||typeof p.physicalVerified!=='boolean'||!response.pdf||!response.docx||response.pdf.length>MAX_OUTPUT||response.docx.length>MAX_OUTPUT||!Buffer.from(response.pdf.subarray(0,5)).equals(Buffer.from('%PDF-'))||!Buffer.from(response.pdf.subarray(-2048)).includes(Buffer.from('%%EOF')))throw new CloudError('CAPABILITY_PROTOCOL');
 const parts=readPackage(response.docx);analyzeTemplate(response.docx);const normalize=(v:string)=>v.normalize('NFC').replace(/\s+/g,''),text=normalize(documentText(parts));if(snapshot.chapters.some(c=>!text.includes(normalize(c.title))||c.content.blocks.flatMap(b=>[b.text??'',...b.items??[],...b.columns??[],...(b.rows??[]).flat()]).some(t=>!text.includes(normalize(t)))))throw new CloudError('CAPABILITY_PROTOCOL');
 const c=p.checks;if(!c||c.sourceHash!==sourceHash||c.docxHash!==bytesHash(response.docx)||c.pdfHash!==bytesHash(response.pdf)||[c.textVerified,c.fieldsVerified,c.fontsVerified,c.licensed].some(v=>typeof v!=='boolean')||p.physicalVerified&&(!c.textVerified||!c.fieldsVerified||!c.fontsVerified||!c.licensed)||!/^[a-f0-9]{64}$/.test(p.fontSetHash)||!Array.isArray(p.diagnostics)||p.diagnostics.length>1000||p.diagnostics.some(d=>typeof d.code!=='string'||typeof d.message!=='string'||d.message.length>4000||typeof d.blocking!=='boolean'))throw new CloudError('CAPABILITY_PROTOCOL');
}
