import assert from 'node:assert/strict';
import vm from 'node:vm';
import {sourceOf} from './source-tools.mjs';
const src=await sourceOf('public/crm/index.html');
const waits=[],calls=[];let attempts=0,actor='employee-a';
const sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,args)=>{calls.push(structuredClone(args));return ++attempts<4?{error:{code:'PT503'}}:{data:{result:'saved'}};}};
const ctx=vm.createContext({console,Math:Object.assign(Object.create(Math),{random:()=>0.5}),setTimeout:(fn,ms)=>{waits.push(ms);queueMicrotask(fn);},sb});
vm.runInContext(src.extract('crmApplyBatch'),ctx);
const request=[{entity:'lead',id:'l',before:{id:'l',notes:'old'},after:{id:'l',notes:'new'}}];ctx.request=request;
await vm.runInContext("crmApplyBatch(sb,request,'same-operation',false,'employee-a')",ctx);
assert.equal(calls.length,4);for(const call of calls)assert.deepEqual(call,calls[0]);assert.deepEqual(waits,[900,1500,2700]);
// A real conflict, access denial, and uncertain network result must not be retried automatically.
for(const code of ['PT409','42501','PGRST003']){
 let n=0;sb.rpc=async()=>{n++;return {error:{code,message:'rejected'}};};
 await assert.rejects(vm.runInContext("crmApplyBatch(sb,request,'one-attempt')",ctx));assert.equal(n,1);
}
let n=0;sb.rpc=async()=>{n++;return {error:{code:'PT503'}};};
await assert.rejects(vm.runInContext("crmApplyBatch(sb,request,'exhausted')",ctx),e=>e.code==='PT503'&&!e.definitive);assert.equal(n,4);
// Identity changes during backoff stop before the next write, without changing request identity.
n=0;actor='employee-a';sb.rpc=async()=>{n++;actor='employee-b';return {error:{code:'PT503'}};};
await assert.rejects(vm.runInContext("crmApplyBatch(sb,request,'actor-guard',false,'employee-a')",ctx));assert.equal(n,1);
console.log('PASS CRM team load: finite jittered backoff, immutable operation/payload, no retry on conflicts/uncertain errors, actor rechecked');
let state={status:'ready',session:{user:{id:'employee-a'}}},reads=0,flushes=0;
const authCtx=vm.createContext({console,cloudRef:{current:state},setCloud:fn=>{state=fn(state);},cloudBootstrap:async()=>{reads++;},cloudFlush:async()=>{flushes++;},openCrmJournal:async()=>{throw Error('Refocus must not reopen journal');}});
vm.runInContext(src.extract('handleAuthEvent'),authCtx);
for(let i=0;i<100;i++)await vm.runInContext("handleAuthEvent('SIGNED_IN',{user:{id:'employee-a'}},null)",authCtx);
await vm.runInContext("handleAuthEvent('TOKEN_REFRESHED',{user:{id:'employee-a'},access_token:'synthetic'},null)",authCtx);
assert.equal(reads,0);assert.equal(flushes,0);assert.equal(state.session.access_token,'synthetic');
console.log('PASS CRM team load: 100 refocus events and token refresh cause no bulk reads or retries');
let effect;
for(const script of src.scripts){
 const walk=node=>{if(!node||typeof node!=='object')return;
  if(node.type==='CallExpression'&&node.callee?.name==='useEffect'&&node.arguments?.[0]){
   const fn=node.arguments[0],code=script.code.slice(fn.start,fn.end);if(code.includes('A first-edit deadline:'))effect=code;
  }
  for(const value of Object.values(node)){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
 };walk(script.ast);
}
assert.ok(effect);let scheduled=0,callback;
const tmr={current:null},pending={current:new Map([['lead:l',{}]])},paused={current:false};
const effectCtx=vm.createContext({first:{current:false},cloud:{status:'ready'},pendingRef:pending,savePausedRef:paused,tmr,setSv:()=>{},setTimeout:fn=>{scheduled++;callback=fn;return 1;},clearTimeout:()=>{throw Error('Remote update must not reset first-edit deadline');},flush:()=>{tmr.current=null;}});
vm.runInContext('const saveEffect='+effect,effectCtx);
for(let i=0;i<100;i++)assert.equal(vm.runInContext('saveEffect()',effectCtx),undefined);
assert.equal(scheduled,1);callback();paused.current=true;vm.runInContext('saveEffect()',effectCtx);assert.equal(scheduled,1);
paused.current=false;pending.current.clear();vm.runInContext('saveEffect()',effectCtx);assert.equal(scheduled,1);
console.log('PASS CRM team load: 100 remote rerenders cannot postpone a queued save; idle/failed queues schedule no writes');
