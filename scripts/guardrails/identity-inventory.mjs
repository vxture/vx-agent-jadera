import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {fileURLToPath,pathToFileURL} from 'node:url';
import {gitCommand} from './git-command.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const retired=/bidproposal|@bid(?:\/|\+)|vx-agent-bid(?:proposal)?|vxture-bidproposal|BID_RUNTIME|bid-runtime/gi;
/** Record every retained name and its actual execution boundary. Immutable
 * recovery bytes and negative tests cannot be rewritten to fabricate zero. */
export function inventoryIdentity(){
 const paths=gitCommand(['ls-files','-z'],root).toString().split('\0').filter(Boolean),rows=[];
 for(const p of paths){if(!/\.(?:[cm]?js|tsx?|json|md|html|ya?ml|sql|py|sh|toml)$/.test(p))continue;const bytes=fs.readFileSync(path.join(root,p)),text=bytes.toString('utf8'),matches=text.match(retired);if(!matches)continue;
  let boundary='requires-review';
  if(p.startsWith('docs/'))boundary='historical-record';
  else if(p.startsWith('deploy/database/ddl/'))boundary='immutable-ddl-upgrade';
  else if(p.startsWith('agent-server/scripts/generate-'))boundary='immutable-ddl-generator';
  else if(p.startsWith('agent-server/scripts/migration/')||p==='deploy/cloud/atlas-binding.mjs')boundary='offline-original-source-decoder';
  else if(p.startsWith('agent-server/test')||p.startsWith('portals/cloud/test'))boundary='negative-or-migration-test';
  else if(p.startsWith('portals/app/')||p.startsWith('portals/desktop/')||p.startsWith('portals/packages/'))boundary='independently-backed-recovery-source';
  else if(p.startsWith('scripts/guardrails/')||p.startsWith('deploy/cloud/check-'))boundary='retirement-detector';
  else if(p==='portals/cloud/scripts/check-boundary.mjs')boundary='retirement-detector';
  else if(['deploy/migrate-jadera-directory.py','deploy/onlyoffice/validate.sh'].includes(p))boundary='offline-original-source-decoder';
  else if(['deploy/jadera-directory.test.py','deploy/verify.test.sh'].includes(p))boundary='negative-or-migration-test';
  else if(p==='.osv-scanner.toml')boundary='working-agreement-history';
  else if(p.startsWith('.github/')||p==='pnpm-lock.yaml'||p==='pnpm-workspace.yaml')boundary='preserved-recovery-ci';
  else if(['AGENTS.md','CLAUDE.md','README.md'].includes(p))boundary='working-agreement-history';
  rows.push({path:p,count:matches.length,boundary,sha256:createHash('sha256').update(bytes).digest('hex')});
 }
 return {schema:'jadera-identity-inventory/1',source:'tracked checkout; production not inspected',activeTargetProduct:'jadera',productionFullyRetired:false,files:rows.length,counts:Object.fromEntries([...new Set(rows.map(r=>r.boundary))].map(k=>[k,rows.filter(r=>r.boundary===k).length])),rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(inventoryIdentity(),null,2));
