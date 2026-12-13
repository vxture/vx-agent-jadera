import test from 'node:test';
import assert from 'node:assert/strict';
import {identityConfiguration} from '../server/identity-configuration';
const productId='0b08ade1-a81b-4a82-b70f-99ca90df077f',env={JADERA_CLOUD_ISSUER:'https://accounts.example.invalid',JADERA_CLOUD_PRODUCT_ID:productId},clientId='registered-original-client';
const binding={schema:'jadera-identity-binding/1',productCode:'jadera',clientId,productId,platformRevision:'a'.repeat(40),receiptSha256:'b'.repeat(64)};
test('C42 protocol client is independent from commercial code only with explicit same-product binding',()=>{
 assert.equal(identityConfiguration(env).clientId,'jadera');assert.throws(()=>identityConfiguration({...env,JADERA_CLOUD_PRODUCT_ID:'10000000-0000-4000-a000-000000000099'}));
 assert.throws(()=>identityConfiguration({...env,JADERA_CLOUD_CLIENT_ID:clientId}));
 const configured={...env,JADERA_CLOUD_CLIENT_ID:clientId,JADERA_CLOUD_IDENTITY_BINDING:JSON.stringify(binding)},current=identityConfiguration(configured);
 assert.equal(current.productCode,'jadera');assert.equal(current.productId,productId);assert.notEqual(current.vaultNamespace,identityConfiguration(env).vaultNamespace);
 for(const change of [{productCode:'another'},{clientId:'another'},{productId:'another'},{receiptSha256:'bad'},{extra:true}])assert.throws(()=>identityConfiguration({...configured,JADERA_CLOUD_IDENTITY_BINDING:JSON.stringify({...binding,...change})}));
 assert.notEqual(current.vaultNamespace,identityConfiguration({...configured,JADERA_CLOUD_ISSUER:'https://another.example.invalid'}).vaultNamespace);
});
