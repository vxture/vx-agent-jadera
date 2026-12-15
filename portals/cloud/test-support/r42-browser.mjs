import {spawn} from 'node:child_process';
import {once} from 'node:events';
// Test-only composition of the existing actual artifact/OIDC/PG acceptance.
// The application receives only the ordinary reviewed deployment variables.
for(const [script,readOnly] of [['r41-browser.ts',false],['r41-browser.ts',true],['business-browser.ts',false]]){
 const child=spawn(process.execPath,['--import','tsx','test-support/'+script],{cwd:process.cwd(),windowsHide:true,stdio:'inherit',env:{...process.env,JADERA_TEST_PROTOCOL_CLIENT:'jadera',JADERA_TEST_FINAL_IDENTITY:'true',JADERA_TEST_RELEASE_READ_ONLY:String(readOnly),JADERA_TEST_EVIDENCE:readOnly?'../../out/r42-closure/browser-read-only':'../../out/r42-closure/browser',JADERA_TEST_BUSINESS_EVIDENCE:'../../out/r42-closure/browser-business'}});
 const [code]=await once(child,'exit');if(code!==0){process.exitCode=code??1;break;}
}
