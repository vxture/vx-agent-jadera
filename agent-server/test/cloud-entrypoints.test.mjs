import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyCloudEntrypoints} from '../../scripts/guardrails/check-cloud-entrypoints.mjs';
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const fixture=()=>({pkg:JSON.parse(read('package.json')),workspace:read('pnpm-workspace.yaml'),lock:read('pnpm-lock.yaml'),ci:read('.github/workflows/ci.yml'),recovery:read('.github/workflows/frozen-recovery.yml')});

test('Default product CI and root commands preserve the complete independent cloud coverage',()=>{
 assert.deepEqual(verifyCloudEntrypoints(fixture()),{defaultProduct:'jadera',cloudPackages:2,recoveryAutomaticallyScheduled:false});
});

test('Recovery dependencies, floating source, missing coverage or deploy access cannot return to default CI',()=>{
 const cases=[v=>v.pkg.scripts.test='pnpm --recursive test',v=>v.workspace='packages:\n  - "portals/*"\n',
  v=>v.lock+='\n  "@vxture/ruyin-core": {}\n',v=>v.ci+='\nrun: pnpm --filter @bidproposal/app build\n',
  v=>v.ci=v.ci.replace('pnpm test:content\n',''),v=>v.ci=v.ci.replace('pnpm test:office\n',''),
  v=>v.ci=v.ci.replace('pnpm test:ddl','pnpm test:unknown'),v=>v.ci=v.ci.replace('    name: audit','    name: dependency-audit'),
  v=>v.ci=v.ci.replaceAll('NODE_AUTH_TOKEN:','UNRELATED_TOKEN:'),
  v=>v.recovery=v.recovery.replace('ed6b88f841821c1432e117c31ecb06ee9e7427cd','main'),
  v=>v.recovery+='\n  pull_request:\n',v=>v.recovery+='\n    environment: production\n'];
 for(const mutate of cases){const v=fixture();mutate(v);assert.throws(()=>verifyCloudEntrypoints(v));}
});
