// Deterministic provider with its own process and append-only disk ledger.
import fs from 'node:fs';
let ledger;
const entries=()=>fs.readFileSync(ledger,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x));
process.on('message',async m=>{
 if(m.kind==='init'){ledger=m.ledger;fs.writeFileSync(ledger,'',{flag:'a'});process.send({kind:'ready'});return;}
 if(m.kind!=='call')return;
 const {id,operation,request}=m;
 if(operation==='query'){
  fs.appendFileSync(ledger,JSON.stringify({operation,attemptId:request.attemptId})+'\n');
  const prior=entries().find(x=>x.operation==='execute'&&x.attemptId===request.attemptId);
  process.send({kind:'result',id,result:prior?.result??{kind:'unknown',code:'NO_DISPATCH_EVIDENCE'}});return;
 }
 const result={kind:'success',value:{verified:true,source:request.spec.key},receipt:'receipt-'+request.attemptId};
 fs.appendFileSync(ledger,JSON.stringify({operation,attemptId:request.attemptId,fingerprint:request.fingerprint,result})+'\n');
 if(m.scenario==='partial')process.send({kind:'progress',id,progress:{textChars:11,reasoningChars:20,hasData:true,providerRequestId:request.attemptId}});
 else if(m.scenario==='lost')process.send({kind:'failure',id});
 else process.send({kind:'result',id,result});
});
