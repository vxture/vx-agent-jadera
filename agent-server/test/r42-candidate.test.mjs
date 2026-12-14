import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const invoke=extra=>spawnSync(process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash',[path.join(root,'deploy/cloud/image-metadata.sh').replaceAll('\\','/')],{cwd:root,windowsHide:true,encoding:'utf8',env:{...process.env,PASSED_SHA:'a'.repeat(40),REF_TYPE:'branch',REF_NAME:'codex/jadera-cloud-foundation-review',...extra}});
test('Candidate registry tags stay immutable and legal when built from a slash-containing review branch',()=>{
 const branch=invoke();assert.equal(branch.status,0,branch.stderr);assert.deepEqual(Object.fromEntries(branch.stdout.trim().split('\n').map(line=>line.split('='))),{image_tag:'sha-aaaaaaa-dev',ref_tag:'candidate-'+'a'.repeat(40),stage:'dev'});
 const release=invoke({REF_TYPE:'tag',REF_NAME:'v0.4.0'});assert.equal(release.status,0,release.stderr);assert.match(release.stdout,/ref_tag=v0.4.0/);assert.match(release.stdout,/stage=production/);
 for(const extra of [{PASSED_SHA:'main'},{PASSED_SHA:'A'.repeat(40)},{REF_TYPE:'tag',REF_NAME:'codex/bad-tag'},{REF_TYPE:'tag',REF_NAME:'v1.2.3;exit 0'},{REF_TYPE:'unknown'}])assert.notEqual(invoke(extra).status,0);
});
