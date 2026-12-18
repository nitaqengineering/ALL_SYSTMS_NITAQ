import assert from 'node:assert/strict';
import pg from 'pg';
import {readFileSync} from 'node:fs';
export async function checkDrawings(root,connection){
 const url=new URL(connection);
 assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&root.connectionParameters.database.startsWith('nitaq_test_'));
 url.pathname='/'+root.connectionParameters.database;
 await root.query(readFileSync('database/crm/20261218093000_crm_drawings.sql','utf8'));
 await root.query("update public.nitaq_crm_profiles set active=true,perms='{}' where id in ('eng','other')");
 await root.query("insert into public.nitaq_crm_records(id,entity,data) values('proof','lead',$1)",[{id:'proof',ownerId:'owner',engineerId:'eng',crmActivities:[{id:'a',kind:'2D'},{id:'b',kind:'2D'}]}]);
 const pool=new pg.Pool({connectionString:url.href,max:10});
 async function run(actor,sql){
  const c=await pool.connect();
  try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",['10000000-0000-4000-8000-00000000000'+actor]);
  const r=await c.query(sql);await c.query('commit');return r.rowCount}
  catch(e){await c.query('rollback');throw e}finally{c.release()}
 }
 try{
 const sql="insert into nitaq_crm_drawings(lead_id,revision_id,kind,file_type,payload) values('proof','a','2D','image/png','iVBORw0KGgoAAAAA')";
 const read='select payload from nitaq_crm_drawings';
 await assert.rejects(run(3,sql),{code:'42501'});
 await assert.rejects(run(2,sql.replace("'a'","'missing'")),{code:'42501'});
 await assert.rejects(run(2,sql.replace("'2D'","'3D'")),{code:'42501'});
 for(const field of ['revision_number','revision_reference']){
  await assert.rejects(run(2,sql.replace('kind,file_type','kind,'+field+',file_type').replace("'image/png'","'wrong','image/png'")),{code:'42501'});
 }
 await root.query("update public.nitaq_crm_records set data=data||jsonb_build_object('workst','Done') where id='proof'");
 await assert.rejects(run(1,sql),{code:'42501'});
 await root.query("update public.nitaq_crm_records set data=data-'workst',entity='client' where id='proof'");
 await assert.rejects(run(1,sql),{code:'42501'});
 await root.query("update public.nitaq_crm_records set entity='lead' where id='proof'");
 const race=await Promise.allSettled(Array.from({length:20},(_,i)=>run(1+i%2,sql)));
 if(!race.some(x=>x.status==='fulfilled'))throw race[0].reason;
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(race.filter(x=>x.reason?.code==='23505').length,19);
 assert.equal(await run(2,sql.replace("'a'","'b'")),1);
 assert.equal(await run(1,read),2);assert.equal(await run(3,read),0);
 await assert.rejects(run(2,'delete from nitaq_crm_drawings'),{code:'42501'});
 await assert.rejects(run(1,"update nitaq_crm_drawings set kind='3D'"),{code:'42501'});
 await root.query("update public.nitaq_crm_profiles set active=false where id='eng'");
 assert.equal(await run(2,read),0);
 console.log('PASS CRM drawings: 20 competing uploads, one winner, 19 protected, independent revision, scoped reads, inactive user, no overwrite');
 }finally{await pool.end()}
}
