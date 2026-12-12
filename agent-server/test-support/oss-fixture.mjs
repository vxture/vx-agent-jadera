import http from 'node:http';
import OSS from 'ali-oss';
import {createStoreWithClient} from '../dist/objects/oss.js';
export async function startOssFixture(){
 const records=new Map(),requests=[],fault={losePut:false,corruptGet:false,failDelete:false,holdGet:null};
 const server=http.createServer(async(req,res)=>{
  // This parser and the SDK use the same loopback-only synthetic origin.
  const key=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname.slice(1));
  requests.push({method:req.method,key,forbidOverwrite:req.headers['x-oss-forbid-overwrite'],acl:req.headers['x-oss-object-acl'],v4:(req.headers.authorization??'').startsWith('OSS4-HMAC-SHA256 ')});
  const xml=(status,code)=>{res.writeHead(status,{'content-type':'application/xml','x-oss-request-id':'fixture'});res.end('<Error><Code>'+code+'</Code><Message>synthetic</Message></Error>');};
  if(req.method==='PUT'){
   const chunks=[];for await(const b of req)chunks.push(b);
   if(records.has(key)){xml(409,'FileAlreadyExists');return;}
   records.set(key,Buffer.concat(chunks));
   if(fault.losePut){fault.losePut=false;req.socket.destroy();return;}
   res.writeHead(200,{etag:'"fixture-etag"','x-oss-request-id':'fixture'});res.end();
  }else if(req.method==='HEAD'){
   if(!records.has(key)){xml(404,'NoSuchKey');return;}
   res.writeHead(200,{'content-length':records.get(key).length,'x-oss-request-id':'fixture'});res.end();
  }else if(req.method==='GET'){
   if(fault.holdGet){const hold=fault.holdGet;fault.holdGet=null;hold.started();await hold.release;}
   if(!records.has(key)){xml(404,'NoSuchKey');return;}
   const body=fault.corruptGet?Buffer.from('corrupt'):records.get(key);
   res.writeHead(200,{'content-length':body.length,'content-type':'application/octet-stream','x-oss-request-id':'fixture'});res.end(body);
  }else if(req.method==='DELETE'){
   if(fault.failDelete){xml(503,'ServiceUnavailable');return;}
   records.delete(key);res.writeHead(204);res.end();
  }else{xml(405,'MethodNotAllowed');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const sdk=new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:'http://127.0.0.1:'+server.address().port,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',timeout:1500,retryMax:0});
 return {origin:'http://127.0.0.1:'+server.address().port,store:createStoreWithClient(sdk,'r13-acceptance/fixture/'),records,requests,fault,async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
