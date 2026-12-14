// Real concurrent connections on the disposable local test database only.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
export async function testCrmTeamLoad(root,connection){
 const url=new URL(connection);assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
 assert.equal(process.env.NITAQ_TEST_ALLOW_DISPOSABLE,'1');
 assert.ok(root.connectionParameters.database.startsWith('nitaq_test_'));
 url.pathname='/'+root.connectionParameters.database;
 const pool=new pg.Pool({connectionString:url.href,max:10,connectionTimeoutMillis:5000});
 const employees=Array.from({length:20},(_,i)=>({uid:'70000000-0000-4000-8000-'+String(i+1).padStart(12,'0')}));
 const wait=ms=>new Promise(r=>setTimeout(r,ms));const timings=[],retries=[];
 const stats=values=>{const a=[...values].sort((a,b)=>a-b);return {n:a.length,p50_ms:Math.round(a[Math.floor(a.length*.5)]),p95_ms:Math.round(a[Math.floor(a.length*.95)]),max_ms:Math.round(a.at(-1))};};
 async function call(actor,changes,operation){
  const c=await pool.connect();
  try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
   const r=await c.query('select public.nitaq_crm_apply_v2($1,$2::jsonb,false) r',[operation,JSON.stringify(changes)]);await c.query('commit');return r.rows[0].r;
  }catch(error){await c.query('rollback');throw error;}finally{c.release();}
 }
 async function save(actor,changes,operation=randomUUID()){
  const start=performance.now();let busy=0;
  for(let attempt=0;;attempt++){
   try{const r=await call(actor,changes,operation);timings.push(performance.now()-start);retries.push(busy);return r;}
   catch(error){if(error.code!=='PT503'||attempt===3)throw error;busy++;await wait(600*2**attempt+Math.floor(Math.random()*600));}
  }
 }
 try{
  for(const [i,e] of employees.entries()){
   await root.query('insert into auth.users(id,email) values($1,$2)',[e.uid,'team-'+i+'@example.invalid']);
   await root.query("update public.nitaq_crm_profiles set active=true,role='engineer',perms='{\"seeAll\":true,\"editAll\":true}' where auth_user_id=$1",[e.uid]);
   e.id=(await root.query('select id from public.nitaq_crm_profiles where auth_user_id=$1',[e.uid])).rows[0].id;
  }
  const records=[];
  for(let i=0;i<1000;i++){
   const e=employees[i%20],client={id:'load-client-'+i,name:'Synthetic client '+i,phone:'0'},lead={id:'load-lead-'+i,clientId:client.id,ownerId:e.id,engineerId:e.id,notes:'start'};
   records.push({id:client.id,entity:'client',data:client},{id:lead.id,entity:'lead',data:lead});if(i<20)e.lead=lead;
  }
  await root.query('insert into public.nitaq_crm_records(id,entity,data) select id,entity,data from jsonb_to_recordset($1::jsonb) as r(id text,entity text,data jsonb)',[JSON.stringify(records)]);
  // Deliberately hold the writer lock: the other save must return, not occupy a pool slot.
  await root.query('begin;select pg_advisory_xact_lock(734019921)');
  try{
   const start=performance.now(),e=employees[0];
   await assert.rejects(call(e.uid,[{entity:'lead',id:e.lead.id,before:e.lead,after:{...e.lead,notes:'must not save'}}],randomUUID()),err=>err.code==='PT503');
   assert.ok(performance.now()-start<1500,'busy save must return promptly');
   // Reading remains available while another employee is writing.
   const c=await pool.connect();try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[e.uid]);assert.ok((await c.query('select id from public.nitaq_crm_records order by id limit 50')).rows.length);await c.query('commit');}finally{c.release();}
  }finally{await root.query('rollback');}
  const start=performance.now();
  // 20 signed-in employees; each reads and writes its own record ten times. API pool capped at 10.
  await Promise.all(employees.map(async e=>{
   for(let n=1;n<=10;n++){
    const c=await pool.connect();try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[e.uid]);await c.query('select id,entity,data from public.nitaq_crm_records order by id limit 100');await c.query('commit');}finally{c.release();}
    const next={...e.lead,notes:'employee '+e.id+' edit '+n};
    const r=await save(e.uid,[{entity:'lead',id:e.lead.id,before:e.lead,after:next}]);assert.equal(r.result,'saved');e.lead=next;
   }
  }));
  const duration=Math.round(performance.now()-start);
  for(const e of employees)assert.deepEqual((await root.query('select data from public.nitaq_crm_records where id=$1',[e.lead.id])).rows[0].data,e.lead);
  // Many employees race for one stale record: exactly one wins; others receive final conflicts.
  const before=employees[0].lead;
  const results=await Promise.all(employees.map(async(e,i)=>{try{await save(e.uid,[{entity:'lead',id:before.id,before,after:{...before,notes:'race winner '+i}}]);return 'saved';}catch(error){return error.code;}}));
  assert.equal(results.filter(x=>x==='saved').length,1);assert.equal(results.filter(x=>x==='PT409').length,19);
  console.log('PASS CRM team load: '+JSON.stringify({employees:20,pool_connections:10,fixture_rows:2000,successful_edits:200,reads:200,duration_ms:duration,save_latency:stats(timings.slice(0,200)),busy_retries:retries.slice(0,200).reduce((a,b)=>a+b,0),race_saved:1,race_conflicts:19,no_lost_edits:true,measurement:'disposable local PostgreSQL, not production capacity'}));
 }finally{await pool.end();}
}
