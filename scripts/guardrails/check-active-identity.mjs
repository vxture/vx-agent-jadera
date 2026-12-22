import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const retired=/bidproposal|vx-agent-bid(?:proposal)?|vxture-bidproposal|\/srv\/md0\/ruyin/i;
const profile=JSON.parse(read('configs/jadera-product.json'));
assert.equal(profile.registeredProductUuid,'0b08ade1-a81b-4a82-b70f-99ca90df077f');assert.equal(profile.productCode,'jadera');assert.equal(profile.clientId,'jadera');assert.equal(profile.stackRoot,'/srv/md0/jadera');assert.equal(profile.image,'ghcr.io/vxture/jadera-app');assert.equal(profile.runtimeRole,'jadera_svc');
assert.equal(profile.releaseControl.layout,'registered-cloud');assert.equal(profile.releaseControl.composeRole,'retained-layout-fixture');
for(const key of ['deploy','rollback'])assert(read(profile.releaseControl[key]).includes('uses: ./'+profile.releaseControl.implementation),'Regular release must use the registered cloud layout');
assert.equal(profile.identityAuthority.platformIdentityApplied,true);assert.equal(profile.identityAuthority.protocolClientMigration,'platform-applied-final-jadera');
assert.equal(profile.office.owner,'platform');assert.equal(profile.office.consumerOnly,true);assert.equal(profile.office.deploymentRoot,null);assert(!Object.hasOwn(profile,'officeRoot'));
assert.equal(profile.office.origin,'https://documents.vxture.com','Active metadata must match the independent shared document browser origin');
assert(!read('docker-compose.yml').includes('onlyoffice/'),'Product stack must not own the shared Office engine');
assert(!read('.github/workflows/onlyoffice-validation.yml').includes('options: [inspect, deploy]'),'Product workflow cannot deploy the shared engine');
// This retained migration inventory names source roots only to report them.
const officeInventory=read('deploy/onlyoffice/validate.sh');
assert(!/JWT_SECRET|openssl|mkdir|docker compose|office\.env/.test(officeInventory),'Inventory must not read engine secrets or mutate deployment');
assert(officeInventory.includes('test "${1:-inspect}" = inspect'),'Only read-only inventory is allowed');
const walk=p=>fs.readdirSync(path.join(root,p),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(p+'/'+e.name):[p+'/'+e.name]);
const files=['agent-server/src','portals/cloud/app','portals/cloud/server','portals/cloud/ui'].flatMap(walk).filter(p=>/\.(?:ts|tsx|css)$/.test(p));
files.push('portals/cloud/instrumentation.ts','portals/cloud/middleware.ts','portals/cloud/Dockerfile',
 '.github/workflows/ci.yml','.github/workflows/application-release.yml','pnpm-workspace.yaml','pnpm-lock.yaml',
 'configs/jadera-product.json','docker-compose.yml','.env.example','deploy/deploy.sh','deploy/database/apply.sh','.github/workflows/build.yml','.github/workflows/deploy.yml','.github/workflows/rollback.yml','.github/workflows/db-init.yml','.github/workflows/onlyoffice-validation.yml','deploy/cloud/compose.yml','deploy/cloud/cutover.mjs','scripts/guardrails/check-product-release.mjs');
for(const p of files)assert(!retired.test(read(p)),'Retired active identity in '+p);
assert(!retired.test(read('deploy/cloud/prepare-candidate.py')),'Candidate initialization must use the current independent product identity');
assert(read('.github/workflows/build.yml').includes('IMAGE_DOCKERFILE: ./'+profile.dockerfile));
assert(!read('docker-compose.yml').includes('JADERA_CLOUD_CLIENT_ID:'),'Compose cannot override reviewed protocol-client configuration');
assert(!read('package.json').includes('@bidproposal'),'Default package entry reaches retained legacy workspace');
assert.equal((read('docker-compose.yml').match(/container_name: jadera-/g)??[]).length,3);
assert(read('portals/cloud/server/runtime.ts').includes("const productCode='jadera'"));
const model=JSON.parse(read('docs/30-design/assets/r4-identity-physical-model-2026-12-10.json'));assert.equal(model.runtimeRole,profile.runtimeRole);assert.equal(model.ownerRole,profile.ownerRole);assert.equal(model.tables.length,77);
assert(read('.github/workflows/ci.yml').includes('node scripts/guardrails/check-active-identity.mjs'));
console.log(JSON.stringify({identity:profile.productCode,activeFiles:files.length,retiredActiveNames:0,productionIdentityMigrated:profile.productionIdentityMigrated}));
