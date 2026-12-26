/* Shared storage for the contracts section. index.html keeps its on-device registry (works offline);
   this file sends every change to the office database and brings colleagues' files back.
   Exported .html copies opened from a folder (file://) stay on-device only: window.NQ_SHARED is false there. */
(function(){
if(!window.NQ_SHARED || !window.NQ) return;
const NQ=window.NQ, AUTH_KEY='nitaq-engineering-accounting-auth'; // same session as متابعة المشاريع
let client=null, me=null, files=null, state='connecting', busy=null, timer=null, asked=null, bannerRev=0;
const revs={};      // revision this tab's open file started from; never taken from another tab
const el=id=>document.getElementById(id), esc=NQ.esc;
const revOf=(uid,rec)=>uid in revs ? revs[uid] : (rec && rec.cloudRev) || null;
class Offline extends Error{}
class Denied extends Error{}
class SignedOut extends Error{}

async function answered(request){
  let r;
  try{ r=await request; }catch(e){ throw new Offline(); }
  if(!r.error) return r.data;
  const code=r.error.code||'';
  if(r.status===401 || code==='PGRST301' || code==='PGRST303') throw new SignedOut();
  if(code==='42501') throw new Denied();
  if(code==='PGRST202'){ const e=Error('قاعدة البيانات لسه ما اتجهزتش للعقود المشتركة. الشغل بيتحفظ على الجهاز ده.'); e.missing=true; throw e; }
  if(!r.status || r.status>=500 || r.status===408 || r.status===429) throw new Offline();
  throw Error('الحفظ المشترك رفض الملف ده. نزّل نسخة من زرار «حفظ» وكلّم الإدارة.');
}
function fail(e){
  if(e instanceof SignedOut){ gate(); setState('signedout'); }
  else if(e instanceof Denied){ gate('الحساب ده مش مفعّل في متابعة المشاريع. كلّم الإدارة.'); setState('signedout'); }
  else if(e instanceof Offline) setState('offline');
  else setState('error', e.message);
}

/* ---------- حالة الحفظ ---------- */
let errorText='';
function setState(s,text){ state=s; errorText=text||''; NQ.badge(); }
function label(){
  const uid=NQ.uid(), rec=NQ.reg()[uid];
  if(rec && rec.conflict) return {text:'⚠ زميل عدّل نفس المشروع — اضغط للمراجعة', warn:true, click:()=>resolve(uid)};
  if(state==='error') return {text:'⚠ '+errorText, warn:true};
  if(state==='signedout') return {text:'محفوظ على الجهاز ده بس — سجّل الدخول', warn:true, click:()=>gate()};
  if(state==='offline') return {text:'مفيش اتصال — محفوظ على الجهاز ده وهيترفع لوحده', warn:true};
  if(!rec) return {text:''};
  if(rec.dirty || state==='connecting') return {text:'بيحفظ للمكتب…'};
  if(!rec.cloudRev) return {text:'على الجهاز ده بس', warn:true};
  return {text:'✓ محفوظ للمكتب كله'};
}

/* ---------- الحفظ ---------- */
function sync(){ if(!busy) busy=run().finally(()=>{ busy=null; }); return busy; }
async function run(){
  if(!client || !me) return;
  try{
    let refused=null, sent=false;   // one refused file must not hold back the others
    for(const rec of Object.values(NQ.reg())) if(rec.dirty && !rec.conflict) try{ await push(rec.uid); sent=true; }
      catch(e){ if(e instanceof Offline || e instanceof Denied || e instanceof SignedOut || e.missing) throw e; refused=e; }
    if(sent) redraw();
    if(refused) throw refused;
    if(state!=='ready') setState('ready'); else NQ.badge();
  }catch(e){ fail(e); }
}
async function push(uid){
  const current=uid===NQ.uid() && NQ.hasContent();
  const rec=NQ.reg()[uid];
  // This tab's open file is sent from the screen, not from a registry another tab may have rewritten.
  const payload=current ? NQ.build() : rec.payload, sent=NQ.canon(payload);
  const out=await answered(client.rpc('nitaq_contracts_save_v1',{p_uid:uid,p_expected:revOf(uid,rec),p_payload:payload}));
  if(out.result==='saved' || out.result==='unchanged'){
    if(current || uid in revs) revs[uid]=out.file.revision;
    NQ.patch(uid, r=>{ r.cloudRev=out.file.revision; r.by=out.file.updated_name; r.conflict=false; if(NQ.canon(r.payload)===sent) r.dirty=false; });
    remember(out.file);
    if(out.duplicates.length && current) warnTwins(out.duplicates);
  } else {
    NQ.patch(uid, r=>{ r.conflict=out.result==='deleted'?'deleted':'edited'; });
    remember(out.file);
    if(current) resolve(uid);
  }
  return out;
}
function remember(file){ if(!files) return; const i=files.findIndex(f=>f.uid===file.uid); if(i<0) files.unshift(file); else files[i]=file; }
let twinsSeen='';
function warnTwins(list){
  const key=NQ.uid()+JSON.stringify(list); if(key===twinsSeen) return; twinsSeen=key;
  const t=list[0]; NQ.toast('انتبه: رقم '+(t.project?'المشروع':'الإسكتش')+' ده متسجّل كمان لـ '+(t.owner||'مشروع بدون اسم'));
}

/* ---------- القراءة ---------- */
async function refresh(){
  const out=await answered(client.rpc('nitaq_contracts_list_v1',{}));
  me=out.me; files=out.files;
  const uid=NQ.uid(), mine=files.find(f=>f.uid===uid), rec=NQ.reg()[uid];
  if(mine && rec && !rec.dirty && !rec.conflict && uid in revs && mine.revision>revs[uid] && !mine.deleted) banner(mine); else if(mine && mine.revision===revs[uid]) banner(null);
  redraw();
}
async function tick(){ if(!client || !me || document.visibilityState==='hidden') return; docs(); await sync(); if(state==='ready' || state==='error') try{ await refresh(); }catch(e){ fail(e); } }
async function fetchFile(uid){
  const out=await answered(client.rpc('nitaq_contracts_get_v1',{p_uid:uid}));
  if(out.result==='found') NQ.store({uid, sketch:out.file.sketch, projNo:out.file.projNo, owner:out.file.owner, status:NQ.status(out.file.status),
    updated:out.file.updated, by:out.file.updated_name, payload:out.payload, cloudRev:out.file.revision, dirty:false});
  return out.result;
}
async function open(uid,view){
  NQ.autoSave();
  try{
    if(!me) throw new Offline();
    await (busy||null);
    const local=NQ.reg()[uid];
    // Work that exists only on this device is offered to the office first, never replaced quietly.
    if(local && (local.dirty || !local.cloudRev)){ if(local.conflict) return resolve(uid); await push(uid); if((NQ.reg()[uid]||{}).conflict) return resolve(uid); }
    const got=await fetchFile(uid);
    if(got==='deleted'){ NQ.toast('المشروع ده اتحذف من القائمة المشتركة'); return void refresh().catch(fail); }
    NQ.go(uid,view);
  }catch(e){
    if(NQ.reg()[uid]) return NQ.go(uid,view);
    fail(e); NQ.toast(e instanceof Offline?'مفيش اتصال — المشروع ده مش محفوظ على جهازك':'تعذر فتح المشروع');
  }
}

/* ---------- مستندات المشروع من متابعة المشاريع (قراءة بس) ---------- */
let docsFor='', docsAt=0;
async function docs(){
  const no=String(NQ.projNo()).trim();
  if(!no){ docsFor=''; return NQ.docs({state:'none'}); }
  if(no===docsFor && Date.now()-docsAt<25000) return;
  docsFor=no; docsAt=Date.now();
  let next;
  try{
    const hits=(await answered(client.rpc('nitaq_contracts_project_v1',{p_no:no}))).filter(p=>sameNo(p.id,no));
    next=hits.length===1?{state:'linked',project:hits[0]}:hits.length?{state:'unknown'}:{state:'none'};
  }catch(e){ docsAt=0; if(window.nqDocs.state==='linked' && sameNo(window.nqDocs.project.id,no)) return; next={state:'unknown'}; }
  if(docsFor===no && String(NQ.projNo()).trim()===no) NQ.docs(next);
}

/* ---------- ورقة بيانات المشروع: طلب جاي من CRM أو متابعة المشاريع ---------- */
const SHEET_KEY='nq_sheet';
const SHEET_FIELDS=['ownerName','ownerTel','ownerEmail','ownerNameEn','emirate','emirateEn','area','plot','workKind','projType','projTypeEn','engineer','projNo'];
const flat=v=>String(v||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toUpperCase();
/* «105» و«105-NT-2026» نفس المشروع، لكن نفس الرقم في سنتين مختلفتين لأ */
function sameNo(a,b){ a=flat(a); b=flat(b); if(!a || !b) return false; const m=/-NT-\d{4}$/, bare=v=>v.replace(m,'').replace(/^0+(?=\d)/,''); return a===b || (!(m.test(a) && m.test(b)) && bare(a)===bare(b)); }
function sheetRequest(){
  let r=null; try{ r=JSON.parse(sessionStorage.getItem(SHEET_KEY)||'null'); sessionStorage.removeItem(SHEET_KEY); }catch(e){}
  if(!r || typeof r!=='object' || !r.vals || typeof r.vals!=='object') return null;
  const vals={}; SHEET_FIELDS.forEach(k=>{ const v=typeof r.vals[k]==='string'?r.vals[k].trim().slice(0,2000):''; if(v) vals[k]=v; });
  if(vals.projType && !vals.projTypeEn) vals.projTypeEn='.........';   // never the ready-made villa wording beside a different Arabic description
  return vals.ownerName || vals.projNo ? {vals, sketch:String(r.sketch||'').trim().slice(0,60)} : null;
}
let sheeting=false;
async function sheet(){
  if(!me || sheeting) return;
  const q=sheetRequest(); if(!q) return;
  sheeting=true;
  try{
    NQ.autoSave(); await (busy||null); await refresh();   // a colleague may have made the sheet a minute ago
    const no=q.vals.projNo, owner=flat(q.vals.ownerName);
    const found=rows().map(r=>({r, byNo:sameNo(r.projNo,no), same:!owner || !r.owner || flat(r.owner)===owner}))
      .filter(x=>x.byNo || (q.sketch && flat(x.r.sketch)===flat(q.sketch) && !(x.r.projNo && no)));
    const hit=found.find(x=>x.same && x.byNo) || found.find(x=>x.same);
    const show=uid=>open(uid,'project');
    if(hit) return await show(hit.r.uid);
    if(!found.length) return await newSheet(q);
    const f=found[0].r;
    dialog('nqSheet','الرقم ده متسجّل باسم مالك تاني','عندنا ملف بنفس الرقم باسم <b>'+esc(f.owner)+'</b>، وإنت طالب ورقة <b>'+esc(q.vals.ownerName)+'</b>.',[
      ['هو نفس المشروع — افتحه','الاسم مكتوب بشكل مختلف',()=>show(f.uid)],
      ['مشروع تاني — اعمل ورقة جديدة','',()=>newSheet(q).catch(sheetFail)],
      ['إلغاء','',null]]);
  }catch(e){ sheetFail(e); }
  finally{ sheeting=false; }
}
function sheetFail(e){ fail(e); NQ.toast(e instanceof Offline?'مفيش اتصال — الورقة ما اتفتحتش. جرّب تاني لما النت يرجع':'تعذر فتح ورقة بيانات المشروع. جرّب تاني'); }
async function newSheet(q){
  const uid=NQ.newUid(), payload={_app:'nitaq-system', scope:'all', project:{vals:{...q.vals, uid, openDate:NQ.today()}}, open:{vals:q.sketch?{sketchNo:q.sketch}:{}}};
  // Saved before it is opened, so a sheet that opens is a sheet the office has.
  NQ.store({uid, sketch:q.sketch, projNo:q.vals.projNo||'', owner:q.vals.ownerName||'', status:'', updated:new Date().toISOString(), payload, dirty:true, seed:true});
  try{ await push(uid); }catch(e){ NQ.drop(uid); throw e; }
  try{ sessionStorage.setItem('nq_say','اتعملت ورقة جديدة من بيانات المشروع. راجعها وكمّل الناقص'); }catch(e){}
  NQ.go(uid,'project');
}

/* ---------- نوافذ ---------- */
function dialog(id,title,text,buttons){
  let d=el(id); if(d) d.remove();
  const back=document.activeElement;
  d=document.createElement('div'); d.id=id; d.className='dlg-back no-print open nq-cloud-dlg';
  d.innerHTML='<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="'+id+'T"><div class="dlg-head"><h3 id="'+id+'T">'+title+'</h3><p>'+text+'</p></div><div class="dlg-body nq-cloud-acts"></div></div>';
  const close=()=>{ d.remove(); if(back && back.focus) back.focus(); };
  buttons.forEach(([name,note,act])=>{ const b=document.createElement('button'); b.type='button'; b.innerHTML='<b>'+name+'</b>'+(note?'<small>'+note+'</small>':''); b.onclick=()=>{ close(); if(act) act(); }; d.querySelector('.nq-cloud-acts').append(b); });
  d.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.stopPropagation(); close(); } });
  document.body.append(d); d.querySelector('button').focus();
}
function resolve(uid){
  const rec=NQ.reg()[uid]; if(!rec || !rec.conflict) return;
  const f=(files||[]).find(x=>x.uid===uid);
  if(rec.conflict==='deleted' && !(f && !f.deleted)){   // a manager may have restored it since
    return dialog('nqConflict','المشروع ده اتحذف من القائمة المشتركة','تعديلاتك لسه محفوظة على الجهاز ده.',[
      ['احفظ نسختي كمشروع جديد','بترجع للقائمة بنفس الأرقام',()=>{ const n=NQ.copy(uid); NQ.drop(uid); NQ.go(n); }],
      ['قرر بعدين','',null]]);
  }
  const who=f?esc(f.updated_name):'زميل', when=f?' — <bdi dir="ltr">'+NQ.time(f.updated)+'</bdi>':'';
  dialog('nqConflict','فيه نسخة أحدث من المشروع ده','<b>'+who+'</b> حفظ تعديل على نفس المشروع'+when+'. تعديلاتك محفوظة على جهازك وما اترفعتش.',[
    ['افتح النسخة الأحدث','هننزّل نسختك ملف على جهازك الأول',async()=>{
      try{ NQ.download(uid); const got=await fetchFile(uid); if(got==='found') NQ.go(uid); else await tick(); }catch(e){ fail(e); NQ.toast('تعذر فتح النسخة الأحدث. جرّب تاني'); } }],
    ['احفظ نسختي بدلها','نسخة زميلك بتفضل محفوظة في سجل القاعدة',async()=>{
      try{ const out=await answered(client.rpc('nitaq_contracts_get_v1',{p_uid:uid})); if(out.file && out.file.revision!==(f&&f.revision)){ remember(out.file); return resolve(uid); }
        const rev=out.file?out.file.revision:null; revs[uid]=rev; NQ.patch(uid,r=>{ r.conflict=false; r.dirty=true; r.cloudRev=rev; }); await sync(); }catch(e){ fail(e); } }],
    ['قرر بعدين','',null]]);
}
function banner(f){
  let b=el('nqNewer'); if(!f){ if(b) b.remove(); bannerRev=0; return; }
  if(b && bannerRev===f.revision) return; if(b) b.remove(); bannerRev=f.revision;
  b=document.createElement('div'); b.id='nqNewer'; b.className='nq-newer no-print'; b.setAttribute('role','status');
  b.innerHTML='<span><b>'+esc(f.updated_name)+'</b> عدّل المشروع ده وإنت فاتحه</span><button type="button">افتح النسخة الأحدث</button>';
  b.querySelector('button').onclick=()=>open(f.uid); document.body.append(b);
}
function gate(message){
  let g=el('nqGate');
  if(!g){
    g=document.createElement('div'); g.id='nqGate'; g.className='nq-gate no-print';
    g.innerHTML='<form class="nq-gate-box" aria-labelledby="nqGateT"><h2 id="nqGateT">العقود والتكاليف</h2><p id="nqGateMsg" role="status"></p>'+
      '<label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="username" required></label>'+
      '<label>كلمة المرور<input name="password" type="password" dir="ltr" autocomplete="current-password" required></label><button>دخول</button></form>';
    document.body.append(g);
    const form=g.querySelector('form');
    form.onsubmit=async e=>{
      e.preventDefault(); const b=form.querySelector('button'), email=form.elements.email.value.trim(), password=form.elements.password.value;
      form.elements.password.value=''; b.disabled=true;
      try{
        const r=await client.auth.signInWithPassword({email,password});
        if(r.error) throw Error(r.error.status?'البريد أو كلمة المرور مش مظبوطين':'تعذر الاتصال. راجع الإنترنت وجرّب تاني');
        await start();
      }catch(err){ say(err.message); }finally{ b.disabled=false; }
    };
    form.elements.email.focus();
  }
  function say(t){ el('nqGateMsg').textContent=t; }
  say(message||'ادخل بنفس حساب متابعة المشاريع. الدخول هنا بيشغّل القسمين.');
}
function ungate(){ const g=el('nqGate'); if(g) g.remove(); }

