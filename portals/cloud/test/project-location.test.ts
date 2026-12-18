import assert from 'node:assert/strict';
import test from 'node:test';
import {legacyProjectContainer,legacyProjectDestination} from '../ui/project-location';

const projectId='10000000-0000-4000-a000-000000000001';
const versionId='20000000-0000-4000-a000-000000000001';
const legacy='/projects/prj_abcd/versions/prj_abcd/chapters';
const row={category:'project',container_key:'projects/prj_abcd',disposition:'canonical',project_id:projectId,compilation_version_id:versionId};

test('a migrated chapter link uses the recorded project and version mapping',()=>{
 assert.equal(legacyProjectContainer(legacy),'projects/prj_abcd');
 assert.equal(legacyProjectDestination(legacy,[row]),`/projects/${projectId}/versions/${versionId}/writing`);
 assert.equal(legacyProjectDestination('/projects/prj_abcd',[row]),`/projects/${projectId}`);
 assert.equal(legacyProjectDestination('/projects/prj_abcd/versions/new',[row]),`/projects/${projectId}/versions/new`);
 const second='/projects/prj_other/versions/prj_abcd/export';
 assert.equal(legacyProjectDestination(second,[row]),`/projects/${projectId}/versions/${versionId}/export`);
});

test('missing, ambiguous, or historical mappings open the original history container',()=>{
 const expected='/projects/history?container=projects%2Fprj_abcd';
 for(const records of [[],[row,row],[{...row,disposition:'quarantined'}],[{...row,project_id:null}],[{...row,container_key:'projects/prj_other'}]]){
  assert.equal(legacyProjectDestination(legacy,records),expected);
 }
 assert.equal(legacyProjectDestination('/projects/prj_abcd/versions/prj_abcd/unknown',[row]),expected);
});

test('current project, creation, history, and file routes bypass legacy resolution',()=>{
 for(const path of [`/projects/${projectId}/versions/${versionId}/writing`,'/projects/new/project','/projects/history','/projects/history/files/file','/projects/drafts/files/file']){
  assert.equal(legacyProjectContainer(path),null);
  assert.equal(legacyProjectDestination(path,[row]),null);
 }
});
