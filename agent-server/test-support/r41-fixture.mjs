import {fixture} from './r4-migration-fixture.mjs';
import {emptySetup} from '../dist/proposals/contracts.js';
export function canonicalFixture(){
 const v=fixture(),c=v.containers[0],setup=emptySetup();c.rows.files[0].name='合成招标原文.md';c.rows.files[0].media_type='text/markdown';setup.project.name='合成历史标书';setup.project.ownerId='usr_fixture';setup.version.ownerId='usr_fixture';setup.version.requirements.targetPages=4;
 const doc=(id,content)=>({key:'product-document:'+JSON.stringify(['bidproposal',id]),value:JSON.stringify({id,markdown:JSON.stringify(content),revision:1})});
 c.rows.kv.push(doc('runtime_auth_proposal_prj_abcd',{schemaVersion:1,value:setup.project}),doc('runtime_auth_sources_prj_abcd',{mainSourceId:'src_main',entries:[{id:'src_main',fileId:'f1',hash:v.objects[0].sha256,name:'合成招标原文.md',bytes:v.objects[0].size,mediaType:'text/markdown'}]}),doc('runtime_auth_version_configuration',{schemaVersion:1,value:setup.version}),doc('bid_chapter_1','历史人工正文，保留原始来源，尚未通过新执行契约。'),doc('runtime_output_internal',{reasoning:'DO_NOT_EXPOSE_INTERNAL'}),doc('proposal_draft_private',{actorId:'usr_other',text:'DO_NOT_EXPOSE_PRIVATE'}),doc('bid_chapter_context',{prompt:'DO_NOT_EXPOSE_CONTEXT'}));
 c.sourceCounts.kv=c.rows.kv.length;return v;
}
