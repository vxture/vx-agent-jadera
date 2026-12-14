import {randomUUID} from 'node:crypto';
import {createHttpPort,readJson} from '../dist/platform/http.js';
let raw='';for await(const c of process.stdin)raw+=c;const config=JSON.parse(raw);raw='';
const http=createHttpPort(config.atlas,{verifiedTunnel:true});
const headers={authorization:'Bearer '+config.tokens.atlas,'content-type':'application/json',accept:'application/json'};
const contract=await http.send('/.well-known/vxture-contract',{headers});
const invalid=await http.send('/v1/chat',{method:'POST',headers,body:JSON.stringify({tenantId:'00000000-0000-4000-a000-000000000200',taskId:randomUUID(),requestId:randomUUID(),endpointCode:'chat/default'})});
let code;try{const b=await readJson(invalid);code=b.code??b.error?.code??b.error;}catch{code='UNREADABLE';}
console.log(JSON.stringify({contractStatus:contract.status,invalidStatus:invalid.status,invalidContentType:invalid.headers['content-type'],code:typeof code==='string'?code:'UNKNOWN',guaranteedInvalidWithoutMessages:true,inferenceCalls:0}));
