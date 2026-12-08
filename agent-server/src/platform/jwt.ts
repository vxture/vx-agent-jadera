import { createPublicKey,verify,type JsonWebKey } from "node:crypto";
import { CloudError } from "../errors.js";
import { object,readJson,type HttpPort } from "./http.js";

/** Small RS256-only verifier. Keys are obtained from the configured issuer, never token jku/x5u. */
export function createJwtVerifier(http:HttpPort,issuer:string,jwksPath:string,now:()=>number=Date.now){
  let keys:Record<string,unknown>[]=[];let loaded=0;
  const reload=async()=>{
    const response=await http.send(jwksPath);
    if(response.status>=500)throw new CloudError("DEPENDENCY_UNAVAILABLE","identity");
    if(response.status!==200)throw new CloudError("AUTH_EXPIRED");
    const body=await readJson(response);
    if(!Array.isArray(body.keys)||body.keys.length>32)throw new CloudError("SCOPE_INVALID");
    keys=body.keys.map(object);loaded=now();
  };
  return async(token:string,audience:string):Promise<Record<string,unknown>>=>{
    try{
      if(typeof token!=="string"||token.length>65536)throw Error();
      const parts=token.split(".");if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
      const header=object(JSON.parse(Buffer.from(parts[0]!,"base64url").toString("utf8")));
      if(header.alg!=="RS256"||typeof header.kid!=="string"||header.crit!==undefined||header.b64!==undefined||header.jku!==undefined||header.x5u!==undefined)throw Error();
      if(now()-loaded>60000||!keys.length)await reload();
      let key=keys.filter(k=>k.kid===header.kid);
      if(!key.length){await reload();key=keys.filter(k=>k.kid===header.kid);}
      if(key.length!==1||key[0]!.kty!=="RSA"||key[0]!.d!==undefined||(key[0]!.use!==undefined&&key[0]!.use!=="sig")
        ||(key[0]!.alg!==undefined&&key[0]!.alg!=="RS256"))throw Error();
      const publicKey=createPublicKey({key:key[0] as JsonWebKey,format:"jwk"});
      if((publicKey.asymmetricKeyDetails?.modulusLength??0)<2048
        ||!verify("RSA-SHA256",Buffer.from(parts[0]+"."+parts[1]),publicKey,Buffer.from(parts[2]!,"base64url")))throw Error();
      const claims=object(JSON.parse(Buffer.from(parts[1]!,"base64url").toString("utf8"))),seconds=now()/1000;
      if(claims.iss!==issuer||claims.aud!==audience||!Number.isSafeInteger(claims.exp)||Number(claims.exp)<=seconds
        ||(claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||Number(claims.nbf)>seconds)))throw Error();
      return claims;
    }catch(error){if(error instanceof CloudError&&["DEPENDENCY_UNAVAILABLE","CAPABILITY_TRANSPORT"].includes(error.code))throw error;throw new CloudError("SCOPE_INVALID");}
  };
}