/* ---------- قائمة المشاريع ---------- */
function rows(){
  const reg=NQ.reg(), live=(files||[]).filter(f=>!f.deleted), known=new Set((files||[]).map(f=>f.uid));
  const out=live.map(f=>{ const r=reg[f.uid]; return {...f, status:NQ.status(f.status), tag:r&&r.conflict?'محتاج مراجعة':r&&r.dirty?'لسه بيترفع':'', del:me && (me.manager||f.created_by===me.id)}; });
  for(const r of Object.values(reg)) if(!known.has(r.uid) && (!files || !r.cloudRev || r.dirty)) out.push({uid:r.uid,sketch:r.sketch,projNo:r.projNo,owner:r.owner,status:r.status,updated:r.updated,tag:'على الجهاز ده بس',local:true,del:!r.cloudRev});
  const count=(k,v)=>v?out.filter(x=>String(x[k]).toUpperCase()===String(v).toUpperCase()).length:0;
  out.forEach(x=>{ x.twinS=count('sketch',x.sketch)>1; x.twinP=count('projNo',x.projNo)>1; });
  return out.sort((a,b)=>String(b.updated).localeCompare(String(a.updated)));
}
const localOnly=()=>{ const known=new Set((files||[]).map(f=>f.uid)); return Object.values(NQ.reg()).filter(r=>!r.cloudRev && !known.has(r.uid)); };
function listHTML(q){
  q=String(q||'').trim();
  const list=rows().filter(r=>!q || [r.sketch,r.projNo,r.owner,r.status,r.updated_name].join(' ').toUpperCase().includes(q.toUpperCase()));
  const twin=on=>on?' <em class="nq-tag warn" title="الرقم ده متسجّل لأكتر من مشروع">مكرر</em>':'';
  const gone=me&&me.manager?(files||[]).filter(f=>f.deleted):[];
  return (list.length?'<table class="nq-plist"><thead><tr><th>رقم الإسكتش</th><th>رقم المشروع</th><th>المالك</th><th>الحالة</th><th>آخر تعديل</th><th></th></tr></thead><tbody>'+
    list.map(r=>'<tr data-uid="'+esc(r.uid)+'"'+(r.uid===NQ.uid()?' class="cur"':'')+'><td'+(r.sketch?'':' class="none"')+'><bdi dir="ltr">'+esc(r.sketch||'—')+'</bdi>'+twin(r.twinS)+'</td><td'+(r.projNo?'':' class="none"')+'><bdi dir="ltr">'+esc(r.projNo||'—')+'</bdi>'+twin(r.twinP)+'</td><td>'+esc(r.owner||'—')+(r.tag?' <em class="nq-tag">'+r.tag+'</em>':'')+'</td><td'+(r.status?'':' class="none"')+'>'+(r.status?'<span class="nq-st">'+esc(r.status)+'</span>':'—')+'</td><td><bdi dir="ltr">'+NQ.time(r.updated)+'</bdi>'+(r.updated_name?'<small class="nq-by">'+esc(r.updated_name)+'</small>':'')+'</td>'+
      '<td class="act"><button type="button" class="nq-open">فتح</button>'+(r.del?'<button type="button" class="nq-del" aria-label="حذف '+esc(r.owner||r.sketch||'المشروع')+'">✕</button>':'')+'</td></tr>').join('')+'</tbody></table>'
    :'<div class="nq-empty">'+(q?'مفيش نتائج':files?'لسه مفيش مشاريع — أي مشروع بتكتب فيه بيظهر هنا للمكتب كله':'بيحمّل مشاريع المكتب…')+'</div>')+
    (gone.length?'<details class="nq-gone"><summary>المحذوف ('+gone.length+')</summary>'+gone.map(f=>'<div data-gone="'+esc(f.uid)+'"><span>'+esc(f.owner||'بدون اسم')+' · <bdi dir="ltr">'+esc(f.projNo||f.sketch||'—')+'</bdi> · حذفه '+esc(f.deleted_name)+'</span><button type="button" class="nq-restore">رجّعه</button></div>').join('')+'</details>':'');
}
function redraw(){
  NQ.drawLists(); NQ.resume();
  const n=files?localOnly().length:0;
  NQ.lists().forEach(({list})=>{
    let u=list.previousElementSibling;
    if(!u || !u.classList.contains('nq-upload')){ u=document.createElement('div'); u.className='nq-bar nq-upload'; list.before(u); u.onclick=e=>{ if(e.target.closest('button')) upload(); }; }
    if(uploading) return;
    u.hidden=!n; if(n) u.innerHTML='<span>'+(n===1?'مشروع واحد':n===2?'مشروعين':n+(n<11?' مشاريع':' مشروع'))+' على الجهاز ده بس، وزمايلك مش شايفينهم.</span><button type="button">ارفع مشاريع الجهاز ده</button>';
  });
}
let uploading=false;
async function upload(){
  const todo=localOnly().map(r=>r.uid); let ok=0, left=0;
  if(uploading) return; uploading=true;
  try{ await (busy||null); for(const uid of todo){ document.querySelectorAll('.nq-upload').forEach(u=>{ u.textContent='بيرفع '+(ok+left+1)+' من '+todo.length+'…'; }); const out=await push(uid); if(out.result==='saved'||out.result==='unchanged') ok++; else left++; } 
    NQ.toast('اترفع '+ok+' من '+todo.length+(left?' — '+left+' محتاج مراجعة':'')); }
  catch(e){ fail(e); NQ.toast('اترفع '+ok+' من '+todo.length+'. الباقي لسه على جهازك، جرّب تاني'); }
  uploading=false; try{ await refresh(); }catch(e){ fail(e); redraw(); }
}
async function remove(uid){
  const f=(files||[]).find(x=>x.uid===uid);
  if(!f){ if(confirm('المشروع ده على الجهاز ده بس. لو اتحذف مش هيرجع. تحذفه؟')){ NQ.drop(uid); redraw(); } return; }
  if(!confirm('حذف «'+(f.owner||f.sketch||'المشروع')+'» من قائمة المكتب كله؟ المدير يقدر يرجّعه.')) return;
  await change(uid,f.revision,false);
}
async function change(uid,revision,restore){
  try{ const out=await answered(client.rpc('nitaq_contracts_delete_v1',{p_uid:uid,p_expected:revision,p_restore:restore}));
    if(out.result==='conflict') NQ.toast('المشروع اتعدّل من شوية. راجعه وجرّب تاني');
    else if(!restore) NQ.drop(uid);
    if(!restore && out.result!=='conflict' && uid===NQ.uid()) return NQ.fresh();
    await refresh();
  }catch(e){ if(e instanceof Denied) NQ.toast('الحذف للي عمل المشروع أو المدير بس'); else { fail(e); NQ.toast('تعذر تنفيذ الطلب. جرّب تاني'); } }
}

