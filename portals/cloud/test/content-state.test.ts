import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeContentView} from '../ui/content-state';
import type {ContentView} from '../ui/content';
const view=(sequence:string,childSequence:string)=>({execution:{runId:'parent',sourceSequence:sequence},childExecution:{runId:'child',sourceSequence:childSequence}} as ContentView);
test('content projection retains parent and live output when stale or missing snapshots arrive',()=>{
 const old=view('4','12');assert.equal(mergeContentView(old,view('3','13')),old);
 assert.equal(mergeContentView(old,view('4','11')).childExecution,old.childExecution);
 assert.equal(mergeContentView(old,view('4','13')).childExecution?.sourceSequence,'13');
 assert.throws(()=>mergeContentView(old,{execution:null} as ContentView));
});
