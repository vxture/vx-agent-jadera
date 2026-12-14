import type {PersistencePort} from '../ports.js';
import type {Scope} from '../scope.js';
import {CloudError} from '../errors.js';
import {id} from '../proposals/contracts.js';
import {queryStatement} from '../persistence/session.js';
import type {createFileService} from '../files/service.js';

/** Read-only history: transport never exposes the operator's import capability. */
export function createMigrationHistory(persistence:PersistencePort,files:ReturnType<typeof createFileService>){
 return Object.freeze({
  async list(scope:Scope,input:{projectId?:string;container?:string;category?:string;search?:string;limit?:number;offset?:number}={}){
   const limit=input.limit??30,offset=input.offset??0;
   if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000||input.container&&input.container.length>500||input.search&&input.search.length>100||input.category&&!['project','library','document','file','task','audit','journal','other'].includes(input.category))throw new CloudError('CONTRACT_INVALID');
   return persistence.transaction(scope,'project.read',async t=>(await queryStatement(t,'mgItems',[input.container||null,input.category||null,input.search||null,limit,offset,input.projectId?id(input.projectId):null])).rows);
  },
  async read(scope:Scope,itemId:string){return persistence.transaction(scope,'project.read',async t=>{const row=(await queryStatement(t,'mgRead',[id(itemId)])).rows[0];if(!row)throw new CloudError('PROJECT_NOT_FOUND');return row;});},
  async file(scope:Scope,itemId:string,fileId:string){
   const row=await persistence.transaction(scope,'project.read',async t=>(await queryStatement(t,'mgFile',[id(itemId),id(fileId)])).rows[0]);
   if(!row)throw new CloudError('FILE_NOT_FOUND');return files.read(scope,id(fileId));
  },
 });
}
