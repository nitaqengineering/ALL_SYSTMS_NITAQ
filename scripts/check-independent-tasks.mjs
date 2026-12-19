import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const src=readFileSync('public/engineering/shared-workspace.js','utf8');
const a={id:'a',engineer:'one',title:'initial'},b={id:'b',engineer:'two',title:'original'};
const before={tasks:[a,b],users:['one','two']},after={...before,tasks:[{...a,title:'local'},b]};
const remote={...before,tasks:[a,{...b,title:'remote'}]};
const request={p_changes:[],p_settings_before:before,p_settings_after:after};
const pending={request,after:{...after,projects:[]}};
const state={...remote,projects:[]};
const ctx={structuredClone,crypto:webcrypto,db:structuredClone(pending.after),sharedWorkspaceBusy:false,
 sharedWorkspaceQueued:false,sharedWorkspacePending:pending,sharedWorkspaceActor:'actor',sharedWorkspacePermissions:{edit:true},
 workspaceSettings:({projects,...v})=>v,snapshot:()=>JSON.stringify(ctx.db),validDatabase:()=>true,
 downloadWorkspaceDraft:()=>{},workspaceGate:()=>{},readSharedWorkspace:async()=>({state,revision:4,permissions:{edit:true}}),
 loadAccountingCloudClient:async()=>({auth:{getUser:async()=>({data:{user:{id:'actor'}}})}}),
 sent:0,saveSharedWorkspace:async()=>ctx.sent++};
vm.runInNewContext(src.slice(src.indexOf('function stableSettingsJson'),src.indexOf('async function saveSharedWorkspace')),ctx);
for(const r of [after,{...remote,tasks:[b]},{...remote,tasks:[a,a]}, {...remote,users:['one']}]){
 assert.equal(ctx.independentTaskEdit(request,r),null);
}
assert.equal(ctx.independentTaskEdit({...request,p_changes:[{}]},remote),null);
ctx.sharedWorkspaceActor='other';await ctx.retryIndependentTask(pending);
ctx.sharedWorkspaceActor='actor';ctx.sharedWorkspaceQueued=true;await ctx.retryIndependentTask(pending);
assert.equal(ctx.sent,0);ctx.sharedWorkspaceQueued=false;
await ctx.retryIndependentTask(pending);
assert.equal(ctx.sent,1);
assert.deepEqual(ctx.db.tasks.map(t=>t.title),['local','remote']);
assert.equal(ctx.sharedWorkspacePending.request.p_settings_before.tasks[1].title,'remote');
assert.ok(ctx.sharedWorkspacePending.request.p_operation);
console.log('PASS independent edits only, same/deleted/ambiguous task, identity change and queued edits protected');
