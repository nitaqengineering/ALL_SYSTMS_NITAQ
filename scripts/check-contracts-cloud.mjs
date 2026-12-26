// The shared-contracts client against an in-memory stand-in: no silent overwrite, nothing lost offline.
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=await readFile('public/contracts/cloud.js','utf8');
const page=await readFile('public/contracts/index.html','utf8');
assert.ok(page.indexOf('window.NQ={')<page.indexOf('<script src="cloud.js'),'The page exposes NQ before cloud.js runs');
const followup=[];const server=new Map();let down=false;
const rpc=name=>async a=>{
 if(down)throw TypeError('Failed to fetch');
 const ok=data=>({data,error:null,status:200}),f=server.get(a.p_uid);
 const file=f=>({uid:f.uid,revision:f.revision,updated_name:f.by,owner:f.payload.project.vals.ownerName,sketch:f.payload.open.vals.sketchNo||'',projNo:f.payload.project.vals.projNo||'',status:'',updated:'2026-01-01T00:00:00Z',created_by:'me',deleted:null});
 if(name.endsWith('list_v1'))return ok({me:{id:'me',name:'Me',manager:false},files:[...server.values()].map(file)});
 if(name.endsWith('get_v1'))return ok(f?{result:'found',file:file(f),payload:f.payload}:{result:'missing'});
 if(name.endsWith('project_v1'))return ok(followup.filter(p=>p.id===a.p_no.replace(/-NT-\d{4}$/,'')));
 assert.ok(name.endsWith('save_v1'));if(a.p_uid==='Pbad')return {data:null,error:{code:'22023',message:'x'},status:400};const same=f&&JSON.stringify(f.payload)===JSON.stringify(a.p_payload);
 if(f&&!same&&f.revision!==a.p_expected)return ok({result:'conflict',file:file(f),duplicates:[]});
 if(!same)server.set(a.p_uid,{uid:a.p_uid,revision:(f?.revision||0)+1,by:'Me',payload:structuredClone(a.p_payload)});
 return ok({result:same?'unchanged':'saved',file:file(server.get(a.p_uid)),duplicates:[]});
};
const calls=[];let made=0;
function device(registry={},uid='Pcur',request=null){
 const session=new Map(request?[['nq_sheet',JSON.stringify(request)]]:[]);
 const node=()=>({style:{},dataset:{},classList:{toggle(){}},append(){},remove(){},focus(){},addEventListener(){},setAttribute(){},querySelector:node,elements:{email:{focus(){}},password:{}},before(){}});
 const d={reg:registry,screen:{project:{vals:{uid,ownerName:'',projNo:''}},open:{vals:{sketchNo:''}}},timers:[],buttons:[]};
 const NQ={docs(x){context.nqDocs=x;d.docs=x;},projNo:()=>d.screen.project.vals.projNo||'',esc:String,time:String,toast(){},canon:JSON.stringify,reg:()=>structuredClone(d.reg),badge(){},resume(){},lists:()=>[],drawLists(){},uid:()=>d.screen.project.vals.uid,hasContent:()=>!!d.screen.project.vals.ownerName,status:String,
  build:()=>structuredClone(d.screen),autoSave(){const u=NQ.uid(),old=d.reg[u];if(NQ.hasContent()&&JSON.stringify(old?.payload)!==JSON.stringify(d.screen))d.reg[u]={...old,uid:u,dirty:true,payload:NQ.build()};},
  store(r){d.reg[r.uid]=r;},patch(u,f){if(d.reg[u])f(d.reg[u]);},go(u){d.opened=u;},drop(u){delete d.reg[u];},newUid:()=>'Pnew'+(++made),today:()=>'2026-01-01',download(){}};
 const context={nqDocs:{state:'none'},NQ,NQ_SHARED:true,accountingCloudConfig:{url:'x',key:'y'},console,setInterval(){},clearTimeout(){},setTimeout(f){d.timers.push(f);return 1;},confirm:()=>true,
  document:{visibilityState:'visible',getElementById:()=>null,createElement:tag=>{const n=node();if(tag==='button')d.buttons.push(n);return n;},body:node(),addEventListener(){},activeElement:null},addEventListener(){},location:{origin:'x'},sessionStorage:{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},
  supabase:{createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{}}})},rpc:(name,a)=>{calls.push(name);return rpc(name)(a);}})}};
 context.window=context;vm.runInNewContext(source,context);
 d.edit=async owner=>{d.screen.project.vals.ownerName=owner;NQ.autoSave();context.NQC.changed();await d.timers.pop()();await settle();};
 d.api=context.NQC;return d;
}
const settle=()=>new Promise(r=>setTimeout(r,20));
const owner=uid=>server.get(uid)?.payload.project.vals.ownerName;

