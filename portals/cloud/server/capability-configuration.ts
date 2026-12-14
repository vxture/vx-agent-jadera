/** Explicit service-owned mesh endpoints; request input never selects a host. */
export function capabilityConfiguration(service:'atlas'|'runos',env:Record<string,string|undefined>){
 const prefix='JADERA_CLOUD_'+service.toUpperCase(),u=new URL(env[prefix+'_ORIGIN']!),app=new URL(env.JADERA_CLOUD_ORIGIN!),host=env[prefix+'_MESH_HOST']||undefined;
 if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Invalid capability origin');
 if(u.protocol==='https:'){if(host!==undefined)throw Error('Mesh host requires private HTTP origin');return {origin:u.origin,loopbackTest:false};}
 if(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&app.hostname==='127.0.0.1'&&host===undefined)return {origin:u.origin,loopbackTest:true};
 const octets=u.hostname.split('.').map(Number),port=service==='atlas'?'3100':'3120';
 if(u.protocol!=='http:'||u.port!==port||host!==u.hostname||octets.length!==4||octets[0]!==100||octets[1]!<64||octets[1]!>127||!octets.every(n=>Number.isInteger(n)&&n>=0&&n<=255))throw Error('Explicit private capability mesh configuration required');
 return {origin:u.origin,loopbackTest:false,encryptedMeshHosts:[host]};
}
