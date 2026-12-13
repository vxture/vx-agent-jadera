import {registeredProductId} from '../../../agent-server/dist/platform/product.js';
function localOrigin(value:string|undefined){try{const u=new URL(value??'');return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash;}catch{return false;}}

/** The platform's final single identity. No alias, old-client fallback or
 * operator-supplied binding can override its registered product and client. */
export function identityConfiguration(env:Record<string,string|undefined>){
 const productCode='jadera',clientId=env.JADERA_CLOUD_CLIENT_ID??productCode,productId=env.JADERA_CLOUD_PRODUCT_ID;
 const local=localOrigin(env.JADERA_CLOUD_ORIGIN)&&localOrigin(env.JADERA_CLOUD_ISSUER);
 if(!local&&productId!==registeredProductId)throw new Error('Registered original product UUID required');
 if(clientId!==productCode||env.JADERA_CLOUD_IDENTITY_BINDING!==undefined)throw new Error('Only the final registered protocol identity is accepted');
 return {productCode,productId,clientId,vaultNamespace:'jadera:cloud:'};
}
