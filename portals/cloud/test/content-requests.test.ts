import test from 'node:test';
import assert from 'node:assert/strict';
import {requestDestination,progressTime} from '../ui/content-requests';
test('human requests open the relevant existing business surface',()=>{
 const request=(kind:string)=>({key:'input',kind,title:'待办',reason:'当前依据缺口',requirements:[],units:[]});
 assert.equal(requestDestination('p','v',request('identity')).href,'/projects/p/versions/v/edit?focus=bidder');
 assert.equal(requestDestination('p','v',request('decision')).href,'/projects/p/versions/v/requirements?focus=decisions');
 assert.equal(requestDestination('p','v',request('qualification')).href,'/projects/p/versions/v/writing?focus=facts');
 assert.equal(requestDestination('p','v',request('input')).href,'/projects/p/versions/v/planning');
 assert.equal(progressTime('invalid'),'等待同步');assert.match(progressTime('2026-12-10T12:00:00Z'),/^\d{2}:\d{2}:\d{2}$/);
});
