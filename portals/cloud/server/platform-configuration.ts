/** HTTP is allowed only for an explicitly approved Tailscale host, never public fallback. */
export function platformConfiguration(env:Record<string,string|undefined>){
 const u=new URL(env.JADERA_CLOUD_PLATFORM_ORIGIN!),app=new URL(env.JADERA_CLOUD_ORIGIN!),host=env.JADERA_CLOUD_PLATFORM_MESH_HOST;
 if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Invalid platform origin');
 if(u.protocol==='https:'){if(host!==undefined)throw Error('Mesh host requires private HTTP origin');return {origin:u.origin,loopbackTest:false};}
 if(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&app.hostname==='127.0.0.1'&&host===undefined)return {origin:u.origin,loopbackTest:true};
 const octets=u.hostname.split('.').map(Number);
 if(u.protocol!=='http:'||u.port!=='8080'||host!==u.hostname||octets.length!==4||octets[0]!==100||octets[1]!<64||octets[1]!>127||!octets.every(n=>Number.isInteger(n)&&n>=0&&n<=255))throw Error('Explicit private platform mesh configuration required');
 return {origin:u.origin,loopbackTest:false,encryptedMeshHosts:[host]};
}
