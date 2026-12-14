import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createProposalService,confirmRequirements} from '../dist/proposals/service.js';
import {scope} from './database-fixtures.mjs';
import {actions} from './r31-fixtures.mjs';
process.on('message',async c=>{
 if(c.kind!=='execute')return;const persistence=createPostgresPersistence({connectionString:c.url});
 try{
  const identity=await scope(c.binding,{allowedActions:actions});
  const service=createProposalService(persistence,{async read(){throw Error('not used');}},async()=>[{id:'usr_fixture',name:'fixture',active:true}]);
  if(c.barrier){process.send({kind:'ready'});await new Promise(resolve=>process.once('message',resolve));}
  const result=c.operation==='confirm'?await confirmRequirements(persistence,identity,...c.args):await service[c.operation](identity,c.command);process.send({kind:'result',value:result??null});
 }catch(e){process.send({kind:'error',code:e.code??'UNEXPECTED'});process.exitCode=1;}
 finally{await persistence.close();process.disconnect();}
});
