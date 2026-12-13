import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {fileReleaseJournal,createReleaseController} from '../../deploy/cloud/release.mjs';
process.once('message',async({directory,plan})=>{
 if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('jadera-r42-'))throw new Error('Owned local release fixture required');
 const observation=path.join(directory,'observation.json');
 await createReleaseController({journal:fileReleaseJournal(directory),observe:async()=>JSON.parse(await fs.readFile(observation,'utf8')),perform:async()=>{await fs.writeFile(observation,JSON.stringify({observedAt:new Date().toISOString(),oldStopped:true,candidateStopped:true,inFlight:0,unknownCalls:0}));process.send({phase:'effect_committed'});await new Promise(()=>{});}}).advance(plan,plan.planHash);
});
