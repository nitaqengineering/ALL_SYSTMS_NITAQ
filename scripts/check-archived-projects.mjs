import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const app=await readFile('public/engineering/app.js','utf8');
const controls=Object.fromEntries(['search','engineer','filter','stagefilter','statefilter'].map(id=>['#'+id,{value:id==='filter'?'all':''}]));
const fixtures=['REQ','HOLD','DONE'].map((status,i)=>({id:String(i+1),name:status,owner:'Engineer A',stages:{design:{status},planning:{status}},permit:'بانتظار المتطلبات'}));
const ctx=vm.createContext({projects:fixtures,$:id=>controls[id],normalizeSearch:s=>s,projectMatchesSearch:(p,q)=>!q||p.name.includes(q),reportStageMatches:()=>true,focusedProjectId:'',view:'projects',onlyMine:false,previewUser:'',projectAssignedTo:()=>true,stopped:p=>['HOLD','DONE'].includes(p.stages.design.status),islate:()=>false,permit:p=>p.permit,projectFilterStatus:(p,k)=>p.stages[k].status});
vm.runInContext(app.slice(app.indexOf('function visible('),app.indexOf('const cls=',app.indexOf('function visible('))),ctx);
const ids=()=>Array.from(ctx.visible(),p=>p.id);
assert.deepEqual(ids(),['1','2'],'default keeps active/HOLD projects and hides DONE');
controls['#filter'].value='withArchived';assert.deepEqual(ids(),['1','2','3']);
controls['#filter'].value='done';assert.deepEqual(ids(),['3']);
controls['#filter'].value='stopped';assert.deepEqual(ids(),['2','3']);
controls['#filter'].value='all';controls['#search'].value='DONE';assert.deepEqual(ids(),[],'search does not silently include archived rows');
controls['#filter'].value='withArchived';assert.deepEqual(ids(),['3']);
controls['#search'].value='';controls['#filter'].value='all';ctx.focusedProjectId='3';assert.deepEqual(ids(),['3'],'explicitly opening an archived project is permitted');
ctx.focusedProjectId='';controls['#stagefilter'].value='planning';controls['#statefilter'].value='DONE';assert.deepEqual(ids(),['3'],'explicit DONE status request includes archived project');
controls['#filter'].value='active';assert.deepEqual(ids(),[],'other chosen filters still apply');
controls['#filter'].value='all';controls['#stagefilter'].value='';controls['#statefilter'].value='';fixtures[2].stages.design.status='REQ';assert.deepEqual(ids(),['1','2','3'],'reopening returns project to normal results');
fixtures[0].stages.design.status='DONE';assert.deepEqual(ids(),['2','3'],'closing archives immediately without a separate move');
assert.equal(fixtures.length,3,'no project removed from the database model');
console.log('PASS automatic archive: DONE hidden by default, HOLD retained, explicit all/archived/status/focus requests, search/filter composition, immediate close/reopen, no data deletion');

// Workflow phase filters compose with search/stage/engineer filters and never expose stopped projects.
const phases=[
 {id:'design',name:'Villa A',owner:'Engineer A',stages:{design:{status:'REQ'},planning:{status:'REQ'}},permit:'بانتظار المتطلبات'},
 {id:'approval',name:'Villa A',owner:'Engineer A',stages:{design:{status:'OK'},planning:{status:'SUB'}},permit:'تم التقديم'},
 {id:'ready-permit',name:'Villa B',owner:'Engineer B',stages:{design:{status:'OK'},planning:{status:'OK'}},permit:'جاهز للإصدار'},
 {id:'issued',name:'Villa A',owner:'Engineer A',stages:{design:{status:'OK'},planning:{status:'OK'}},permit:'صدرت'},
 {id:'hold',name:'Villa A',stages:{design:{status:'HOLD'},planning:{status:'HOLD'}},permit:'بانتظار المتطلبات'},
 {id:'closed',name:'Villa A',stages:{design:{status:'DONE'},planning:{status:'DONE'}},permit:'بانتظار المتطلبات'}
];
ctx.projects=phases;ctx.projectAssignedTo=(p,name)=>p.owner===name;
controls['#filter'].value='designPhase';assert.deepEqual(ids(),['design']);
controls['#filter'].value='approvalPhase';assert.deepEqual(ids(),['approval','ready-permit']);
controls['#search'].value='Villa A';assert.deepEqual(ids(),['approval']);
controls['#search'].value='';controls['#engineer'].value='Engineer B';assert.deepEqual(ids(),['ready-permit']);
controls['#engineer'].value='';controls['#stagefilter'].value='planning';controls['#statefilter'].value='SUB';assert.deepEqual(ids(),['approval']);
controls['#statefilter'].value='DONE';assert.deepEqual(ids(),[],'explicit archived state cannot override phase restriction');
console.log('PASS project phase filters: REQ design, OK awaiting permit approvals, issued/HOLD/DONE excluded, search/engineer/stage filters intersect');
