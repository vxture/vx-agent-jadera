import {CloudError} from '../../dist/errors.js';
import {bytesContent} from '../../dist/objects/integrity.js';

/** Both preservation and canonical import share the same confirmed-byte rule.
 * A stale prepare response has no authority over a later durable confirmation. */
export async function migrationFile({files,scope,input,bytes,onPrepared,onUploaded}){
 const state=await files.prepare(scope,input);await onPrepared?.(input.id);
 if(state.status!=='confirmed'){
  try{await files.upload(scope,input.id,bytesContent(bytes));await onUploaded?.(input.id);await files.confirm(scope,input.id);}
  catch(error){if(!(error instanceof CloudError)||error.code!=='FILE_STATE_INVALID')throw error;}
 }
 // A missing, expired or still-unconfirmed upload fails here. Only a verified
 // immutable file with exactly the pinned bytes makes the concurrent path safe.
 const actual=await files.read(scope,input.id);
 if(actual.sha256!==input.sha256||actual.size!==input.size)throw Object.assign(new Error('MIGRATION_TARGET_HASH'),{code:'MIGRATION_TARGET_HASH'});
 return actual;
}
