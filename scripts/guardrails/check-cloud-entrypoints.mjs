import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const legacy=/@bidproposal|@vxture\/ruyin|portals\/(?:app|desktop|packages)|better-sqlite|libreoffice/i;
const browserGroups=['workflow','writing','delivery','markdown','content','business'];
const contractGroups=['browser','documents','office','migration','release'];

export function verifyCloudEntrypoints({pkg,workspace,lock,ci,recovery}){
 assert.match(workspace,/^packages: \[\]$/m,'Cloud entry points must not discover retained recovery workspaces');
 assert(!legacy.test(workspace+lock),'Retired dependency in current root workspace or lock');
 for(const key of ['install:cloud','build','test','type-check:all']){
  assert(!legacy.test(pkg.scripts[key])&&!/--recursive|\s-r\s|--filter/.test(pkg.scripts[key]),'Recovery reached by root '+key);
  assert(pkg.scripts[key].includes('--dir agent-server')&&pkg.scripts[key].includes('--dir portals/cloud'),'Both cloud packages required in '+key);
 }
 assert(!legacy.test(ci),'Default CI reaches historical recovery implementation');
 for(const step of ci.split(/(?=^ {6}- )/m))if(step.includes('pnpm install:cloud'))assert(step.includes('NODE_AUTH_TOKEN: ${{ secrets.NODE_AUTH_TOKEN }}'),'Independent cloud install requires the existing package-read credential binding');
 for(const name of ['quality-gate','build','test-coverage','audit'])assert.match(ci,new RegExp('^    name: '+name+'$','m'),'Stable check context missing: '+name);
 const browser=ci.slice(ci.indexOf('  browser-delivery:'),ci.indexOf('  test-coverage:'));
 const contracts=ci.slice(ci.indexOf('  test-coverage:'));
 for(const group of browserGroups)assert(browser.includes('pnpm test:'+group+'\n'),'Missing product browser group: '+group);
 for(const group of contractGroups)assert(contracts.includes('pnpm test:'+group+'\n'),'Missing product contract group: '+group);
 for(const group of ['verify:database','test:migration','test:provisioning','test:identity','test:ddl','test:release'])assert(contracts.includes('pnpm '+group),'Missing actual PG/protocol group: '+group);
 assert.match(recovery,/^ {2}workflow_dispatch:$/m);
 assert(!/^ {2}(push|pull_request|schedule|workflow_call):/m.test(recovery),'Recovery must be explicit and manual');
 assert.match(recovery,/ref: ed6b88f841821c1432e117c31ecb06ee9e7427cd/,'Frozen recovery source moved');
 assert(!/environment:|DEPLOY_SSH|DEPLOY_HOST|docker (?:run|compose)|gh workflow run/.test(recovery),'Recovery cannot deploy services');
 return {defaultProduct:'jadera',cloudPackages:2,recoveryAutomaticallyScheduled:false};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=verifyCloudEntrypoints({pkg:JSON.parse(read('package.json')),workspace:read('pnpm-workspace.yaml'),lock:read('pnpm-lock.yaml'),ci:read('.github/workflows/ci.yml'),recovery:read('.github/workflows/frozen-recovery.yml')});
 console.log(JSON.stringify(result));
}
