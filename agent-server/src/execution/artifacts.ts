import type { Scope } from "../scope.js";
import type { createFileService } from "../files/service.js";
import { bytesContent } from "../objects/integrity.js";
import { createHash } from "node:crypto";
import { CloudError } from "../errors.js";
import { canonical,data,type Data } from "./contracts.js";

export interface ArtifactStore {
  save(scope:Scope,id:string,value:Data):Promise<string>;
  load(scope:Scope,id:string,hash:string):Promise<Data>;
}
/** Explicit adapter over the existing immutable, scoped FileService. No ambient OSS. */
export function createExecutionArtifactStore(files:ReturnType<typeof createFileService>):ArtifactStore {
  return Object.freeze({
    async save(scope:Scope,id:string,value:Data){
      const bytes=new TextEncoder().encode(canonical(value)),sha256=createHash("sha256").update(bytes).digest("hex");
      await files.prepare(scope,{id,name:"execution-result.json",mime:"application/json",sha256,size:bytes.length,purpose:"generated",origin:"generated"});
      await files.upload(scope,id,bytesContent(bytes));
      return (await files.confirm(scope,id)).versionId;
    },
    async load(scope:Scope,id:string,hash:string){
      const file=await files.read(scope,id);
      if(file.size>4194304||file.sha256!==hash||file.mime!=="application/json")throw new CloudError("FILE_INTEGRITY_FAILED");
      const chunks:Uint8Array[]=[];let size=0;
      for await(const c of file.content){size+=c.length;if(size>4194304){throw new CloudError("FILE_INTEGRITY_FAILED");}chunks.push(c);}
      const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
      try{return data(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),4194304);}
      catch{throw new CloudError("FILE_INTEGRITY_FAILED");}
    },
  });
}
