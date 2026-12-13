import {createHash} from 'node:crypto';
import {registeredProductId} from '../../../agent-server/dist/platform/product.js';
function localOrigin(value:string|undefined){try{const u=new URL(value??'');return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash;}catch{return false;}}

/** Deployment identity is explicit. It never grants access or substitutes for
 * the signed platform ticket, live membership and commercial entitlement. */
export function identityConfiguration(env:Record<string,string|undefined>){
 const productCode='jadera',clientId=env.JADERA_CLOUD_CLIENT_ID??productCode,productId=env.JADERA_CLOUD_PRODUCT_ID;
 const local=localOrigin(env.JADERA_CLOUD_ORIGIN)&&localOrigin(env.JADERA_CLOUD_ISSUER);
 if(!local&&productId!==registeredProductId)throw new Error('Registered original product UUID required');
 if(!/^[a-z][a-z0-9_-]{1,63}$/.test(clientId))throw new Error('Invalid configured protocol client');
 if(clientId!==productCode){
  const b=JSON.parse(env.JADERA_CLOUD_IDENTITY_BINDING??'null');
  if(!b||b.schema!=='jadera-identity-binding/1'||b.productCode!==productCode||b.clientId!==clientId||b.productId!==productId||!Object.keys(b).every(k=>['schema','productCode','clientId','productId','platformRevision','receiptSha256'].includes(k))||!/^[a-f0-9]{40}$/.test(b.platformRevision)||!/^[a-f0-9]{64}$/.test(b.receiptSha256))throw new Error('Reviewed product and client binding required');
 }
 const family=createHash('sha256').update(JSON.stringify([env.JADERA_CLOUD_ISSUER,productId,clientId])).digest('hex').slice(0,32);
 return {productCode,productId,clientId,vaultNamespace:clientId===productCode?'jadera:cloud:':'jadera:cloud-'+family+':'};
}
