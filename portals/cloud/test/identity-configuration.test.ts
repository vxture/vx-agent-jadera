import test from 'node:test';
import assert from 'node:assert/strict';
import {identityConfiguration} from '../server/identity-configuration';
const productId='0b08ade1-a81b-4a82-b70f-99ca90df077f',env={JADERA_CLOUD_ISSUER:'https://accounts.example.invalid',JADERA_CLOUD_PRODUCT_ID:productId};
test('C42 final registered Jadera UUID and protocol client have no alias or old identity fallback',()=>{
 const current=identityConfiguration(env);assert.equal(current.clientId,'jadera');assert.equal(current.productCode,'jadera');assert.equal(current.productId,productId);
 for(const change of [{JADERA_CLOUD_CLIENT_ID:'registered-original-client'},{JADERA_CLOUD_CLIENT_ID:''},{JADERA_CLOUD_PRODUCT_ID:'10000000-0000-4000-a000-000000000099'},{JADERA_CLOUD_IDENTITY_BINDING:'{}'},{JADERA_CLOUD_CLIENT_ID:'another'}])assert.throws(()=>identityConfiguration({...env,...change}));
 assert.throws(()=>identityConfiguration({...env,JADERA_CLOUD_PRODUCT_ID:'wrong',JADERA_CLOUD_ORIGIN:'http://127.0.0.1:1234@outside.invalid',JADERA_CLOUD_ISSUER:'http://127.0.0.1:1234@outside.invalid'}));
});
