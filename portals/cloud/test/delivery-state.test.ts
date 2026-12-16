import assert from 'node:assert/strict';
import test from 'node:test';
import {deliveryFileNote} from '../ui/delivery';

type Result = Parameters<typeof deliveryFileNote>[0];
const file = (format:string,manifest='current')=>({
 id:format,format,file_version_id:format,display_name:format,byte_size:100,sha256:'',delivery_manifest_id:manifest
});
const delivery = (formats:string[],entries:Result['entries']=[]):Result=>({
 entries,current_manifest_id:'current',audit:null,
 execution:{steps:formats.map(key=>({key}))} as Result['execution']
});

test('pending Markdown and DOCX-only results contain no PDF download notice',()=>{
 assert.equal(deliveryFileNote(delivery(['assemble','markdown'])),null);
 assert.equal(deliveryFileNote(delivery(['assemble','docx'],[file('docx')])),null);
 assert.equal(deliveryFileNote(delivery(['assemble','docx','convert'],[file('docx','previous')])),null);
});

test('only an existing current DOCX with planned conversion gets the PDF notice',()=>{
 assert.match(deliveryFileNote(delivery(['assemble','docx','convert'],[file('docx')]))!,/PDF 尚未生成/);
 assert.equal(deliveryFileNote(delivery(['assemble','docx','convert'],[file('docx'),file('pdf')])),null);
 assert.match(deliveryFileNote(delivery(['assemble','markdown'],[file('md')]))!,/Markdown/);
});