/* ---------- البداية ---------- */
async function start(){
  try{ await refresh(); }
  catch(e){ if(e instanceof Offline || e.missing){ ungate(); fail(e); return; } fail(e); return; }
  ungate(); setState('ready'); docs(); await sync(); await sheet();
}
window.NQC={label,listHTML,open,remove,redraw,
  restore(uid){ const f=(files||[]).find(x=>x.uid===uid); if(f) change(uid,f.revision,true); },
  changed(){ clearTimeout(timer); timer=setTimeout(()=>{ if(me && String(NQ.projNo()).trim()!==docsFor) docs(); return sync(); },1200); },
  shown(){ redraw(); if(me && state==='ready') refresh().catch(fail); },
  latest(){ return files ? rows()[0]||null : undefined; }};
(async function(){
  const uid=NQ.uid(), rec=NQ.reg()[uid]; if(rec) revs[uid]=rec.cloudRev||null;
  try{ client=window.supabase.createClient(accountingCloudConfig.url,accountingCloudConfig.key,{auth:{storageKey:AUTH_KEY,persistSession:true,autoRefreshToken:true}}); }
  catch(e){ setState('error','تعذر تحميل الاتصال. الشغل بيتحفظ على الجهاز ده.'); return; }
  client.auth.onAuthStateChange((event,session)=>{ if(event==='SIGNED_IN' && session && el('nqGate')) setTimeout(start,0); });
  let session=null; try{ session=(await client.auth.getSession()).data.session; }catch(e){}
  if(session) await start(); else { setState('signedout'); gate(); }
  window.addEventListener('message',e=>{ if(e.origin===location.origin && e.source===window.parent && e.data && e.data.type==='nitaq-section-active' && e.data.section==='contracts'){ docsAt=0; if(me) docs(); sheet(); } });
  setInterval(()=>{ if(!me && client && !el('nqGate')) start(); else tick(); },30000);
  window.addEventListener('online',()=>me?tick():el('nqGate')||start());
  document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') tick(); });
})();
})();
