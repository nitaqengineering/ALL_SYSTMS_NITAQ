import assert from 'node:assert/strict';
// Exercises the shared contracts storage on a disposable local database, with invented people and files.
export async function testSharedContracts(c,mgr){
 const A='50000000-0000-4000-8000-00000000000a',B='50000000-0000-4000-8000-00000000000b',OFF='50000000-0000-4000-8000-00000000000c',OUT='50000000-0000-4000-8000-00000000000d';
 await c.query("insert into auth.users(id,email,email_confirmed_at) values($1,'con-a@example.invalid',now()),($2,'con-b@example.invalid',now()),($3,'con-off@example.invalid',now()),($4,'con-out@example.invalid',now())",[A,B,OFF,OUT]);
 await c.query("update nitaq_engineering.workspace set settings=jsonb_set(settings,'{users}',coalesce(settings->'users','[]'::jsonb)||$1::jsonb)",[JSON.stringify([
  {id:'con-a',name:'Contract A',email:'con-a@example.invalid',role:'مهندس',active:true,permissions:{}},
  {id:'con-b',name:'Contract B',email:'con-b@example.invalid',role:'مهندس',active:true,permissions:{}},
  {id:'con-off',name:'Left office',email:'con-off@example.invalid',role:'مهندس',active:false,permissions:{}}])]);
 await c.query("insert into nitaq_engineering.auth_bindings_v2(user_id,profile_id) values($1,'con-a'),($2,'con-b'),($3,'con-off')",[A,B,OFF]);
 async function rpc(uid,sql,params=[],role='authenticated'){
  await c.query('begin');
  try{await c.query('set local role '+role);await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid||'']);const r=(await c.query('select '+sql+' r',params)).rows[0].r;await c.query('commit');return r;}
  catch(error){await c.query('rollback');throw error;}
 }
 const file=(uid,owner,extra={})=>({_app:'nitaq-system',_version:2,savedAt:new Date().toISOString(),view:'open',scope:'all',project:{vals:{uid,ownerName:owner,projNo:extra.projNo||''},checks:{}},open:{vals:{sketchNo:extra.sketch||'',status:'new'}},note:extra.note||''});
 const save=(who,uid,rev,doc)=>rpc(who,'public.nitaq_contracts_save_v1($1,$2,$3::jsonb)',[uid,rev,JSON.stringify(doc)]);
 const get=(who,uid)=>rpc(who,'public.nitaq_contracts_get_v1($1)',[uid]);
 const list=who=>rpc(who,'public.nitaq_contracts_list_v1()');
 const remove=(who,uid,rev,restore=false)=>rpc(who,'public.nitaq_contracts_delete_v1($1,$2,$3)',[uid,rev,restore]);
 const denied=e=>e.code==='42501',invalid=e=>e.code==='22023';

 // Access: active members only, and never the tables themselves.
 for(const who of [OFF,OUT,null])for(const call of [()=>list(who),()=>get(who,'Pone'),()=>save(who,'Pone',null,file('Pone','x')),()=>remove(who,'Pone',1)])await assert.rejects(call(),denied);
 await assert.rejects(rpc(A,'public.nitaq_contracts_list_v1()',[],'anon'),denied);
 for(const table of ['contract_files','contract_changes'])await assert.rejects(rpc(A,'(select count(*) from nitaq_engineering.'+table+')'),denied);
 for(const fn of ["contract_actor()"])await assert.rejects(rpc(A,'nitaq_engineering.'+fn),denied);

 // Colleagues see each other's files; repeating a save is harmless.
 const first=file('Pone','Owner One',{sketch:'40',projNo:'105-NT-2026'});
 let r=await save(A,'Pone',null,first);assert.equal(r.result,'saved');assert.equal(r.file.revision,1);assert.equal(r.file.updated_name,'Contract A');assert.deepEqual(r.duplicates,[]);
 r=await save(A,'Pone',null,{...first,savedAt:'later',view:'project'});assert.equal(r.result,'unchanged');assert.equal(r.file.revision,1);
 const seen=(await list(B)).files.find(f=>f.uid==='Pone');assert.equal(seen.owner,'Owner One');assert.equal(seen.projNo,'105-NT-2026');assert.equal(seen.payload,undefined);
 assert.deepEqual((await get(B,'Pone')).payload.project.vals.ownerName,'Owner One');

 // B edits first; A's older copy is refused and nothing is overwritten.
 r=await save(B,'Pone',1,file('Pone','Owner One',{sketch:'40',projNo:'105-NT-2026',note:'by B'}));assert.equal(r.file.revision,2);
 r=await save(A,'Pone',1,file('Pone','Owner One',{sketch:'40',projNo:'105-NT-2026',note:'by A'}));assert.equal(r.result,'conflict');assert.equal(r.file.updated_name,'Contract B');
 r=await save(A,'Pone',null,file('Pone','Another'));assert.equal(r.result,'conflict','a create never replaces an existing file');
 assert.equal((await get(A,'Pone')).payload.note,'by B');
 // A deliberate replace keeps the replaced version in the history; B's quick second edit adds no row.
 r=await save(A,'Pone',2,file('Pone','Owner One',{sketch:'40',projNo:'105-NT-2026',note:'by A'}));assert.equal(r.file.revision,3);
 r=await save(A,'Pone',3,file('Pone','Owner One',{sketch:'40',projNo:'105-NT-2026',note:'by A again'}));assert.equal(r.file.revision,4);
 const log=(await c.query("select action,revision::int revision,actor_name,before->>'note' note from nitaq_engineering.contract_changes where uid='Pone' order by id")).rows;
 assert.deepEqual(log,[{action:'create',revision:1,actor_name:'Contract A',note:null},{action:'edit',revision:2,actor_name:'Contract B',note:''},{action:'edit',revision:4,actor_name:'Contract A',note:'by B'}]);

 // Two files typed with one number are both kept and both told about.
 r=await save(B,'Pfour',null,file('Pfour','Owner Four',{projNo:'107-nt-2026'}));
 r=await save(A,'Pfive',null,file('Pfive','Owner Five',{sketch:'40',projNo:'107-NT-2026'}));assert.equal(r.result,'saved');
 assert.deepEqual(r.duplicates.map(d=>[d.uid,d.sketch,d.project]).sort(),[['Pfour',false,true],['Pone',true,false]]);
 await save(A,'Psix',null,file('Psix','Free text',{sketch:'A-9',projNo:'قديم'}));

 // Delete: creator or manager; a manager restores; deleted files are not editable and keep their number.
 await assert.rejects(remove(B,'Pone',4),denied);assert.equal((await remove(A,'Pone',3)).result,'conflict');
 assert.equal((await remove(A,'Pone',4)).result,'saved');assert.equal((await get(B,'Pone')).result,'deleted');
 assert.ok(!(await list(A)).files.some(f=>f.uid==='Pone'));assert.ok((await list(mgr)).files.some(f=>f.uid==='Pone'&&f.deleted));
 assert.equal((await save(B,'Pone',5,file('Pone','x'))).result,'deleted');await assert.rejects(remove(A,'Pone',5,true),denied);
 assert.equal((await remove(mgr,'Pone',5,true)).result,'saved');assert.equal((await get(B,'Pone')).payload.note,'by A again');

 // The printed Open Project sheet reads the follow-up project's documents by number, members only.
 const docs=(who,no)=>rpc(who,'public.nitaq_contracts_project_v1($1)',[no]);
 const batch=(await c.query('select id from nitaq_engineering.import_batches limit 1')).rows[0].id;
 await c.query("insert into nitaq_engineering.projects(id,import_id,data) values('9105',$1,$2)",[batch,{id:'9105',name:'Docs owner',info:{idNumber:'secret'},documents:[{id:'passport',name:'x',status:'مستلم',note:'n',expiry:'2030-01-01'}]}]);
 assert.deepEqual(await docs(A,'09105-nt-2026'),[{id:'9105',name:'Docs owner',designer:'',documents:[{id:'passport',status:'مستلم',note:'n'}],requests:[]}]);
 assert.deepEqual(await docs(A,''),[]);assert.deepEqual(await docs(A,'9106'),[]);
 for(const who of [OFF,OUT,null])await assert.rejects(docs(who,'9105'),denied);
 await c.query("delete from nitaq_engineering.projects where id='9105'");

 // Malformed files.
 for(const [uid,doc] of [['Pbad',{}],['Pbad',file('Pother','x')],['x y',file('x y','x')],['Pbad',{...file('Pbad','x'),big:'x'.repeat(3000001)}]])await assert.rejects(save(A,uid,null,doc),invalid);
 assert.equal((await save(A,'Pnew',3,file('Pnew','x'))).file.revision,1,'a file missing after a database restore is taken back');
 console.log('PASS shared contracts: members only, no silent overwrite, repeatable saves, duplicate numbers reported, history, delete and restore');
}