const a=device();await settle();
await a.edit('First');assert.equal(owner('Pcur'),'First');assert.equal(a.reg.Pcur.dirty,false);assert.equal(a.screen.open.vals.sketchNo,'','contracts never issue a number');
// A second tab/device opens it, both edit; the later save is refused and stays on its device.
const b=device(structuredClone(a.reg));b.screen=structuredClone(a.screen);await settle();
await a.edit('From A');assert.equal(owner('Pcur'),'From A');
await b.edit('From B');assert.equal(owner('Pcur'),'From A','a stale copy must not overwrite');assert.equal(b.reg.Pcur.conflict,'edited');assert.equal(b.reg.Pcur.payload.project.vals.ownerName,'From B');
assert.match(b.api.label().text,/زميل عدّل/);
// A registry refreshed by another tab does not make this tab's old screen look current.
const t=device(structuredClone(a.reg));t.screen=structuredClone(a.screen);await settle();await a.edit('From A2');t.reg.Pcur=structuredClone(a.reg.Pcur);
await t.edit('Old tab');assert.equal(owner('Pcur'),'From A2');assert.equal(t.reg.Pcur.conflict,'edited');
// Offline: kept, marked, then sent.
down=true;await a.edit('Offline work');assert.equal(a.reg.Pcur.dirty,true);assert.match(a.api.label().text,/مفيش اتصال/);assert.equal(owner('Pcur'),'From A2');
down=false;a.api.changed();await a.timers.pop()();await settle();assert.equal(owner('Pcur'),'Offline work');assert.equal(a.reg.Pcur.dirty,false);
// Old on-device files are never sent by themselves, and opening one that differs from the office copy asks first.
const old={uid:'Pold',payload:{project:{vals:{uid:'Pold',ownerName:'Device copy'}},open:{vals:{}}}};
const c=device({Pold:structuredClone(old)},'Pnone');await settle();assert.ok(!server.has('Pold'));assert.match(c.api.listHTML(''),/على الجهاز ده بس/);
server.set('Pold',{uid:'Pold',revision:7,by:'X',payload:{...old.payload,project:{vals:{uid:'Pold',ownerName:'Office copy'}}}});
await c.api.open('Pold');assert.equal(owner('Pold'),'Office copy');assert.equal(c.reg.Pold.payload.project.vals.ownerName,'Device copy');assert.equal(c.opened,undefined);
// One refused file does not hold back the others.
const good=uid=>({uid,dirty:true,payload:{project:{vals:{uid,ownerName:uid}},open:{vals:{}}}});
const m=device({Pbad:good('Pbad'),Pgood:good('Pgood')},'Pnone');await settle();assert.equal(owner('Pgood'),'Pgood');assert.equal(m.reg.Pbad.dirty,true);assert.match(m.api.label().text,/رفض/);
// A project sheet asked for from CRM or engineering: one sheet per project, never a silent guess between two owners.
const ask=(ownerName,projNo,sketch='',more={})=>({sketch,vals:{ownerName,projNo,...more}});
const count=()=>server.size,open=async r=>{const d=device({},'Pnone',r);await settle();return d;};
let n=count();const s1=await open(ask('أحمد سالم','105','S9',{area:'الرحمانية',projType:'مجلس',uid:'Phack',constructor:'x'}));
assert.equal(count(),n+1);const made1=s1.opened,sheetOf=u=>server.get(u).payload;assert.match(made1,/^Pnew/);
assert.deepEqual([sheetOf(made1).project.vals.area,sheetOf(made1).project.vals.uid,sheetOf(made1).open.vals.sketchNo,s1.reg[made1].cloudRev],['الرحمانية',made1,'S9',1]);
assert.equal(sheetOf(made1).project.vals.projTypeEn,'.........');
assert.equal((await open(ask('احمد  سالم','105-NT-2026'))).opened,made1,'same number and owner, spelled differently');
assert.equal((await open(ask('أحمد سالم','','S9'))).opened,made1,'found by sketch before there is a project number');
assert.equal(count(),n+1,'asking again never makes a second sheet');
const other=await open(ask('خالد','105'));assert.equal(other.opened,undefined);assert.equal(count(),n+1);assert.equal(other.buttons.length,3);
other.buttons[1].onclick();await settle();assert.equal(count(),n+2);assert.equal(sheetOf(other.opened).project.vals.ownerName,'خالد');
await open(ask('أحمد سالم','106','S9'));assert.equal(count(),n+3,'one sketch may lead to two numbered projects');
down=true;const off=await open(ask('سعيد','300'));assert.equal(off.opened,undefined);assert.equal(Object.keys(off.reg).length,0);down=false;
// Documents come from the follow-up project with this number; they are only editable here while there is none.
followup.push({id:'105',name:'أحمد سالم',designer:'سارة',documents:[],requests:[]});
const k=device({},'Pdocs');k.screen.project.vals.projNo='105-NT-2026';await k.edit('أحمد سالم');assert.equal(k.docs.state,'linked');assert.equal(k.docs.project.id,'105');
k.screen.project.vals.projNo='999';await k.edit('أحمد');assert.equal(k.docs.state,'none');
down=true;k.screen.project.vals.projNo='105';await k.edit('أحمد س');assert.equal(k.docs.state,'unknown','no answer never unlocks a second copy');down=false;
// A request added from the follow-up goes into the same sheet, once, on top of a colleague's newer edit.
const eng={document:{addEventListener(){}},projects:[],loadAccountingCloudClient:async()=>({rpc:(name,a)=>rpc(name)(a)})};
vm.runInNewContext(await readFile('public/engineering/owner-requests.js','utf8'),eng);
server.set('Preq',{uid:'Preq',revision:3,by:'X',payload:{project:{vals:{uid:'Preq',ownerName:'ليلى',projNo:'220-NT-2026',requests:'01/12/2026 - باب جانبي'}},open:{vals:{}}}});
const saveNow=rpc;let raced=false;
eng.loadAccountingCloudClient=async()=>({rpc:async(name,a)=>{if(name.endsWith('save_v1')&&!raced){raced=true;const f=server.get('Preq');f.revision++;f.payload.project.vals.area='دبا';}return saveNow(name)(a);}});
await eng.addOwnerRequest('Preq','  مجلس\n أكبر ','2026-12-27');
assert.equal(server.get('Preq').payload.project.vals.requests,'01/12/2026 - باب جانبي\n27/12/2026 - مجلس أكبر');assert.equal(server.get('Preq').payload.project.vals.area,'دبا');
const rev=server.get('Preq').revision;await eng.addOwnerRequest('Preq','مجلس أكبر','2026-12-27');assert.equal(server.get('Preq').revision,rev,'a repeated request is not written twice');
assert.equal((await eng.readSheet({id:'220',name:'ليلي'})).file.uid,'Preq');assert.ok((await eng.readSheet({id:'220',name:'سعاد'})).other);assert.equal(Object.keys(await eng.readSheet({id:'221',name:'ليلى'})).length,0);
// Exported copies opened from a folder never contact the database.
const before=calls.length,ctx={NQ_SHARED:false};ctx.window=ctx;vm.runInNewContext(source,ctx);assert.equal(calls.length,before);assert.equal(ctx.NQC,undefined);
console.log('PASS shared contracts client: no silent overwrite across devices or tabs, offline work kept then sent, old files asked first');
