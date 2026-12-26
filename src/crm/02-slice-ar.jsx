const SLICE_AR={core:'العملاء والسجلات',inter:'سجل التواصل',audit:'سجل التعديلات'};

/* ============ 3.ب الربط السحابي (Supabase) ============
   نفس فلسفة nitaq ERP: جدول عام nitaq_crm_records(id, entity, data jsonb)
   + جدول بروفايلات nitaq_crm_profiles(id, auth_user_id, name, email, role, perms, active).
   الحماية الحقيقية بتتنفّذ عن طريق RLS على مستوى قاعدة البيانات — راجع ملف
   nitaq_crm_supabase_schema.sql. */
const DEFAULT_SB_CONFIG={
  url:'https://hihjleshocaazanwyqdu.supabase.co',
  key:'sb_publishable_9kNiWtyb5EYMDedkn9ec-g_AR5vzqCN'
};
const SB_CFG_KEY='nitaq_crm_sb_cfg';
function loadSbConfig(){
  try{const r=localStorage.getItem(SB_CFG_KEY); if(r){const v=JSON.parse(r); if(v&&v.url&&v.key) return v;}}catch(e){}
  return {...DEFAULT_SB_CONFIG};
}
function saveSbConfig(cfg){ try{localStorage.setItem(SB_CFG_KEY, JSON.stringify(cfg))}catch(e){} }

let _sbClient=null, _sbClientKey='';
function getSb(cfg){
  if(!window.supabase||!cfg||!cfg.url||!cfg.key) return null;
  const k=cfg.url+'|'+cfg.key;
  if(!_sbClient||_sbClientKey!==k){
    _sbClient=window.supabase.createClient(cfg.url, cfg.key, {auth:{persistSession:true,autoRefreshToken:true}});
    _sbClientKey=k;
  }
  return _sbClient;
}

/* entity ↔ مفتاح db */
const ENT2KEY={client:'clients',lead:'leads',inter:'inter',audit:'audit',task:'tasks'};
const KEY2ENT={clients:'client',leads:'lead',inter:'inter',audit:'audit',tasks:'task'};

/* تجميع صفوف السحابة (records + profiles) في كائن db متوافق مع باقي الشاشات */
function cloudRowsToDb(rows, profiles){
  const out={clients:[],leads:[],inter:[],audit:[],tasks:[],users:[],
    lookups:JSON.parse(JSON.stringify(DEFAULT_LOOKUPS)),projSeq:0,ui:{},v:4};
  (rows||[]).forEach(r=>{
    if(r.entity==='settings'){
      if(r.data&&r.data.lookups) out.lookups=r.data.lookups;
      if(r.data&&r.data.projSeq!=null) out.projSeq=r.data.projSeq;
      // Tasks are migrated to independent rows by the CRM safety migration.
      return;
    }
    const k=ENT2KEY[r.entity];
    if(k&&r.data) out[k].push(r.data);
  });
  out.users=(profiles||[]).map(p=>({id:p.id,name:p.name,email:p.email||'',authId:p.auth_user_id||'',
    role:p.role||'engineer',perms:p.perms||{...BASE_PERMS},active:p.active!==false}));
  return migrate(out);
}

async function crmReadTimeout(operation, milliseconds=30000){
  let timer;
  try{return await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('الاتصال بقاعدة CRM استغرق وقتًا طويلًا؛ أعد المحاولة بعد قليل.')),milliseconds);})]);}
  finally{clearTimeout(timer);}
}

async function crmApplyBatch(sb, changes, operation, insertOnly=false, expectedActor=null){
  // Retry only the explicit busy response: no transaction ran. Keep operation and payload immutable.
  const request={p_operation:operation,p_changes:changes.map(({entity,id,before,after})=>({entity,id,before,after})),p_insert_only:insertOnly};
  for(let attempt=0;attempt<4;attempt++){
    if(expectedActor){const identity=await sb.auth.getUser();if(identity.error||identity.data?.user?.id!==expectedActor)throw Error('تغير حساب الاتصال؛ احتفظ بتعديلاتك وادخل بالحساب الأصلي');}
    const {data,error}=await sb.rpc('nitaq_crm_apply_v2',request);
    if(error?.code==='PT503'&&attempt<3){
      await new Promise(resolve=>setTimeout(resolve,600*2**attempt+Math.floor(Math.random()*600)));
      continue;
    }
    if(error){
      const code=error.code;
      const message=code==='PGRST202'?'قاعدة CRM تحتاج تحديث الحفظ الآمن قبل التعديل':
        code==='PT409'||code==='40001'?'موظف آخر عدّل نفس السجل؛ نزّل تعديلاتك وراجع النسخة الحالية قبل إعادة التعديل':
        code==='PT503'||code==='PGRST003'?'الاتصال بقاعدة CRM مشغول؛ تعديلاتك محفوظة على الجهاز، أعد تأكيد الحفظ بعد قليل':error.message||'تعذر الحفظ المشترك';
      const failure=Error(message);failure.code=code;
      failure.definitive=/^(22|23)/.test(code||'')||['PT409','40001','42501','P0001'].includes(code);throw failure;
    }
    if(!data||!['saved','already_saved'].includes(data.result))throw Error('لم يتأكد الحفظ؛ أعد المحاولة بنفس الطلب');
    return data;
  }
}

/* دعوة موظف بإيميله — يترشّح ليتربط تلقائياً بأول تسجيل دخول بنفس الإيميل */
async function cloudInviteProfile(sb, name, email){
  try{
    const id=uid();
    const {error}=await sb.from('nitaq_crm_profiles')
      .insert({id, name, email:String(email||'').trim().toLowerCase(), role:'engineer', active:true});
    if(error){console.error('cloudInviteProfile',error); return {ok:false,error}}
    return {ok:true,id};
  }catch(e){console.error(e); return {ok:false,error:e}}
}

/* رفع كل البيانات المحلية للسحابة دفعة واحدة — أول مرة بعد الربط */
async function pushAllToCloud(sb, db, onProgress){
  try{
    const rows=[];
    for(const [key,entity] of [['clients','client'],['leads','lead'],['inter','inter']])for(const row of db[key]||[])rows.push({entity,id:row.id,before:null,after:row});
    for(let i=0;i<rows.length;i+=100){await crmApplyBatch(sb,rows.slice(i,i+100),crypto.randomUUID(),true);onProgress?.(Math.min(i+100,rows.length),rows.length);}
    return {ok:true,count:rows.length};
  }catch(error){return {ok:false,error};}
}

/* بيضيف أي مستخدم قديم مش موجود أصلاً في nitaq_crm_profiles — ومبيلمسش
   أي بروفايل موجود بالفعل (خصوصاً لو مربوط بحساب دخول حقيقي) */
/* دمج بروفايل قديم (من غير حساب دخول) بحساب دخول حقيقي بالفعل —
   البروفايل القديم بياخد auth_user_id بتاع الحساب الحقيقي، والبروفايل
   المكرر الجديد (اللي اتعمل تلقائياً وقت التسجيل) بيتشال. */
async function mergeLegacyProfile(sb, legacyId, realProfile){
  const {error}=await sb.rpc('nitaq_crm_merge_profile_v2',{p_legacy:legacyId,p_real:realProfile.id});
  return {ok:!error,error};
}

/* ============ 4. بيانات الشيت ============ */
/* [اسكتش, مشروع, تاريخ, اسم, تليفون, إمارة, منطقة, مصدر, من طرف, مسؤول, مهندس, وصف, رئيسي, فرعي, جدية, مطلوب, حالة, موعد قادم, آخر تواصل, ملاحظات, VIP] */
const RAW=[]; // Customer data is loaded from authenticated Supabase; no customer records are shipped.

function seed(){
  const users=[
    {id:'u1',name:'سيد', role:'owner',   pin:'',perms:{},active:true},
    {id:'u2',name:'احمد',role:'engineer',pin:'',perms:{...BASE_PERMS},active:true},
    {id:'u3',name:'مروة',role:'engineer',pin:'',perms:{...BASE_PERMS},active:true},
    {id:'u4',name:'عمر', role:'engineer',pin:'',perms:{...BASE_PERMS},active:true}
  ];
  const uid4=n=>{const u=users.find(x=>x.name===n);return u?u.id:''};
  const clients=[],leads=[],inter=[],byPhone={};
  RAW.forEach(r=>{
    const[sk,pr,date,name,phone,em,area,src,ref,owner,eng,desc,mt,st,gr,req,ws,next,last,note,vip]=r;
    const np=normPhone(phone);
    let c=byPhone[np];
    if(!c){c={id:uid(),name,phone:np,phoneRaw:String(phone),source:src,refBy:ref,vip:!!vip,notes:'',
      createdAt:date,createdBy:uid4(owner),updatedAt:date,updatedBy:uid4(owner)};
      clients.push(c);byPhone[np]=c}
    const L={id:uid(),clientId:c.id,sketchNo:String(sk),projectNo:pr?String(pr):'',desc,mainType:mt,subType:st,
      grade:gr,required:req,workst:ws,lossReason:'',ownerId:uid4(owner),engineerId:uid4(eng),
      emirate:em||'',area:area||'',
      nextDate:next||'',lastDate:last||'',deliverDate:'',notes:note,waGroup:'',createdAt:date,snoozed:0,
      gradeLog:[{g:gr,date}]};
    leads.push(L);
    if(last) inter.push({id:uid(),leadId:L.id,date:last,channel:'اتصال',outcome:'تم الرد',note:'آخر تواصل مرحّل من الشيت',byId:uid4(owner)});
  });
  const seq=Math.max(104,...leads.map(l=>parseInt(String(l.projectNo||''),10)).filter(v=>!isNaN(v)));
  return {clients,leads,inter,users,tasks:[],projSeq:seq,lookups:JSON.parse(JSON.stringify(DEFAULT_LOOKUPS)),v:6};
}

/* ============ التراجع وسجل التغييرات ============
   الطبقة 1: مكدّس تراجع في الذاكرة — Ctrl+Z وزرار «تراجع»
   الطبقة 2: سجل تغييرات محفوظ — كل خانة اتغيّرت: قيمتها قبل وبعد ومين ومتى
   الطبقة 3: استرجاع أي قيمة قديمة في أي وقت من السجل */

const FLD={snoozeReason:'سبب التأجيل',snoozed:'عدد التأجيلات',crmActivityLabel:'المعاينات والتصميم والإصدارات',
 sketchNo:'رقم الاسكتش', projectNo:'رقم المشروع', desc:'الوصف', mainType:'النوع الرئيسي',
 subType:'النوع الفرعي', grade:'الجدية', required:'المطلوب', workst:'الحالة',
 lossReason:'سبب عدم الفاعلية', ownerId:'المسؤول', engineerId:'المهندس',
 nextDate:'موعد المتابعة', lastDate:'آخر تواصل', deliverDate:'موعد التسليم', notes:'ملاحظات',
 snoozed:'مرات الترحيل',
 name:'الاسم', phone:'رقم التليفون', emirate:'الإمارة', area:'المنطقة', source:'مصدر العميل',
 refBy:'من طرف', partnerId:'معرّف جهة الإحالة', waGroup:'جروب الواتساب', vip:'عميل VIP', role:'الدور', pin:'الرقم السري', active:'مفعّل'
};
const LEAD_F=['snoozeReason','snoozed','crmActivityLabel','sketchNo','projectNo','desc','mainType','subType','grade','required','workst',
  'lossReason','ownerId','engineerId','nextDate','lastDate','deliverDate','notes','waGroup','emirate','area'];
const CLIENT_F=['name','phone','source','refBy','partnerId','vip'];
const USER_F=['name','role','pin','active'];
/* المهمة: عنوان + تفاصيل + المهندس المسند له + موعد التسليم + الحالة (Done؟) + تواريخ */
const TASK_F=['title','desc','engineerId','deliverDate','workst','doneAt','createdAt','createdBy'];

/* صياغة القيمة للعرض البشري */
function fldVal(db,f,v){
  if(v===''||v===null||v===undefined) return '(فاضي)';
  if(f==='ownerId'||f==='engineerId') return uName(db,v)||'(محذوف)';
  if(f==='grade')  return gradeOf(v).l;
  if(f==='vip'||f==='active') return v?'نعم':'لا';
  if(f==='phone')  return phoneOut(v);
  if(f==='waGroup')return isGroup(v)?'رابط مربوط':'(فاضي)';
  if(f==='pin')    return v?'••••':'(بدون)';
  if(/Date$/.test(f)) return fmt(v);
  return String(v);
}
/* اسم السجل عشان السطر يبقى مفهوم لوحده */
function entLabel(db,t,id){
  if(t==='lead'){
    const l=lIdx(db).get(id); if(!l) return 'سجل محذوف';
    const c=cIdx(db).get(l.clientId)||{};
    return (c.name||'—')+' · '+(l.projectNo?'مشروع '+l.projectNo:'اسكتش '+l.sketchNo);
  }
  if(t==='client'){const c=cIdx(db).get(id);return c?c.name:'عميل محذوف'}
  if(t==='user'){const u=uIdx(db).get(id);return u?u.name:'مستخدم محذوف'}
  return '—';
}

/* مقارنة نسختين وإخراج التغييرات على مستوى الخانة */
function diffDb(a,b){
  const out=[];
  const scan=(t,fields,A,B)=>{
    const ma={}; (A||[]).forEach(x=>ma[x.id]=x);
    const mb={}; (B||[]).forEach(x=>mb[x.id]=x);
    (B||[]).forEach(x=>{
      const p=ma[x.id];
      if(!p){out.push({t,rid:x.id,f:'__new',from:'',to:''});return}
      fields.forEach(f=>{
        const u=p[f]===undefined?'':p[f], v=x[f]===undefined?'':x[f];
        if(String(u)!==String(v)) out.push({t,rid:x.id,f,from:u,to:v});
      });
    });
    (A||[]).forEach(x=>{if(!mb[x.id]) out.push({t,rid:x.id,f:'__del',from:JSON.stringify(x),to:''})});
  };
  scan('lead',LEAD_F,a.leads,b.leads);
  scan('client',CLIENT_F,a.clients,b.clients);
  scan('user',USER_F,a.users,b.users);
  scan('task',TASK_F,a.tasks,b.tasks);
  return out;
}

const AUDIT_MAX=1500;   /* أقصى عدد سطور محفوظة */
const UNDO_MAX=5;      /* أقصى عدد خطوات تراجع في الجلسة */

/* ============ عناصر مشتركة ============ */
const Tag=({c,children})=>React.createElement('span',{className:'tag '+c},children);
const Kpi=({v,l,k,onClick,sub})=>(
  <div className={'kpi '+(k||'')+(onClick?' click':'')} onClick={onClick}>
    <div className="v">{v}</div><div className="l">{l}</div>
    {sub&&<div className="l" style={{fontSize:10,opacity:.75}}>{sub}</div>}
  </div>);
const Field=({label,req,hint,children})=>(
  <div className="f"><label className={req?'req':''}>{label}</label>{children}
    {hint&&<div className="hint" style={{marginTop:4}}>{hint}</div>}</div>);
const Sel=({v,on,opts,ph='—',disabled})=>(
  <select className="in" value={v||''} disabled={disabled} onChange={e=>on(e.target.value)}>
    <option value="">{ph}</option>
    {opts.map(o=>typeof o==='string'
      ?<option key={o} value={o}>{dsp(o)}</option>
      :<option key={o.id} value={o.id}>{dsp(o.l)}</option>)}
  </select>);
const Bars=({rows})=>{
  const max=Math.max(1,...rows.map(r=>r[1]));
  return <div className="bars">{rows.map(([n,v])=>(
    <div className="b" key={n}>
      <div className="n">{dsp(n)}</div>
      <div className="tr"><div className="fl" style={{width:(v/max*100)+'%'}}/></div>
      <div className="v">{v}</div>
    </div>))}</div>;
};

/* لافتة ربط الجروبات — بتظهر في متابعة اليوم ولوحة التحكم لحد ما تخلص */
const GroupCta=({leads,go})=>{
  const n=leads.filter(l=>!isGroup(l.waGroup)).length;
  if(!n) return null;
  return <div className="cta cta-compact">
    <div className="tx">زرار «واتساب» بيفتح جروب الاسكتش — بس لازم تربط جروب كل اسكتش مرة واحدة.
      لسه <b>{n}</b> اسكتش من <b>{leads.length}</b> مش مربوط.</div>
    <button className="btn gold" onClick={()=>go('groups')}>اربط الجروبات دلوقتي</button>
  </div>;
};

/* ============ لوحة التحكم ============ */
function Dashboard({db,go,me,all,open}){
  const leads=db.leads;
  /* حساب واحد لكل سجل (المتابعة · الركود · العميل) يتعاد استخدامه في كل الأقسام */
  const M=useMemo(()=>{
    const ci=cIdx(db), used=new Set();
    const fuA=[], igA=[], cA=[];
    for(const l of leads){ fuA.push(followUp(l)); igA.push(inGrade(l));
      const c=ci.get(l.clientId)||{}; cA.push(c); if(c.id)used.add(c.id); }
    return {fuA,igA,cA,clients:db.clients.filter(c=>used.has(c.id))};
  },[leads,db.clients]);
  const clients=M.clients;
  const fu=M.fuA;
  const g=id=>leads.filter(l=>l.grade===id).length;
  const late=fu.filter(f=>f.k==='late').length, tod=fu.filter(f=>f.k==='today').length;
  const noDate=leads.filter((l,i)=>fu[i].k==='none').length;
  const stale=leads.reduce((n,l,i)=>n+((gradeOf(l.grade).live&&M.igA[i].stale)?1:0),0);
  const uidset=new Set(((all||db).users||[]).map(u=>u.id));
  const orphan=leads.filter(l=>(l.ownerId&&!uidset.has(l.ownerId))||(l.engineerId&&!uidset.has(l.engineerId))).length;
  const proj=g('proj'), dead=g('dead'), closed=proj+dead;
  /* تمريرة واحدة على كل السجلات تبني إحصاءات كل المهندسين */
  const ENG=useMemo(()=>{
    const m=new Map();
    if(!all) return m;
    const get=id=>{let v=m.get(id);if(!v){v={liv:0,lt:0,td:0,st:0,pr:0,dd:0};m.set(id,v)}return v};
    for(const l of all.leads){
      const f=followUp(l), g=inGrade(l), live=gradeOf(l.grade).live;
      const ids=l.ownerId===l.engineerId?[l.ownerId]:[l.ownerId,l.engineerId];
      for(const id of ids){ if(!id)continue; const v=get(id);
        if(live){v.liv++; if(f.k==='late')v.lt++; if(f.k==='today')v.td++; if(g.stale)v.st++;}
        if(l.grade==='proj')v.pr++; if(l.grade==='dead')v.dd++; }
    }
    return m;
  },[all&&all.leads]);

  const projNums=new Set(leads.filter(l=>String(l.projectNo||'').trim()).map(l=>String(l.projectNo).trim())).size;
  const rate=closed?Math.round(proj/closed*100):0;
  const mx=Math.max(1,...GRADES.map(x=>g(x.id)));
  /* بدون clients.find جوه الحلقة — العميل متحسب مسبقاً لكل سجل */
  const group=f=>{const m={};leads.forEach((l,i)=>{
      const k=f(l,M.cA[i])||'غير محدد';m[k]=(m[k]||0)+1});
    return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,7)};

  return <div className="wrap">
    {open&&<CrmLens db={db} open={open}/>}<div className="kpis" style={{marginBottom:16}}>
      <Kpi v={leads.length} l="إجمالي السجلات" sub={clients.length+' عميل'} onClick={()=>go('records')}/>
      <Kpi v={projNums||proj} l="مشاريع موقّعة" k="g"
        sub={projNums&&projNums!==proj?proj+' سجل':''}/>
      <Kpi v={leads.filter(l=>gradeOf(l.grade).live).length} l="اسكتشات نشطة" k="b"/>
      <Kpi v={g('vimp')} l="هام جدا — على التوقيع" k="r"/>
      <Kpi v={late} l="متأخر التواصل" k="r" onClick={()=>go('today')}/>
      <Kpi v={tod} l="تواصل اليوم" k="a" onClick={()=>go('today')}/>
    </div>

    {(noDate>0||stale>0||orphan>0)&&<div className="warn" style={{marginBottom:16}}>
      {noDate>0&&<div>◆ <b>{noDate}</b> سجل نشط <b>بدون موعد تواصل</b> — المتابعة الآلية معطّلة عليه تماماً.</div>}
      {stale>0&&<div>◆ <b>{stale}</b> سجل راكد فوق الحد المسموح لدرجته — محتاج قرار.</div>}
      {orphan>0&&<div>◆ <b>{orphan}</b> سجل مسؤوله أو مهندسه مش موجود في المستخدمين — مش ظاهر لأي مهندس.</div>}
    </div>}
    <GroupCta leads={leads} go={go}/>

    <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))'}}>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>سلّم الجدية — من أول اتصال للتوقيع</h3></div>
        <div className="funnel">
          {GRADES.map(x=>(
            <div className={'fr '+(x.id==='proj'?'win':x.id==='dead'?'lost':'')} key={x.id} title={x.d}>
              <div className="nm">{x.l}</div>
              <div className="bar"><div className="fill" style={{width:(g(x.id)/mx*100)+'%'}}/></div>
              <div className="c">{g(x.id)}</div></div>))}
          <div className="conv">
            <div className="big">{closed?rate+"%":"—"}</div>
            <div className="tx">نسبة التحويل من المحسوم<br/>
              من كل السجلات {leads.length?Math.round(proj*1000/leads.length)/10+'%':'—'}<br/>
              على <b>{closed}</b> سجل خرج من السلّم ({proj} موقّع / {dead} غير فعال)</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-h"><span className="dot"/><h3>مصدر العميل</h3></div>
        <div style={{padding:16}}><Bars rows={group((l,c)=>c.source)}/></div></div>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>من طرف — قناة الإحالة الحقيقية</h3></div>
        <div style={{padding:16}}><Bars rows={group((l,c)=>c.refBy||'بدون إحالة')}/></div></div>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>المسؤول</h3></div>
        <div style={{padding:16}}><Bars rows={group(l=>uName(db,l.ownerId))}/></div></div>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>المنطقة</h3></div>
        <div style={{padding:16}}><Bars rows={group((l,c)=>l.area||l.emirate)}/></div></div>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>المطلوب حالياً</h3></div>
        <div style={{padding:16}}><Bars rows={REQUIRED.map(r=>[r,leads.filter(l=>l.required===r&&gradeOf(l.grade).live).length])}/></div></div>
      <div className="card">
        <div className="card-h"><span className="dot"/><h3>حالة التصميم</h3></div>
        <div style={{padding:16}}><Bars rows={WORKST.map(w=>[w,leads.filter(l=>l.workst===w).length])}/></div></div>
    </div>

    {me.role==='owner'&&all&&<div className="card" style={{marginTop:14}}>
      <div className="card-h"><span className="dot"/><h3>أداء المهندسين — حِمل كل واحد ومتأخراته</h3></div>
      <div className="scroll"><table>
        <thead><tr><th>المهندس</th><th>نشط</th><th>متأخر</th><th>اليوم</th><th>راكد</th><th>موقّع</th><th>غير فعال</th><th>التحويل</th></tr></thead>
        <tbody>{(all.users||[]).filter(u=>u.active!==false).map(u=>{
          const v=ENG.get(u.id)||{liv:0,lt:0,td:0,st:0,pr:0,dd:0};
          const liv={length:v.liv}, lt=v.lt, td=v.td, st=v.st, pr=v.pr, dd=v.dd;
          const cl=pr+dd;
          return <tr key={u.id}>
            <td><b>{u.name}</b> {u.role==='owner'&&<Tag c="t-gold">مالك</Tag>}</td>
            <td className="num">{liv.length}</td>
            <td>{lt?<Tag c="t-red">{lt}</Tag>:<span className="hint">0</span>}</td>
            <td>{td?<Tag c="t-amber">{td}</Tag>:<span className="hint">0</span>}</td>
            <td>{st?<Tag c="t-amber">{st}</Tag>:<span className="hint">0</span>}</td>
            <td className="num">{pr}</td><td className="num">{dd}</td>
            <td>{cl?<Tag c={pr/cl>=.5?'t-green':pr/cl>0?'t-amber':'t-red'}>{Math.round(pr/cl*100)}%</Tag>:<span className="hint">لسه</span>}</td>
          </tr>})}</tbody>
      </table></div>
      <div className="hint" style={{padding:'10px 14px'}}>
        لو مهندس عنده متأخرات كتير مع حِمل عالي، المشكلة توزيع مش أداء. وزّع من عمود «المسؤول» في سجل العملاء.
      </div>
    </div>}
  </div>;
}

/* ============ شاشة المهام — مهام المهندسين المستقلة (المدير بيضيف/يعدّل) ============ */
function Tasks({db,available,me,addTask,patchTask,delTask,taskDone,taskReopen,toast}){
  const isOwner=me.role==='owner';
  const canCreateTask=can(me,'taskCreate');
  const umap=useMemo(()=>uIdx(db),[db.users]);
  const engs=useMemo(()=>(db.users||[]).filter(u=>u.active!==false),[db.users]);
  const [tab,setTab]=useState('open');          /* open | done */
  const [form,setForm]=useState({title:'',engineerId:'',deliverDate:'',desc:''});
  const [edit,setEdit]=useState(null);          /* id بتاع المهمة اللي بتتعدّل */

  const [visitId,setVisitId]=useState('')
  const [visitOnly,setVisitOnly]=useState(false)
  const all=(db.tasks||[]).filter(t=>!visitOnly||t.title?.startsWith('معاينة · '));
  const open=all.filter(t=>t.workst!=='Done');
  const doneL=all.filter(t=>t.workst==='Done');
  const sortOpen=[...open].sort((a,b)=>{
    const da=a.deliverDate?diffDays(todayISO(),a.deliverDate):-9999;
    const dbb=b.deliverDate?diffDays(todayISO(),b.deliverDate):-9999;
    return dbb-da;
  });
  const sortDone=[...doneL].sort((a,b)=>String(b.doneAt||'').localeCompare(String(a.doneAt||'')));
  const list=tab==='open'?sortOpen:sortDone;

  const submit=()=>{
    if(!form.title.trim()) return toast('اكتب عنوان المهمة');
    if(!form.engineerId)   return toast('اختر المهندس');
    const lead=available.find(x=>String(x.id)===visitId&&x.workst!=='Done')
    if(visitId&&(!lead||!lead.sketchNo||!form.deliverDate))return toast('حدد الاسكتش وموعد المعاينة')
    const draft=lead?{...form,title:'معاينة · '+lead.sketchNo+' · '+form.title,desc:form.desc}:form
    if(!addTask(draft))return
    setVisitId('')
    setForm({title:'',engineerId:'',deliverDate:'',desc:''});
  };

  return <div className="wrap">
    <label><input type="checkbox" checked={visitOnly} onChange={e=>setVisitOnly(e.target.checked)}/> المعاينات فقط</label>
    {canCreateTask&&<div className="card" style={{padding:16,marginBottom:18}}>
      <div className="card-h"><span className="dot"/><h3>مهمة جديدة</h3></div>
      <label>ارتباط المعاينة <select className="in" value={visitId} onChange={e=>setVisitId(e.target.value)}>
       <option value="">مهمة عادية</option>{available.filter(l=>l.workst!=='Done').map(l=><option key={l.id} value={l.id}>اسكتش {l.sketchNo} · {l.area}</option>)}</select></label>
      <div className="tform">
        <input className="in" style={{flex:'2 1 220px'}} placeholder="عنوان المهمة"
          value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))}/>
        <select className="in" style={{flex:'1 1 150px'}}
          value={form.engineerId} onChange={e=>setForm(f=>({...f,engineerId:e.target.value}))}>
          <option value="">المهندس…</option>
          {engs.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input className="in" type="date" style={{flex:'1 1 150px'}}
          value={form.deliverDate} onChange={e=>setForm(f=>({...f,deliverDate:e.target.value}))}/>
        <input className="in" style={{flex:'2 1 220px'}} placeholder="تفاصيل (اختياري)"
          value={form.desc} onChange={e=>setForm(f=>({...f,desc:e.target.value}))}/>
        <button className="btn gold" onClick={submit}>إضافة</button>
      </div>
    </div>}

    <div className="secbar" style={{cursor:'default'}}>
      <span className="dot"/>
      <h3 style={{cursor:'pointer',opacity:tab==='open'?1:.5}} onClick={()=>setTab('open')}>
        قيد التنفيذ <span className="num">({open.length})</span></h3>
      <span style={{width:14}}/>
      <h3 style={{cursor:'pointer',opacity:tab==='done'?1:.5}} onClick={()=>setTab('done')}>
        منجزة <span className="num">({doneL.length})</span></h3>
    </div>

    {list.length===0
      ? <div className="card empty"><div className="big">✦</div>
          <b style={{fontSize:15}}>{tab==='open'?'مفيش مهام قيد التنفيذ':'مفيش مهام منجزة'}</b></div>
      : <div className="fcards">
          {list.map(t=>{
            const st=taskState(t);
            const eng=(umap.get(t.engineerId)||{}).name||'—';
            const isEd=edit===t.id;
            if(isEd) return <div key={t.id} className="fc">
              <div className="tform" style={{flexDirection:'column',alignItems:'stretch'}}>
                <input className="in" value={t.title} onChange={e=>patchTask(t.id,{title:e.target.value})} placeholder="عنوان المهمة"/>
                <select className="in" value={t.engineerId||''} onChange={e=>patchTask(t.id,{engineerId:e.target.value})}>
                  <option value="">المهندس…</option>
                  {engs.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <input className="in" type="date" value={t.deliverDate||''} onChange={e=>patchTask(t.id,{deliverDate:e.target.value})}/>
                <textarea className="in" value={t.desc||''} onChange={e=>patchTask(t.id,{desc:e.target.value})} placeholder="تفاصيل"/>
                <div className="acts">
                  <button className="btn sm gold" onClick={()=>setEdit(null)}>تم</button>
                  <button className="btn sm ghost" onClick={()=>{if(confirm('حذف المهمة نهائياً؟')){delTask(t.id);setEdit(null)}}}>حذف</button>
                </div>
              </div></div>;
            return <div key={t.id} className={'fc '+(st.k==='late'?'late':st.k==='today'?'today':'')}>
              <div className="chips">
                <Tag c={st.c}>{st.l}</Tag>
                <Tag c="t-gray">م/{eng}</Tag>
                {t.deliverDate&&<Tag c="t-gray">{fmt(t.deliverDate)}</Tag>}
              </div>
              <div className="nm">{t.title||'—'}</div>
              {t.desc&&<div className="note">{t.desc}</div>}
              {t.workst==='Done'&&t.doneAt&&<div className="meta">اتسلّمت في {fmt(t.doneAt)}</div>}
              <div className="acts">
                {t.workst!=='Done'
                  ? <button className="btn sm gold" onClick={()=>taskDone(t)}>تم التسليم</button>
                  : (isOwner&&<button className="btn sm ghost" onClick={()=>taskReopen(t)}>إعادة فتح</button>)}
                {isOwner&&t.workst!=='Done'&&<button className="btn sm ghost" onClick={()=>setEdit(t.id)}>تعديل</button>}
                {isOwner&&<button className="btn sm ghost" onClick={()=>{if(confirm('حذف المهمة نهائياً؟'))delTask(t.id)}}>حذف</button>}
              </div>
            </div>;
          })}
        </div>}
  </div>;
}

/* ============ يومي — مهام المهندس نفسه ============ */
/* كارت المهمة — مكوّن مستقل على مستوى الملف عشان React يعيد استخدامه
   بدل ما يفكّه ويركّبه من جديد مع كل رسمة */
function TaskCard({l,f,s,c,kind,me,uname,open,logCall,done,snooze}){
  const T=todayISO();
  const isD=kind==='deliv';
  const dd=isD?diffDays(T,l.deliverDate):0;
  const g=isGroup(l.waGroup)?l.waGroup:'';
  return <div className={'fc '+(isD?(dd>=0?'late':'today'):f.k)}>
    <div className="chips">
      {isD
        ? <Tag c={dd>0?'t-red':dd===0?'t-amber':'t-blue'}>
            تسليم {dd>0?'متأخر '+dd+' يوم':dd===0?'النهاردة':'بعد '+(-dd)+' يوم'}</Tag>
        : <Tag c={f.c}>{f.l}</Tag>}
      <Tag c={gradeOf(l.grade).c}>{gradeOf(l.grade).l}</Tag>
      <Tag c="t-gray">{dsp(l.required)||'—'}</Tag>
      {!isD&&s.stale&&<Tag c="t-amber">راكد {s.days} يوم</Tag>}
      {l.snoozed>0&&<Tag c={l.snoozed>=3?"t-red":"t-gray"}>اترحّل {l.snoozed} مرات</Tag>}
    </div>
    <div className="nm">{c.name}</div>
    <div className="meta">
      <span className="num">{recType(l)==='مشروع'?'مشروع '+l.projectNo:'اسكتش '+l.sketchNo}</span>
      {' · '}{l.subType||'—'}{l.engineerId&&l.engineerId!==me.id?' · م/'+uname:''}
    </div>
    {l.notes&&<div className="note">{l.notes}</div>}
    <div className="acts">
      <button className="btn sm gold" onClick={()=>done(l,isD)}>{isD?'تم التسليم':'تم'}</button>
      <select className="ed" style={{width:'auto',minWidth:96,border:'1px solid var(--line)',background:'#fff'}}
        value="" onChange={e=>{if(e.target.value){snooze(l,+e.target.value);e.target.value=''}}}>
        <option value="">ترحيل…</option>
        <option value="1">بكرة</option><option value="3">بعد ٣ أيام</option>
        <option value="7">أسبوع</option><option value="14">أسبوعين</option><option value="30">شهر</option>
      </select>
      <button className="btn sm ghost" onClick={()=>logCall(l)}>تواصل</button>
      <a className={'btn sm '+(g?'wa':'ghost')} target="_blank" rel="noopener"
         href={g||waLink(c.phone)}>واتساب</a>
      <button className="btn sm ghost" onClick={()=>open(l)}>ملف</button>
    </div>
  </div>;
}

const DSEC=[
 {id:'late', l:'متأخر',     kind:'late',  hint:'دي أول حاجة تتعمل النهاردة — كل يوم تأخير بيقلّل فرصة التوقيع.'},
 {id:'now',  l:'اليوم',     kind:'today', hint:'المواعيد المستحقة النهاردة بالظبط.'},
 {id:'deliv',l:'التسليمات', kind:'deliv', hint:'مواعيد تسليم مستحقة أو خلال أسبوع. «تم التسليم» بيقفل حالة التصميم على Done.'},
 {id:'foll', l:'المتابعة',  kind:'foll',  hint:'قادم خلال أسبوع، أو راكد، أو من غير موعد أصلاً.'}
];
const STEP=20;

function Daily({db,me,open,logCall,done,snooze,go,onPrint,taskDone}){
  /* الأقسام بتتحسب مرة واحدة وتتعاد لحد ما السجلات أو المستخدم يتغيّروا */
  const B=useMemo(()=>taskBuckets(db,l=>isMine(me,l)&&l.workst!=='Done'),[db.leads,db.clients,me]);
  const umap=useMemo(()=>uIdx(db),[db.users]);
  const noGrp=useMemo(()=>db.leads.reduce((n,l)=>n+(isGroup(l.waGroup)?0:1),0),[db.leads]);
  const total=B.late.length+B.now.length+B.deliv.length+B.foll.length;
  /* مهام المهندس نفسه — مسندة ليه ولسه مش منجزة، الأقرب/الأكثر تأخيراً الأول */
  const myTasks=useMemo(()=>(db.tasks||[])
    .filter(t=>t.workst!=='Done'&&(me.role==='owner'||t.engineerId===me.id))
    .sort((a,b)=>{
      const da=a.deliverDate?diffDays(todayISO(),a.deliverDate):-9999;
      const dbb=b.deliverDate?diffDays(todayISO(),b.deliverDate):-9999;
      return dbb-da;
    }),[db.tasks,me]);

  const [shut,setShut]=useState({});                 /* الأقسام المقفولة */
  const [lim,setLim]=useState({late:STEP,now:STEP,deliv:STEP,foll:STEP});

  const [staff,person]=useState('');
  const [section,choose]=useState('all'),[query,search]=useState('');
  const pref='nitaq.daily.layout.'+me.id;
  const [cards,layout]=useState(()=>{try{return localStorage.getItem(pref)==='cards'}catch{return false}});
  const toggle=value=>{layout(value);try{localStorage.setItem(pref,value?'cards':'rows')}catch{}};
  const matches=(...parts)=>officeFind(parts.join(' ')).includes(officeFind(query));
  const dailyGroups=[...DSEC,...[['missing','بدون موعد',x=>x.f.k==='none'],['idle','راكد',x=>x.s.stale&&gradeOf(x.l.grade).live],['week','الأسبوع القادم',x=>(x.f.k==='next'&&-x.f.days<=7)||(x.l.deliverDate>todayISO()&&x.l.deliverDate<=addDays(todayISO(),7)&&x.l.workst!=='جاهز')]].map(([id,l,test])=>({id,l,test,kind:'next'}))];
  const lists=dailyGroups.map(sc=>({...sc,items:(sc.test?Object.values(B).flat().filter(sc.test):B[sc.id]).filter(({c,l})=>(!staff||l.engineerId===staff)&&matches(c.name,l.sketchNo,l.projectNo,l.notes,umap.get(l.engineerId)?.name))}));
  const tasks=myTasks.filter(t=>(!staff||t.engineerId===staff)&&matches(t.title,t.desc,umap.get(t.engineerId)?.name));
  const count=lists.filter(x=>!x.test).reduce((n,x)=>n+x.items.length,tasks.length);
  const tabs=[['all','الكل',count],...lists.map(x=>[x.id,x.l,x.items.length]),['tasks','المهام',tasks.length]];
  const empty=!tabs.find(t=>t[0]===section)?.[2];
  return <div className={'wrap daily '+(cards?'tiles':'rows')}>
    <div className="dayTools">
      <input type="search" aria-label="بحث في يومي" placeholder="اسم العميل، رقم الاسكتش أو المشروع، المهندس أو الملاحظات" value={query} onChange={e=>search(e.target.value)}/>
      {can(me,'seeAll')&&<select aria-label="مهندس المتابعة" className="in" value={staff} onChange={e=>person(e.target.value)}><option value="">كل المهندسين</option>{db.users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select>}<div className="dayLayout">{['صفوف','كروت'].map((label,i)=><button key={label} aria-pressed={cards===!!i} onClick={()=>toggle(!!i)}>{label}</button>)}</div>
      <button className="btn ghost sm" onClick={onPrint}>طباعة مهام اليوم كاملة</button>
    </div>
    <div className="dayTabs">{tabs.map(([id,label,n])=><button key={id} aria-pressed={id===section} onClick={()=>{choose(id);setShut({})}}>{label} <b>{n}</b></button>)}</div>
    {empty&&!!(total+myTasks.length)&&<div className="card empty">لا توجد نتائج في هذا القسم <button className="btn ghost" onClick={()=>{search('');person('');choose('all');setShut({})}}>عرض الكل</button></div>}
    {noGrp>0&&can(me,'groups')&&<details className="cta cta-compact"><summary>{noGrp} سجل يحتاج ربط جروب واتساب</summary>
      <div className="tx"><b>{noGrp}</b> اسكتش من <b>{db.leads.length}</b> لسه مش مربوط بجروب الواتساب بتاعه.
        اربطهم مرة واحدة، وبعدها زرار «واتساب» هيفتح الجروب على طول.</div>
      <button className="btn gold" onClick={()=>go('groups')}>افتح شاشة ربط الجروبات</button>
    </details>}

    {(section==='all'||section==='tasks')&&tasks.length>0&&<div style={{marginBottom:22}}>
      <div className="secbar" style={{cursor:'default'}}>
        <span className="dot"/>
        <h3>{me.role==='owner'?'المهام':'مهامي'} <span className="num">({tasks.length})</span></h3>
      </div>
      <div className="hint" style={{marginBottom:10}}>
        {me.role==='owner'?'كل مهام المهندسين المفتوحة — «تم التسليم» بيقفل المهمة.':'مهام مسندة ليك من الإدارة — «تم التسليم» بيقفل المهمة.'}</div>
      <div className="fcards">
        {tasks.map(t=>{
          const st=taskState(t);
          const eng=(umap.get(t.engineerId)||{}).name||'—';
          return <div key={t.id} className={'fc '+(st.k==='late'?'late':st.k==='today'?'today':'')}>
            <div className="chips">
              <Tag c={st.c}>{st.l}</Tag>
              {me.role==='owner'&&<Tag c="t-gray">م/{eng}</Tag>}
              {t.deliverDate&&<Tag c="t-gray">{fmt(t.deliverDate)}</Tag>}
            </div>
            <div className="nm">{t.title||'—'}</div>
            {t.desc&&<div className="note">{t.desc}</div>}
            <div className="acts">
              <button className="btn sm gold" onClick={()=>taskDone(t)}>تم التسليم</button>
            </div>
          </div>;
        })}
      </div>
    </div>}

    {total===0
      ? (myTasks.length===0&&<div className="card empty"><div className="big">✦</div>
          <b style={{fontSize:15}}>مفيش مهام مستحقة عليك النهاردة</b>
          <div className="hint" style={{marginTop:6}}>
            {me.role==='owner'?'كل المواعيد قدّام ومفيش سجل راكد.':'شغلك نضيف. لو محتاج تشوف سجلات تانية اطلب الصلاحية من المالك.'}
          </div></div>)
      : lists.filter(sc=>section==='all'?!sc.test:section===sc.id).map(sc=>{
          const items=sc.items;
          if(!items.length) return null;
          const isOpen=!shut[sc.id];
          const n=Math.min(lim[sc.id]||STEP,items.length);
          return <div key={sc.id}>
            <div className="secbar" tabIndex={0} role="button" aria-expanded={isOpen} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click()}}} onClick={()=>setShut(o=>({...o,[sc.id]:!o[sc.id]}))}>
              <span className="dot"/>
              <h3>{sc.l} <span className="num">({items.length})</span></h3>
              <span className="grow"/>
              <span className="chev">{isOpen?'▾':'▸'}</span>
            </div>
            {isOpen&&<>
              {cards&&<div className="hint" style={{marginBottom:10}}>{sc.hint}</div>}
              <div className="fcards" style={{marginBottom:n<items.length?12:22}}>
                {items.slice(0,n).map(x=>
                  <TaskCard key={x.l.id} {...x} kind={sc.id==='week'&&x.l.deliverDate>todayISO()&&x.l.deliverDate<=addDays(todayISO(),7)&&x.l.workst!=='جاهز'?'deliv':sc.kind} me={me}
                    uname={(umap.get(x.l.engineerId)||{}).name||''}
                    open={open} logCall={logCall} done={done} snooze={snooze}/>)}
              </div>
              {n<items.length&&<div className="moreb">
                <button className="btn ghost sm"
                  onClick={()=>setLim(o=>({...o,[sc.id]:(o[sc.id]||STEP)+STEP}))}>
                  تحميل المزيد — فاضل <span className="num">{items.length-n}</span>
                </button>
              </div>}
            </>}
          </div>;
        })}
  </div>;
}

/* ============ سجل العملاء — أعمدة قابلة للإظهار/الإخفاء + تعديل مباشر ============ */
const EdSel=({v,on,opts,cls='',ph='—'})=>(
  <select className={'ed '+cls} value={v||''} onChange={e=>on(e.target.value)} onClick={e=>e.stopPropagation()}>
    <option value="">{ph}</option>
    {opts.map(o=>typeof o==='string'
      ?<option key={o} value={o}>{dsp(o)}</option>
      :<option key={o.id} value={o.id} disabled={!!o.d}>{dsp(o.l)}</option>)}
  </select>);
/* لو القيمة المخزّنة اتشالت من القوائم، نضيفها للعرض عشان القيمة ما تختفيش من الشاشة */
const withVal=(opts,v)=>{
  const t=String(v==null?'':v); if(!t) return opts;
  const has=opts.some(o=>String(typeof o==='string'?o:o.id)===t);
  if(has) return opts;
  return typeof opts[0]==='object'
    ? [...opts,{id:t,l:'(محذوف)'}]
    : [...opts,t];
};
const EdTxt=({v,on,cls='',ph='',k})=>(
  <input key={k} className={'ed '+cls} defaultValue={v||''} placeholder={ph} title={v||''}
    onClick={e=>e.stopPropagation()}
    onBlur={e=>{if(e.target.value!==(v||''))on(e.target.value)}}
    onKeyDown={e=>{if(e.key==='Enter')e.target.blur()}}/>);
/* زي EdTxt بس بتتمدّد رأسياً عشان النص الطويل (وصف/ملاحظات) يبان كامل من غير ما يتقطع */
const EdArea=({v,on,cls='',ph='',k})=>{
  const grow=el=>{ if(el){ el.style.height='auto'; el.style.height=el.scrollHeight+'px'; } };
  return <textarea key={k} ref={grow} rows={1} className={'ed area '+cls} defaultValue={v||''} placeholder={ph} title={v||''}
    onClick={e=>e.stopPropagation()}
    onFocus={e=>grow(e.target)} onInput={e=>grow(e.target)}
    onBlur={e=>{if(e.target.value!==(v||''))on(e.target.value)}}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.target.blur()}}}/>;
};
const EdDate=({v,on})=>(
  <input type="date" className="ed dt" value={v||''} onClick={e=>e.stopPropagation()} onChange={e=>on(e.target.value)}/>);

/* تعريف كل الأعمدة المتاحة — الثابتة مش بتتخفي */
const COLS=[
 {id:'name',   l:'الاسم',          fixed:true},
 {id:'proj',   l:'مشروع'},
 {id:'sk',     l:'اسكتش'},
 {id:'phone',  l:'رقم التليفون'},
 {id:'group',  l:'جروب الواتساب'},
 {id:'grade',  l:'الجدية'},
 {id:'work',   l:'الحالة'},
 {id:'req',    l:'المطلوب'},
 {id:'follow', l:'المتابعة'},
 {id:'owner',  l:'المسؤول'},
 {id:'eng',    l:'المهندس'},
 {id:'stale',  l:'في الدرجة'},
 {id:'main',   l:'النوع الرئيسي'},
 {id:'type',   l:'النوع الفرعي'},
 {id:'desc',   l:'الوصف'},
 {id:'emirate',l:'الإمارة'},
 {id:'area',   l:'المنطقة'},
 {id:'source', l:'مصدر العميل'},
 {id:'refBy',  l:'من طرف'},
 {id:'last',   l:'آخر تواصل'},
 {id:'next',   l:'موعد المتابعة'},
 {id:'deliver',l:'موعد التسليم'},
 {id:'notes',  l:'ملاحظات'},
 {id:'act',    l:'',              fixed:true}
];
/* أعمدة الهوية: بتتقرا في الجدول وبتتعدّل من داخل الملف بس */
const ID_COLS=['name','phone','sk'];
const recordNumberClass=(id,lead)=>['proj','sk'].includes(id)&&String(lead[id==='proj'?'projectNo':'sketchNo']??'').trim()?'record-id record-id-'+id:'';
const DEFAULT_COLS=['name','proj','sk','grade','last','next','deliver','req','work','owner','eng','area','notes','act'];
/* الأعمدة المثبّتة عند التمرير الأفقي — لازم تكون متجاورة في أول الجدول */
const STK={name:180};

/* فلتر متعدد الاختيار — قايمة بتفتح فيها checkboxes.
   sel = مصفوفة القيم المختارة، opts = [{v,l}] القيمة والعنوان. */
function MultiFilter({label,sel,setSel,opts}){
  const [o,setO]=useState(false);
  const arr=Array.isArray(sel)?sel:(sel?[sel]:[]);
  const on=v=>arr.includes(v);
  const tog=v=>setSel(on(v)?arr.filter(x=>x!==v):[...arr,v]);
  const n=arr.length;
  const cap=n===0?label:(n===1?(opts.find(o=>o.v===arr[0])||{}).l||label:label+' · '+n);
  return <span className="pop" onKeyDown={e=>{if(o&&e.key==='Escape'){e.stopPropagation();setO(false);e.currentTarget.querySelector('button').focus()}}}>
    <button className={'btn ghost sm mfbtn'+(n?' mfon':'')} aria-expanded={o} onClick={()=>setO(!o)}>{cap} ▾</button>
    {o&&<>
      <div className="backdrop" onClick={()=>setO(false)}/>
      <div className="panel">
        <div className="hd">
          <button className="btn sm gold" onClick={()=>setO(false)}>تم</button>
          <button className="btn sm ghost" onClick={()=>setSel(opts.map(x=>x.v))}>الكل</button>
          <button className="btn sm ghost" onClick={()=>setSel([])}>مسح</button>
        </div>
        {opts.map(x=>(
          <label key={x.v}>
            <input type="checkbox" checked={on(x.v)} onChange={()=>tog(x.v)}/>
            {x.l}
          </label>))}
      </div></>}
  </span>;
}

function ColPicker({vis,setVis}){
  const [o,setO]=useState(false);
  const on=id=>vis.includes(id);
  const tog=id=>setVis(on(id)?vis.filter(x=>x!==id):[...vis,id]);
  const free=orderedColumns(vis).filter(c=>!c.fixed&&!['proj','sk'].includes(c.id)&&STK[c.id]===undefined).map(c=>c.id);
  const move=(id,step)=>{const list=free.slice(),i=list.indexOf(id);list.splice(i,1);list.splice(i+step,0,id);setVis([...vis.filter(k=>!free.includes(k)),...list])};
  const hidden=COLS.filter(c=>!c.fixed&&!on(c.id)).length;
  return <span className="pop" onKeyDown={e=>{if(o&&e.key==='Escape'){e.stopPropagation();setO(false);e.currentTarget.querySelector('button').focus()}}}>
    <button className="btn ghost sm" aria-expanded={o} onClick={()=>setO(!o)}>الأعمدة{hidden>0?' · مخفي '+hidden:''}</button>
    {o&&<>
      <div className="backdrop" onClick={()=>setO(false)}/>
      <div className="panel">
        <div className="hd">
          <button className="btn sm gold" onClick={()=>setO(false)}>تم</button>
          <button className="btn sm ghost" onClick={()=>setVis(COLS.map(c=>c.id))}>إظهار الكل</button>
          <button className="btn sm ghost" onClick={()=>setVis(DEFAULT_COLS)}>الافتراضي</button>
        </div>
        {[...orderedColumns(vis),...COLS.filter(c=>!vis.includes(c.id)&&!c.fixed)].filter(c=>c.l).map(c=>(
          <label key={c.id} className={c.fixed?'lock':''}>
            <input type="checkbox" checked={on(c.id)} disabled={c.fixed} onChange={()=>tog(c.id)}/>
            {c.l}{c.fixed&&' (ثابت)'}
            {free.includes(c.id)&&[-1,1].map(n=><button key={n} type="button" aria-label={(n<0?'تقديم ':'تأخير ')+c.l} className="btn xs ghost" disabled={!free[free.indexOf(c.id)+n]} onClick={e=>{e.preventDefault();move(c.id,n)}}>{n<0?'↑':'↓'}</button>)}
          </label>))}
      </div></>}
  </span>;
}

function Records({field,batch,db,me,open,add,logCall,patchLead,patchClient,cols,setCols,onPrint,toast,recF,setRecF,archived,done}){
  const [filterOpen,toggleFilters]=useState(false);
  const viewKey='nitaq.crm.filters.v1.'+me.id+'.'+(archived?'archive':'live')
  const [views,setViews]=useState(()=>{try{const a=JSON.parse(localStorage.getItem(viewKey)||'[]');return Array.isArray(a)?a.filter(v=>v&&typeof v.name==='string'&&Array.isArray(v.cols)&&v.cols.length&&v.cols.every(c=>typeof c==='string')&&v.f&&[25,50,100,1000000].includes(Number(v.f.per))&&typeof v.f.sort==='string'):[]}catch{return []}})
  const [chosen,choose]=useState('')
  const storeViews=a=>{try{localStorage.setItem(viewKey,JSON.stringify(a));setViews(a);return true}catch{toast('تعذر حفظ العرض');return false}}
  const saveView=()=>{
    const name=window.prompt('اسم العرض على هذا الجهاز، بدون بيانات العميل')?.trim()
    if(!name||views.some(v=>v.name===name)&&!confirm('تحديث العرض الموجود؟'))return
    const item={name,cards,f:{...recF,q:'',page:1},cols}
    if(storeViews([...views.filter(v=>v.name!==name),item]))choose(name)
  }
  const [fixN,setFixN]=useState(0);   /* لإرجاع الخانة لقيمتها لو الرقم مرفوض */
  /* القيم بقت مصفوفات (اختيار متعدد). أي قيمة قديمة متخزّنة كنص بتتحوّل لمصفوفة. */
  const A=v=>Array.isArray(v)?v:(v?[v]:[]);
  const {q,sort,page,per}=recF;
  const fg=A(recF.fg),fo=A(recF.fo),fe=A(recF.fe),fr=A(recF.fr),ff=A(recF.ff),ft=A(recF.ft),fw=archived?[]:A(recF.fw);
  const setQ=v=>setRecF(s=>({...s,q:v}));
  const setFg=v=>setRecF(s=>({...s,fg:v}));
  const setFo=v=>setRecF(s=>({...s,fo:v}));
  const setFe=v=>setRecF(s=>({...s,fe:v}));
  const setFr=v=>setRecF(s=>({...s,fr:v}));
  const setFf=v=>setRecF(s=>({...s,ff:v}));
  const setFt=v=>setRecF(s=>({...s,ft:v}));
  const setFw=v=>setRecF(s=>({...s,fw:v}));
  const setSort=v=>setRecF(s=>({...s,sort:v}));
  const setPage=v=>setRecF(s=>({...s,page:v}));
  const setPer=v=>setRecF(s=>({...s,per:v}));
  /* خريطة العملاء مرة واحدة — بدل clients.find لكل سجل */
  const cmap=useMemo(()=>{const m=new Map();db.clients.forEach(c=>m.set(c.id,c));return m},[db.clients]);
  const cOf=id=>cmap.get(id)||{};
  const vis=orderedColumns(cols);
  const extra=recF.extra||{},signature=JSON.stringify(extra);
  const setExtra=(key,v)=>setRecF(s=>({...s,page:1,extra:key?{...s.extra,[key]:v}:{}}));
  const [cards,layout]=useState(()=>{try{return localStorage.getItem(viewKey+'.cards')==='1'}catch{return false}});
  useEffect(()=>{try{localStorage.setItem(viewKey+'.cards',cards?'1':'0')}catch{}},[cards,viewKey]);
  const optionMap=useMemo(()=>Object.fromEntries(Object.keys(extraFields).map(k=>[k,[...new Set(db.leads.map(l=>extraValue({l,c:cOf(l.clientId)},k)))].sort().map(v=>({v,l:v}))])),[db.leads,cmap]);
  /* ترتيب الصفوف بيتثبّت — يتغيّر بس لما الفلاتر/البحث/الترتيب يتغيّروا فعلياً،
     مش كل ما تعدّل قيمة في سجل. كده الصف مش بيقفز من تحتك وانت بتعدّل. */
  const orderRef=useRef({key:'',ids:[]});

  const rows=useMemo(()=>{
    const r=db.leads.map(l=>({l,f:followUp(l),s:inGrade(l),dl:deliverStatus(l),c:cOf(l.clientId)}))
    .filter(({l,f,c})=>{
      if(archived?l.workst!=='Done':l.workst==='Done')return false;
      if(Object.keys(extraFields).some(k=>extra[k]?.length&&!extra[k].includes(extraValue({l,c},k))))return false;
      if(fg.length&&!fg.includes(l.grade))return false;
      if(fo.length&&!fo.includes(l.ownerId))return false;
      if(fe.length&&!fe.includes(l.engineerId))return false;
      if(fr.length&&!fr.includes(l.required))return false;
      if(ft.length&&!ft.includes(recType(l)))return false;
      if(ff.length&&!ff.includes(f.k))return false;
      if(fw.length&&!fw.includes(l.workst))return false;
      if(q){const t=(c.name+' '+c.phone+' '+(l.area||'')+' '+l.sketchNo+' '+(l.projectNo||'')+' '+(l.desc||'')+' '+(l.notes||'')).toLowerCase();
        if(!officeFind(t+' '+(c.source||'')+' '+(l.subType||'')).includes(officeFind(q)))return false}
      return true;});
    /* الترتيب بيتحسب من جديد بس لو فعلاً الفلاتر/البحث/طريقة الترتيب اتغيّروا.
       غير كده بنحافظ على نفس ترتيب الصفوف اللي كان ظاهر، ونضيف أي سجل جديد في الآخر. */
    const sigKey=JSON.stringify([archived,signature,q,fg,fo,fe,fr,ff,ft,fw,sort].map(x=>Array.isArray(x)?x.slice().sort():x));
    let ordered;
    if(orderRef.current.key!==sigKey){
      ordered=r.slice();
      if(sort==='num') ordered.sort((a,b)=>(+b.l.sketchNo||0)-(+a.l.sketchNo||0));
      else if(sort==='name') ordered.sort((a,b)=>a.c.name.localeCompare(b.c.name,'ar'));
      else if(sort==='stale') ordered.sort((a,b)=>b.s.days-a.s.days);
      else ordered.sort((a,b)=>b.f.days-a.f.days||String(b.l.createdAt).localeCompare(a.l.createdAt));
    }else{
      const byId=new Map(r.map(x=>[x.l.id,x]));
      const seen=new Set(); ordered=[];
      orderRef.current.ids.forEach(id=>{const x=byId.get(id); if(x){ordered.push(x); seen.add(id)}});
      r.forEach(x=>{if(!seen.has(x.l.id)){ordered.push(x); seen.add(x.l.id)}});
    }
    orderRef.current={key:sigKey, ids:ordered.map(x=>x.l.id)};
    return ordered;},[db.leads,cmap,me,signature,q,fg.join(','),fo.join(','),fe.join(','),fr.join(','),ff.join(','),ft.join(','),fw.join(','),sort,archived]);

  /* وصف الفلاتر الشغّالة — بيتطبع فوق الجدول عشان الورقة تفسّر نفسها */
  const ffL={late:'متأخر',today:'اليوم',next:'قادم',none:'بدون موعد'};
  const filterLabel=[
    q&&('بحث: '+q), ft.length&&('النوع: '+ft.join('، ')),
    fg.length&&('الجدية: '+fg.map(x=>gradeOf(x).l).join('، ')), fr.length&&('المطلوب: '+fr.map(dsp).join('، ')),
    fo.length&&('المسؤول: '+fo.map(x=>uName(db,x)).join('، ')), fe.length&&('المهندس: '+fe.map(x=>uName(db,x)).join('، ')), fw.length&&('الحالة: '+fw.join('، ')),
    ...Object.keys(extraFields).filter(k=>extra[k]?.length).map(k=>extraFields[k]+' '+extra[k].join('، ')),
    ff.length&&('المتابعة: '+ff.map(x=>ffL[x]).join('، '))
  ].filter(Boolean).join(' · ');

  /* الإزاحة التراكمية: كل عمود مثبّت يبدأ بعد مجموع عرض اللي قبله */
  const stk={}; let acc=0, lastStk=null;
  vis.forEach(c=>{ if(STK[c.id]!==undefined){ stk[c.id]=acc; acc+=STK[c.id]; lastStk=c.id; } });
  const stkProps=id=>STK[id]===undefined?{}:{
    className:'stk stk-'+id+(id!=='name'?' stkOpt':'')+(id===lastStk?' stkEdge':''),
    style:{'--stk':stk[id]+'px',width:STK[id],minWidth:STK[id],maxWidth:STK[id],whiteSpace:'normal'}
  };

  /* أي تغيير في البحث أو الفلاتر أو الترتيب أو حجم الصفحة → نرجع لأول صفحة */
  useEffect(()=>{setPage(1)},[q,fg.join(','),fo.join(','),fe.join(','),fr.join(','),ff.join(','),ft.join(','),fw.join(','),sort,per]);
  /* التقسيم بيحصل بعد الفلترة والترتيب — الصفحة بتتقصّ من النتائج الكاملة */
  const pages=Math.max(1,Math.ceil(rows.length/per));
  const cur=Math.min(page,pages);
  const from=rows.length?(cur-1)*per+1:0, to=Math.min(cur*per,rows.length);
  const pageRows=rows.slice((cur-1)*per,cur*per);

  const uids=new Set((db.users||[]).map(u=>u.id));
  const orphan=db.leads.filter(l=>(l.ownerId&&!uids.has(l.ownerId))||(l.engineerId&&!uids.has(l.engineerId))).length;
  const locked=rows.filter(r=>!canEdit(me,r.l)).length;

  /* فهرس المشاريع: يتبني مرة واحدة للجدول كله — مش لكل صف.
     Map للأرقام المحجوزة و Set للأرقام المتاحة، فمفيش مسح متكرر. */
  /* فهرس أرقام المشاريع المحجوزة — يتبني مرة واحدة للجدول كله بـ useMemo،
     فمفيش أي مسح للسجلات أو العملاء جوه الصفوف. */
  /* بيانات العميل (الاسم/التليفون/المنطقة/المصدر...) بتتعدّل بصلاحية «يعدّل سجلات غيره» بس —
     كونك مسؤول أو مهندس السجل بيدّيك حق تعدّل تقدّم شغلك، مش حق تعدّل هوية العميل. */
  const canEditClientData=me.role==='owner'||can(me,'editAll');

  const projTaken=useMemo(()=>{
    const m=new Map();
    db.leads.forEach(x=>{const v=String(x.projectNo||'').trim();if(v)m.set(v,x)});
    return m;
  },[db.leads]);

  /* إدخال يدوي: الرقم بيتاخد من ERP. بنتحقق من عدم التكرار بس. */
  const setProjNum=lead=>v=>{
    const val=String(v||'').trim();
    const cur=String(lead.projectNo||'').trim();
    if(val===cur) return;
    if(val){
      const own=projTaken.get(val);
      if(own&&own.id!==lead.id){
        const c=cOf(own.clientId);
        toast('رقم المشروع '+val+' مستخدم في سجل '+(c.name||'—')+' — اختر رقم تاني');
        setFixN(x=>x+1);           /* بيرجّع الخانة لقيمتها الأصلية */
        return;
      }
    }
    patchLead(lead.id,{projectNo:val});
  };

  const P=(id,k)=>v=>patchLead(id,{[k]:v});
  const PC=(id,k)=>v=>patchClient(id,{[k]:v});

  /* راسم الخانة — عمود واحد = حالة واحدة، فالعناوين والبيانات مستحيل يزحفوا */
  const cell=(id,r)=>{
    const {l,f,s,c}=r;
    /* صلاحية التعديل: سجلي، أو عندي «يعدّل سجلات غيره».
       بيانات العميل تتعدّل لو أقدر أعدّل أي سجل من سجلاته. */
    const ed=canEdit(me,l);
    const edC=canEditClientData;
    const LEAD_C=['proj','sk','grade','req','work','type','main','desc','owner','eng','last','next','deliver','notes'];
    const CLI_C=['name','phone','emirate','area','source','refBy'];
    if((LEAD_C.includes(id)&&!ed)||(CLI_C.includes(id)&&!edC&&id!=='name')){
      return <span className="ro" title="مش مسموحلك تعدّل السجل ده">{printCell(id,r,db)||'—'}</span>;
    }
    /* أعمدة الهوية — التعديل من داخل الملف بس، عشان ما تتغيّرش بالغلط من الجدول */
    if(ID_COLS.includes(id)){
      if(id==='name') return <button className="nml" onClick={()=>open(l)}
        title="اضغط تفتح الملف — الاسم والتليفون وأرقام المشروع والاسكتش بيتعدّلوا من جوه">
        {c.name||'—'}{c.vip?' ★':''}</button>;
      return <span className="ro" title="التعديل من داخل الملف">{printCell(id,r,db)||'—'}</span>;
    }
    switch(id){
      case 'name':   return <EdTxt k={l.id+'n'} v={c.name} on={PC(c.id,'name')} cls="nm" ph="اسم العميل"/>;
      case 'phone':  return <EdTxt k={l.id+'t'+c.phone} v={phoneOut(c.phone)} on={PC(c.id,'phone')} cls="ltr" ph="05xxxxxxxx"/>;
      case 'group':  return isGroup(l.waGroup)
        ? <div className="rowbtns">
            <a className="btn wa xs" href={NitaqCrmSafety.safeUrl(normGroup(l.waGroup))} target="_blank" rel="noopener" onClick={e=>e.stopPropagation()}>واتساب · الجروب</a>
            {ed&&<button className="btn ghost xs" title="تغيير الرابط" onClick={()=>P(l.id,'waGroup')('')}>↺</button>}
          </div>
        : <div className="rowbtns" style={{alignItems:'center'}}>
            <a className="btn ghost xs" href={waLink(c.phone)} target="_blank" rel="noopener" onClick={e=>e.stopPropagation()}
               title="لسه مش مربوط بجروب — بيفتح محادثة فردية">واتساب</a>
            {ed
              ? <EdTxt k={l.id+'g'} v={l.waGroup} on={P(l.id,'waGroup')} cls="ltr" ph="الصق رابط جروب الاسكتش ده"/>
              : <span className="ro">—</span>}
          </div>;
      case 'proj':   return <EdTxt k={l.id+'p'+(l.projectNo||'')+'|'+fixN}
          v={l.projectNo} on={setProjNum(l)} cls="ltr" ph="اسكتش"/>;
      case 'sk':     return <EdTxt k={l.id+'s'} v={l.sketchNo} on={P(l.id,'sketchNo')} cls="ltr"/>;
      case 'grade':  return <>
          {l.projectNo&&l.grade==='proj'?<Tag c="t-green">مشروع</Tag>:<EdSel v={l.grade} on={P(l.id,'grade')} opts={GRADES.filter(g=>g.id!=='proj')} cls={'g '+gradeOf(l.grade).c}/>}
          {l.grade==='dead'&&!l.lossReason&&<div style={{marginTop:4}}>
            <EdSel v={l.lossReason} on={P(l.id,'lossReason')} opts={LOSS} ph="السبب؟" cls="t-red"/></div>}
        </>;
      case 'req':    return <EdSel v={l.required} on={P(l.id,'required')} opts={REQUIRED}/>;
      case 'work':   return <EdSel v={l.workst} on={P(l.id,'workst')} opts={WORKST}/>;
      case 'follow': return <Tag c={f.c}>{f.l}</Tag>;
      case 'last':   return <EdDate v={l.lastDate} on={P(l.id,'lastDate')}/>;
      case 'next':   return <EdDate v={l.nextDate} on={P(l.id,'nextDate')}/>;
      case 'stale':  return gradeOf(l.grade).live?<Tag c={s.stale?'t-amber':'t-gray'}>{s.days} يوم</Tag>:'—';
      case 'type':   return <EdSel v={l.subType} on={P(l.id,'subType')} opts={withVal(db.lookups.subType,l.subType)} cls="wide2"/>;
      case 'main':   return <EdSel v={l.mainType} on={P(l.id,'mainType')} opts={withVal(db.lookups.mainType,l.mainType)} cls="wide2"/>;
      case 'desc':   return <EdArea k={l.id+'d'} v={l.desc} on={P(l.id,'desc')} cls="wide" ph="وصف المشروع"/>;
      case 'owner':  return !can(me,'assign')?<span title="تغيير الإسناد يحتاج صلاحية توزيع المسؤول والمهندس">{uName(db,l.ownerId)||'—'}</span>:<EdSel v={l.ownerId} on={P(l.id,'ownerId')} opts={withVal(uOpts(db),l.ownerId)} cls="wide2"/>;
      case 'eng':    return !can(me,'assign')?<span title="تغيير الإسناد يحتاج صلاحية توزيع المسؤول والمهندس">{uName(db,l.engineerId)||'—'}</span>:<EdSel v={l.engineerId} on={P(l.id,'engineerId')} opts={withVal(uOpts(db),l.engineerId)} cls="wide2"/>;
      case 'emirate':return <EdSel v={l.emirate} on={P(l.id,'emirate')} opts={withVal(db.lookups.emirate,l.emirate)} cls="wide2"/>;
      case 'area':   return <EdSel v={l.area} on={P(l.id,'area')} opts={withVal(db.lookups.area,l.area)} cls="wide2"/>;
      case 'source': return <><EdSel v={c.source} on={v=>patchClient(c.id,changeSource(c,v))} opts={referralSources(db.lookups.source,c.source)} cls="wide2"/>
        {referralKind(c.source)&&!vis.some(col=>col.id==='refBy')&&<ReferralPicker c={c} directory={db.directory} on={p=>patchClient(c.id,p)}/>}</>;
      case 'refBy':  return referralKind(c.source)?<ReferralPicker c={c} directory={db.directory} on={p=>patchClient(c.id,p)}/>:<EdArea k={l.id+'r'} v={c.refBy} on={PC(c.id,'refBy')} ph="مين حوّله"/>;
      case 'deliver':return <EdDate v={l.deliverDate} on={P(l.id,'deliverDate')}/>;
      case 'notes':  return <EdArea k={l.id+'o'} v={l.notes} on={P(l.id,'notes')} cls="wide" ph="ملاحظات"/>;
      case 'act':    return <div className="rowbtns">
          {field&&<button className="btn sm ghost" onClick={()=>field(l.id)}>المعاينات والمخططات</button>}
          {ed&&l.deliverDate&&l.workst!=='Done'&&l.workst!=='جاهز'&&
            <button className="btn sm gold" onClick={()=>done(l,true)}>تم التسليم</button>}
          <button className="btn sm ghost" onClick={()=>logCall(l)}>تواصل</button>
          <button className="btn sm ghost" onClick={()=>open(l)}>ملف</button></div>;
      default: return null;
    }
  };

  const dimensions=[['ft',ft,'النوع'],['fg',fg,'الجدية'],['fr',fr,'المطلوب'],['fo',fo,'المسؤول'],['fe',fe,'المهندس'],['ff',ff,'المتابعة'],['fw',fw,'الحالة']];
  const activeCount=dimensions.reduce((n,[,v])=>n+v.length,0);
  return <div className="wrap register">
    <section className="crmStats" aria-label="ملخص النتائج المعروضة">
     {[[archived?'المؤرشف':'السجلات',rows.length],['اسكتشات',rows.filter(r=>recType(r.l)==='اسكتش').length],['مشاريع',rows.filter(r=>recType(r.l)==='مشروع').length],...(archived?[]:[['متابعة اليوم',rows.filter(r=>r.f.k==='today').length],['متابعة متأخرة',rows.filter(r=>r.f.k==='late').length]])].map(([title,value])=><div key={title}><span>{title}</span><strong>{value}</strong></div>)}
    </section>
    <div className="filt registerBar">
      <input aria-label="بحث في السجلات" type="search" className="in" style={{minWidth:175,flex:'1 1 175px'}} placeholder="بحث بالاسم / التليفون / رقم / ملاحظة…" value={q} onChange={e=>setQ(e.target.value)}/>
      <button className="btn gold sm" aria-expanded={filterOpen} aria-controls="registerFilters" onClick={()=>toggleFilters(!filterOpen)}>الفلاتر {activeCount||''}</button>
      <select className="in" aria-label="ترتيب السجلات" value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="follow">ترتيب: الأكثر تأخيراً</option><option value="stale">ترتيب: الأكثر ركوداً</option>
        <option value="num">ترتيب: رقم الاسكتش</option><option value="name">ترتيب: الاسم</option></select>
      <select className="in" aria-label="العروض المحفوظة" value={chosen} onChange={e=>{const v=views.find(x=>x.name===e.target.value);choose(e.target.value);if(v){layout(!!v.cards);setRecF({...v.f,q:'',page:1});setCols(v.cols)}}}>
        <option value="">عروضي على الجهاز</option>{views.map(v=><option value={v.name} key={v.name}>{v.name}</option>)}</select>
      <button className="btn ghost sm" onClick={saveView}>حفظ الفلاتر والأعمدة</button>
      {chosen&&<button className="btn ghost sm" onClick={()=>{if(confirm('حذف العرض؟')&&storeViews(views.filter(v=>v.name!==chosen)))choose('')}}>حذف العرض</button>}
      <div className="switchView" role="group" aria-label="طريقة العرض">
        <button className="btn sm" title="عرض الجدول" aria-pressed={!cards} onClick={()=>layout(false)}>جدول</button>
        <button className="btn sm" title="عرض الكروت" aria-pressed={cards} onClick={()=>layout(true)}>كروت</button>
      </div>
      <ColPicker vis={cols} setVis={setCols}/>
      <button className="btn ghost sm" onClick={()=>onPrint({rows,colIds:cols,label:filterLabel})}>🖨 طباعة</button>
      {(Object.values(extra).some(x=>x.length)||q||fg.length||fo.length||fe.length||fr.length||ff.length||ft.length||fw.length>0)&&<button className="btn sm ghost" onClick={()=>{setExtra();setQ('');setFg([]);setFo([]);setFe([]);setFr([]);setFf([]);setFt([]);setFw([])}}>مسح الفلاتر</button>}
      <span className="grow"/><span className="hint">{rows.length} سجل</span>
      {!archived&&<button className="btn gold" onClick={add}>+ سجل جديد</button>}
    </div>
    <div id="registerFilters" hidden={!filterOpen}><div className="filt">
      <MultiFilter label="النوع" sel={ft} setSel={setFt} opts={[{v:'اسكتش',l:'اسكتش'},{v:'مشروع',l:'مشروع'}]}/>
      <MultiFilter label="كل الدرجات" sel={fg} setSel={setFg} opts={GRADES.map(x=>({v:x.id,l:x.l}))}/>
      <MultiFilter label="المطلوب" sel={fr} setSel={setFr} opts={REQUIRED.map(r=>({v:r,l:dsp(r)}))}/>
      <MultiFilter label="المسؤول" sel={fo} setSel={setFo} opts={uOpts(db).map(o=>({v:o.id,l:o.l}))}/>
      <MultiFilter label="المهندس" sel={fe} setSel={setFe} opts={uOpts(db).map(o=>({v:o.id,l:o.l}))}/>
      <MultiFilter label="المتابعة" sel={ff} setSel={setFf} opts={[{v:'late',l:'متأخر'},{v:'today',l:'اليوم'},{v:'next',l:'قادم'},{v:'none',l:'بدون موعد'}]}/>
      {!archived&&<MultiFilter label="كل الحالات" sel={fw} setSel={setFw} opts={WORKST.map(w=>({v:w,l:w}))}/>}
    </div></div>
    {activeCount>0&&<div className="filterChips">{dimensions.map(([key,values,title])=>values.length?<button className="btn ghost sm" key={key} onClick={()=>setRecF(old=>({...old,[key]:[],page:1}))}>{title} · {values.length} ×</button>:null)}</div>}
    <details className="regHelp"><summary>دليل السجل</summary>
      {archived
        ?<>السجلات دي حالتها <b>Done</b> فاتنقلت هنا تلقائياً من «سجل العملاء». غيّر «الحالة» لأي قيمة تانية من عمودها عشان السجل يرجع تاني لسجل العملاء العادي.</>
        :<>عدّل أي خانة من مكانها — بتتحفظ لوحدها. المنطقة والمصدر بيتغيّروا على العميل وكل اسكتشاته.
      <b>الاسم · رقم التليفون · اسكتش</b> بيتعدّلوا من <b>داخل الملف</b> بس — اضغط على اسم العميل يفتحلك.
      رقم المشروع بيتكتب يدوياً من الـERP — وأول ما تكتبه الجدية بتبقى «مشروع». والنظام بيرفض أي رقم مستخدم في سجل تاني.
      السجل اللي حالته Done بيتنقل تلقائياً لـ«الأرشيف».</>}
    </details>
    <div className="hint">
      {locked>0&&<> <b>{locked}</b> سجل معروض للقراءة بس — انت مش مسؤول ولا مهندس فيه.</>}
    </div>
    {orphan>0&&me.role==='owner'&&<div className="warn" style={{marginBottom:12}}>
      ◆ <b>{orphan}</b> سجل مسؤوله أو مهندسه مش موجود في المستخدمين — <b>مش ظاهر لأي مهندس</b>.
      حدّد له مسؤول من عمود «المسؤول».
    </div>}

    <details className="moreFilters"><summary>فلاتر إضافية · {Object.values(extra).filter(x=>x.length).length}</summary><div className="filt">
      {Object.entries(extraFields).map(([k,t])=><MultiFilter key={k} label={t} sel={extra[k]||[]} setSel={v=>setExtra(k,v)} opts={optionMap[k]}/>)}
      <button className="btn sm ghost" onClick={()=>onPrint({rows:pageRows,colIds:cols,label:filterLabel})}>طباعة الصفحة</button>
      <RecordTools {...{db,rows,pageRows,vis,toast,batch,me,archived}}/>
    </div></details>
    <div className="card">{cards&&rows.length>0?<div className="recordGrid">{pageRows.map(r=><article key={r.l.id}>{vis.map(c=><div key={c.id}><small>{c.l}</small>{cell(c.id,r)}</div>)}</article>)}</div>:<div className="scroll"><table>
      <thead><tr>{vis.map(c=><th key={c.id} {...stkProps(c.id)}>{c.l}</th>)}</tr></thead>
      <tbody>{pageRows.map(r=>(
        <tr key={r.l.id} className={r.dl.k==='late'?'late':r.dl.k==='today'?'today':''}>
          {vis.map(c=><td key={c.id} data-col={c.id} {...stkProps(c.id)}>{['proj','sk'].includes(c.id)?<span className={recordNumberClass(c.id,r.l)}>{cell(c.id,r)}</span>:cell(c.id,r)}</td>)}
        </tr>))}</tbody>
    </table>{rows.length===0&&<div className="empty">{archived?'مفيش سجلات في الأرشيف.':'مفيش سجلات مطابقة.'}</div>}</div>}

      {rows.length>0&&<div className="pgbar">
        <button className="btn ghost sm" disabled={cur<=1} style={cur<=1?{opacity:.4}:{}}
          onClick={()=>setPage(cur-1)}>› السابق</button>
        <span className="hint">صفحة <b className="num">{cur}</b> من <b className="num">{pages}</b></span>
        <button className="btn ghost sm" disabled={cur>=pages} style={cur>=pages?{opacity:.4}:{}}
          onClick={()=>setPage(cur+1)}>التالي ‹</button>
        <span className="grow"/>
        <span className="hint">عرض <b className="num">{from}</b>–<b className="num">{to}</b> من <b className="num">{rows.length}</b> سجل</span>
        <select className="in" style={{width:'auto',padding:'6px 9px',fontSize:12.5}}
          value={per} onChange={e=>setPer(+e.target.value)}>
          <option value={25}>25 في الصفحة</option>
          <option value={50}>50 في الصفحة</option>
          <option value={100}>100 في الصفحة</option><option value={1000000}>الكل</option>
        </select>
      </div>}
    </div>

  </div>;
}


/* ============ درج السجل ============ */
function LeadDrawer({db,directory,me,lead,close,save,del,logCall,revert}){
  const isNew=!lead.id;
  const c0=db.clients.find(c=>c.id===lead.clientId)||{};
  const [L,setL]=useState({...lead});
  const [C,setC]=useState({name:'',phone:'',source:'Individual',refBy:'',vip:false,...c0,phone:phoneOut(c0.phone)});
  const [tab,setTab]=useState('info');
  const set=(k,v)=>setL(p=>({...p,[k]:v})); const setc=(k,v)=>setC(p=>({...p,[k]:v}));
  const logs=useMemo(()=>(idxGroup(db.inter,'leadId').get(lead.id)||[])
    .slice().sort((a,b)=>b.date.localeCompare(a.date)),[db.inter,lead.id]);
  const sib=useMemo(()=>(idxGroup(db.leads,'clientId').get(L.clientId)||[]).filter(l=>l.id!==L.id),
    [db.leads,L.clientId]);
  /* لو اتكتب رقم مشروع، الجدية هتبقى «مشروع» عند الحفظ — فالتحقق لازم يحسبها كده
     وإلا هيطلب «موعد المتابعة» لسجل مش هيبقى نشط أصلاً */
  const effGrade=(String(L.projectNo||'').trim()&&L.grade!=='dead')?'proj':L.grade;
  const live=gradeOf(effGrade).live;
  const dup=db.clients.find(x=>x.id!==C.id&&x.phone===normPhone(C.phone));
  const s=isNew?null:inGrade(L);

  const mayEdit=isNew||canEdit(me,lead);
  /* بيانات العميل تتعدّل بصلاحية «يعدّل سجلات غيره» بس — إلا وقت إنشاء سجل جديد،
     لازم تدخل بيانات العميل ولو أول مرة، حتى لو مفيش عندك الصلاحية دي */
  const mayEditClient=(isNew&&!C.id)||me.role==='owner'||can(me,'editAll');
  const pdup=(()=>{const v=String(L.projectNo||'').trim();if(!v)return null;
    return db.leads.find(x=>x.id!==L.id&&String(x.projectNo||'').trim()===v)||null})();
  const err=!mayEdit?'مش مسموحلك تعدّل السجل ده'
    :pdup?('رقم المشروع '+String(L.projectNo).trim()+' مستخدم في سجل تاني')
    :!C.name.trim()?'الاسم مطلوب'
    :!C.phone.trim()?'رقم التليفون مطلوب'
    :(live&&!L.nextDate)?'حدّد موعد المتابعة للتواصل'
    :(L.grade==='dead'&&!L.lossReason)?'اختر سبب عدم الفاعلية'
    :'';

  return <div className="ov" onClick={e=>e.target===e.currentTarget&&close()}>
   <div className="dw">
    <div className="dw-h">
      <div><h3>{isNew?'سجل جديد':C.name}</h3>
        <div className="s num">{isNew?'هياخد رقم اسكتش تلقائي'
          :(recType(L)==='مشروع'?'مشروع '+L.projectNo+' · اسكتش '+L.sketchNo:'اسكتش '+L.sketchNo)}</div></div>
      <button className="x" onClick={close}>×</button>
    </div>
    <div className="dw-b">
      {!isNew&&<div style={{marginBottom:14}}><ProjectSheetButton lead={L} client={C} engineer={uName(db,L.engineerId)}/></div>}
      {!isNew&&<div className="tabs">
        <button className={tab==='info'?'on':''} onClick={()=>setTab('info')}>البيانات</button>
        <button className={tab==='brief'?'on':''} onClick={()=>setTab('brief')}>ملخص ومراسلة</button>
        <button className={tab==='log'?'on':''} onClick={()=>setTab('log')}>سجل التواصل ({logs.length})</button>
        <button className={tab==='hist'?'on':''} onClick={()=>setTab('hist')}>تدرّج الجدية</button>
        <button className={tab==='chg'?'on':''} onClick={()=>setTab('chg')}>سجل التعديلات</button>
        {sib.length>0&&<button className={tab==='sib'?'on':''} onClick={()=>setTab('sib')}>سجلات العميل ({sib.length+1})</button>}
      </div>}

      {tab==='brief'&&<FollowBrief db={db} l={lead} client={c0}/>}
      {tab==='info'&&<>
        {dup&&<div className="warn" style={{marginBottom:14}}>⚠ الرقم مسجّل قبل كده باسم <b>{dup.name}</b>. لو نفس العميل، اقفل ده وضيف السجل من ملفه.</div>}
        {s&&s.stale&&<div className="warn" style={{marginBottom:14}}>◆ السجل قاعد في درجة «{gradeOf(L.grade).l}» من <b>{s.days}</b> يوم (الحد {s.lim}). محتاج قرار.</div>}

        <div className="card" style={{marginBottom:14}}>
          <div className="card-h"><span className="dot"/><h3>العميل</h3></div>
          <div style={{padding:16}}>
            {!mayEditClient&&<div className="hint" style={{marginBottom:10}}>
              بيانات العميل دي للقراءة بس — مش معاك صلاحية تعدّلها.</div>}
            <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))'}}>
              <Field label="الاسم" req><input className="in" value={C.name} disabled={!mayEditClient} onChange={e=>setc('name',e.target.value)}/></Field>
              <Field label="رقم التليفون" req><input className="in num" dir="ltr" value={C.phone} disabled={!mayEditClient} onChange={e=>setc('phone',e.target.value)} placeholder="0501234567"/></Field>
              <Field label="مصدر العميل"><Sel v={C.source} on={v=>setC(c=>({...c,...changeSource(c,v)}))} opts={referralSources(db.lookups.source,C.source)} disabled={!mayEditClient}/></Field>
               {referralKind(C.source)?<Field label={'اسم ال'+referralKind(C.source)}><ReferralPicker c={C} directory={directory} disabled={!mayEditClient} on={patch=>setC(c=>({...c,...patch}))}/></Field>:<Field label="من طرف" hint="مين حوّله لنا — ده مصدر الشغل الحقيقي"><input className="in" value={C.refBy||''} disabled={!mayEditClient} onChange={e=>setc('refBy',e.target.value)}/></Field>}
            </div>
            <label style={{display:'flex',gap:8,alignItems:'center',cursor:mayEditClient?'pointer':'default'}}>
              <input type="checkbox" checked={!!C.vip} disabled={!mayEditClient} onChange={e=>setc('vip',e.target.checked)}/> عميل VIP</label>
          </div>
        </div>

        <div className="card" style={{marginBottom:14}}>
          <div className="card-h"><span className="dot"/><h3>الاسكتش / المشروع</h3></div>
          <div style={{padding:16}}>
            {!isNew && me.role==='owner' && !pdup && lead.grade==='proj' && String(lead.projectNo||'').trim() && String(L.projectNo||'').trim()===String(lead.projectNo).trim() && <CrmAccountingProject key={lead.id} lead={L} me={me} onLink={data=>setL(p=>({...p,...data}))}/>}
            <Field label="الوصف"><input className="in" value={L.desc||''} onChange={e=>set('desc',e.target.value)} placeholder="مثال: فيلا سكنية أرضي + أول"/></Field>
            <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))'}}>
              <Field label="النوع الرئيسي"><Sel v={L.mainType} on={v=>set('mainType',v)} opts={withVal(db.lookups.mainType,L.mainType)}/></Field>
              <Field label="النوع الفرعي"><Sel v={L.subType} on={v=>set('subType',v)} opts={withVal(db.lookups.subType,L.subType)}/></Field>
              <Field label="الإمارة" hint="موقع المشروع ده تحديداً"><Sel v={L.emirate} on={v=>set('emirate',v)} opts={withVal(db.lookups.emirate,L.emirate)}/></Field>
              <Field label="المنطقة" hint="الإضافة والتعديل من شاشة «القوائم»"><Sel v={L.area} on={v=>set('area',v)} opts={withVal(db.lookups.area,L.area)}/></Field>
              <Field label="رقم الاسكتش"><input className="in num" value={L.sketchNo} onChange={e=>set('sketchNo',e.target.value)}/></Field>
              <Field label="رقم المشروع" hint="اكتبه يدوياً من الـERP — وأول ما تكتبه الجدية بتبقى «مشروع»"><input className="in num" value={L.projectNo||''} disabled={!!lead.projectNo&&me.role!=='owner'} onChange={e=>set('projectNo',e.target.value)} placeholder="اسكتش"/></Field>
              <Field label="المسؤول">{can(me,'assign')?<Sel v={L.ownerId} on={v=>set('ownerId',v)} opts={withVal(uOpts(db),L.ownerId)}/>:<span title="تغيير الإسناد يحتاج صلاحية توزيع المسؤول والمهندس">{uName(db,L.ownerId)||'—'}</span>}</Field>
              <Field label="المهندس">{can(me,'assign')?<Sel v={L.engineerId} on={v=>set('engineerId',v)} opts={withVal(uOpts(db),L.engineerId)}/>:<span title="تغيير الإسناد يحتاج صلاحية توزيع المسؤول والمهندس">{uName(db,L.engineerId)||'—'}</span>}</Field>
            </div>
            <Field label="رابط جروب الواتساب — خاص بالاسكتش ده بس"
              hint="من داخل الجروب: معلومات المجموعة ← رابط الدعوة ← نسخ الرابط. الصقه هنا مرة واحدة.">
              <div style={{display:'flex',gap:8}}>
                <input className="in ltr" dir="ltr" value={L.waGroup||''} onChange={e=>set('waGroup',e.target.value)}
                  placeholder="https://chat.whatsapp.com/…"/>
                {isGroup(normGroup(L.waGroup))&&
                  <a className="btn wa" href={normGroup(L.waGroup)} target="_blank" rel="noopener">افتح</a>}
              </div>
              {L.waGroup&&!isGroup(normGroup(L.waGroup))&&
                <div className="hint" style={{color:'var(--red)',marginTop:5}}>الرابط مش مظبوط — لازم يكون chat.whatsapp.com/…</div>}
            </Field>
          </div>
        </div>

        <div className="card" style={{marginBottom:14}}>
          <div className="card-h"><span className="dot"/><h3>الجدية والمطلوب</h3></div>
          <div style={{padding:16}}>
            <Field label="درجة الجدية (التوقيع)" req>
              {L.projectNo?<Tag c="t-green">مشروع</Tag>:<Sel v={L.grade} opts={GRADES.filter(g=>g.id!=='proj')} ph="اختر" on={v=>{
                setL(pv=>{
                  /* مفيش ترقيم تلقائي — الرقم بيتكتب يدوياً من الـERP */
                  if(v==='proj') return {...pv,grade:v};
                  return pv.grade==='proj'
                    ? {...pv,grade:v,prevProj:pv.projectNo||'',projectNo:''}
                    : {...pv,grade:v};
                });
              }}/>}
              <div className="hint" style={{marginTop:5}}>{gradeOf(effGrade).d}</div>
            </Field>
            {L.grade==='dead'&&<Field label="سبب عدم الفاعلية" req hint="من غير سبب مكتوب مش هتعرف تسدّ التسريب">
              <Sel v={L.lossReason} on={v=>set('lossReason',v)} opts={LOSS} ph="اختر السبب"/></Field>}
            <div className="grid" style={{gridTemplateColumns:'1fr 1fr'}}>
              <Field label="المطلوب" hint={L.required==='معماري'?'انتقل المشروع من التصميم إلى مراحل الاعتماد':''}><Sel v={L.required} on={v=>set('required',v)} opts={REQUIRED}/></Field>
              <Field label="الحالة"><Sel v={L.workst} on={v=>set('workst',v)} opts={WORKST}/></Field>
            </div>
          </div>
        </div>

        <div className="card" style={{marginBottom:14}}>
          <div className="card-h"><span className="dot"/><h3>المتابعة</h3></div>
          <div style={{padding:16}}>
            <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(165px,1fr))'}}>
              <Field label="تاريخ آخر تواصل"><input type="date" className="in num" value={L.lastDate||''} onChange={e=>set('lastDate',e.target.value)}/></Field>
              <Field label="موعد المتابعة للتواصل" req={live}><input type="date" className="in num" value={L.nextDate||''} onChange={e=>set('nextDate',e.target.value)}/></Field>
              <Field label="موعد التسليم"><input type="date" className="in num" value={L.deliverDate||''} onChange={e=>set('deliverDate',e.target.value)}/></Field>
            </div>
            <Field label="ملاحظات" hint="بتتحدّث آلياً مع كل تواصل بتسجّله"><textarea className="in" value={L.notes||''} onChange={e=>set('notes',e.target.value)}/></Field>
            {!isNew&&<button className="btn gold" onClick={()=>logCall(L)}>سجّل تواصل جديد</button>}
          </div>
        </div>
      </>}

      {tab==='log'&&<div className="card"><div style={{padding:18}}>
        {logs.length===0?<div className="hint">لسه مفيش تواصل مسجّل.</div>:
        <div className="tl">{logs.map(i=>(
          <div className="tli" key={i.id}>
            <div className="d"><span className="num">{fmt(i.date)}</span> · {i.channel} · {i.outcome} · {uName(db,i.byId)||i.by||'—'}</div>
            <div className="t">{i.note||'—'}</div></div>))}</div>}
      </div></div>}

      {tab==='hist'&&<div className="card"><div style={{padding:18}}>
        <div className="hint" style={{marginBottom:14}}>كام يوم قعد العميل في كل درجة — ده اللي بيقولك التسريب بيحصل فين.</div>
        <div className="tl">{(L.gradeLog||[]).slice().reverse().map((h,i,arr)=>{
          const nxt=arr[i-1]; const dur=nxt?diffDays(nxt.date,h.date):diffDays(todayISO(),h.date);
          return <div className="tli" key={i}>
            <div className="d"><span className="num">{fmt(h.date)}</span></div>
            <div className="t"><Tag c={gradeOf(h.g).c}>{gradeOf(h.g).l}</Tag>
              <span className="hint"> — قعد فيها <b>{dur}</b> يوم{!nxt?' (لسه فيها)':''}</span></div>
          </div>})}</div>
      </div></div>}

      {tab==='chg'&&<div className="card"><div style={{padding:16}}>
        {!isNew&&(()=>{
          /* سطر توثيق للقراءة فقط — بيتبني من الموجود بس، وبيختفي خالص لو مفيش أي قيمة */
          const cAt=C.createdAt||'', cBy=uName(db,C.createdBy)||'';
          const uAt=C.updatedAt||'', uBy=uName(db,C.updatedBy)||'';
          if(!cAt&&!cBy&&!uAt&&!uBy) return null;
          const one=(!cAt&&!cBy)||(!uAt&&!uBy);
          return <div className="hint" style={{marginBottom:14,paddingBottom:12,borderBottom:'1px solid var(--line)'}}>
            {(cAt||cBy)&&<>أُنشئ العميل
              {cAt&&<> <b className="num">{fmt(cAt)}</b></>}
              {cBy&&<> بواسطة <b>{cBy}</b></>}</>}
            {!one&&' · '}
            {(uAt||uBy)&&<>آخر تعديل
              {uAt&&<> <b className="num">{fmt(uAt)}</b></>}
              {uBy&&<> بواسطة <b>{uBy}</b></>}</>}
          </div>;
        })()}
        <RecChanges db={db} lead={L} clientId={C.id} revert={revert}/>
      </div></div>}

      {tab==='sib'&&<div className="card"><div style={{padding:8}}>
        <div className="hint" style={{padding:10}}>كل سجلات نفس العميل — عميل واحد بأكتر من اسكتش.</div>
        <table><tbody>{[L,...sib].map(x=>(
          <tr key={x.id}><td className="num">{x.projectNo?'م'+x.projectNo:x.sketchNo}</td>
            <td>{x.desc||x.subType}</td>
            <td><Tag c={gradeOf(x.grade).c}>{gradeOf(x.grade).l}</Tag></td>
            <td className="num">{fmt(x.nextDate)}</td></tr>))}</tbody></table>
      </div></div>}
    </div>

    <div className="dw-f">
      <button className="btn gold" disabled={!!err} style={err?{opacity:.45,cursor:'not-allowed'}:{}}
        onClick={()=>save(L,C)}>{err||'حفظ'}</button>
      <button className="btn ghost" onClick={close}>إلغاء</button>
      {!isNew&&mayEdit&&can(me,'del')&&<><span className="grow"/>
        <button className="btn danger sm" onClick={()=>del(lead)}>حذف</button></>}
    </div>
   </div></div>;
}

/* ============ تسجيل تواصل ============ */
function CallModal({db,lead,close,submit}){
  const c=db.clients.find(x=>x.id===lead.clientId)||{};
  const [f,setF]=useState({date:todayISO(),channel:'اتصال',outcome:'تم الرد',note:'',byId:lead.ownerId||'',
    next:addDays(todayISO(),7),grade:lead.grade,required:lead.required,workst:lead.workst,lossReason:lead.lossReason||''});
  const set=(k,v)=>setF(p=>({...p,[k]:v}));
  const live=gradeOf(f.grade).live;
  const err=!f.note.trim()?'اكتب خلاصة المكالمة'
    :(live&&!f.next)?'حدّد الموعد الجاي'
    :(f.grade==='dead'&&!f.lossReason)?'اختر سبب عدم الفاعلية':'';
  return <div className="mo" onClick={e=>e.target===e.currentTarget&&close()}>
    <div className="box">
      <h3>تسجيل تواصل — {c.name}</h3>
      <div className="bd">
        <div className="grid" style={{gridTemplateColumns:'1fr 1fr'}}>
          <Field label="التاريخ"><input type="date" className="in num" value={f.date} onChange={e=>set('date',e.target.value)}/></Field>
          <Field label="الوسيلة"><Sel v={f.channel} on={v=>set('channel',v)} opts={CHANNELS} ph="اختر"/></Field>
          <Field label="نتيجة الاتصال"><Sel v={f.outcome} on={v=>set('outcome',v)} opts={OUTCOMES} ph="اختر"/></Field>
          <Field label="بواسطة"><Sel v={f.byId} on={v=>set('byId',v)} opts={uOpts(db)}/></Field>
        </div>
        <Field label="خلاصة المكالمة" req hint="بتتكتب في الملاحظات وتفضل في سجل التواصل">
          <textarea className="in" value={f.note} onChange={e=>set('note',e.target.value)} placeholder="اللي اتقال والمطلوب…"/></Field>
        <div className="grid" style={{gridTemplateColumns:'1fr 1fr'}}>
          <Field label="الجدية بعد المكالمة">{lead.projectNo?<Tag c="t-green">مشروع</Tag>:<Sel v={f.grade} on={v=>set('grade',v)} opts={GRADES.filter(g=>g.id!=='proj')} ph="اختر"/>}</Field>
          <Field label="المطلوب" hint={f.required==='معماري'?'انتقل المشروع من التصميم إلى مراحل الاعتماد':''}><Sel v={f.required} on={v=>set('required',v)} opts={REQUIRED}/></Field>
        </div>
        {f.grade==='dead'&&<Field label="سبب عدم الفاعلية" req>
          <Sel v={f.lossReason} on={v=>set('lossReason',v)} opts={LOSS} ph="اختر السبب"/></Field>}
        {live&&<Field label="موعد المتابعة للتواصل الجاي" req>
          <input type="date" className="in num" value={f.next} onChange={e=>set('next',e.target.value)}/>
          <div className="chips" style={{marginTop:7}}>
            {[[2,'يومين'],[7,'أسبوع'],[14,'أسبوعين'],[30,'شهر'],[90,'٣ شهور']].map(([n,t])=>
              <button key={n} className="btn sm ghost" onClick={()=>set('next',addDays(todayISO(),n))}>{t}</button>)}
          </div></Field>}
      </div>
      <div className="ft">
        <button className="btn gold" disabled={!!err} style={err?{opacity:.45}:{}} onClick={()=>submit(lead,f)}>{err||'حفظ التواصل'}</button>
        <button className="btn ghost" onClick={close}>إلغاء</button>
      </div>
    </div></div>;
}

/* ============ العملاء ============ */

const visitSteps=['تحديد موقع القطعة والمداخل','توثيق الوضع القائم بالصور','مراجعة الأبعاد وتسجيل القياسات','تحديد الخدمات والعوائق الظاهرة','تأكيد متطلبات العميل والخطوة التالية'];
const visitLabels=['مجدولة','مسودة معاينة','مكتملة','ملغاة'];
const drawingSteps=['مسودة','مراجعة داخلية','عُرض على العميل','طلب تعديلات'];
const activities=l=>Array.isArray(l.crmActivities)?l.crmActivities:[];
const officeFind=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[٠-٩۰-۹]/g,c=>(c.charCodeAt(0)&15)).replace(/[أإآ]/g,'ا').replace(/[\u064B-\u065Fـ]/g,'').trim();
function fieldUpdate(db,user,base,item){
 const l=db.leads.find(x=>x.id===base.id);
 if(!l||!isMine(user,l)||!canEdit(user,l)||l.workst==='Done')throw Error('هذا السجل غير متاح للتعديل');
 if(!NitaqCrmSafety.equal(l,base))throw Error('تغيّر السجل. افتحه من جديد لمراجعة التحديث.');
 if(item.kind==='cycle'){
  const log=designEntries(l),{since,last}=designState(l);
  if(!item.id||log.some(e=>e.id===item.id)||!allowedDesignEvents(since).includes(item.event))throw Error('راجع تسلسل أحداث التصميم');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||addDays(item.date,0)!==item.date||item.date>todayISO()||item.date<(last?.date||'')||!item.note||item.note.length>500)throw Error('راجع التاريخ والملاحظة');
  const entry={id:item.id,date:item.date,event:item.event,note:item.note,byId:user.id,at:new Date().toISOString()};
  return {...db,leads:db.leads.map(x=>x.id===l.id?{...l,crmDesignLog:[...log,entry],crmActivityLabel:item.event+' · '+entry.at}:x)};
 }
 const entries=activities(l),old=entries.find(x=>x.id===item.id);
 const visit=item.kind==='visit';
 if(old&&(!visit||old.kind!=='visit'||old.status>=2))throw Error('السجل مغلق');
 if(visit){
  if(!item.date||!item.time||!item.place||!item.purpose||!db.users.some(u=>u.id===item.staff&&u.active!==false))throw Error('أكمل الموعد والمسؤول والموقع والغرض');
  if(item.status<2&&db.leads.some(x=>isMine(user,x)&&activities(x).some(y=>y.kind==='visit'&&y.id!==item.id&&y.status<2&&y.staff===item.staff&&y.date===item.date&&y.time===item.time)))throw Error('المسؤول لديه معاينة بنفس الموعد');
  if(item.status>=2&&!item.note)throw Error('سجّل النتيجة والخطوة التالية أو سبب الإلغاء');
  if(item.status===2){
   if(!(Date.parse(item.date+'T'+item.time+':00+04:00')<=Date.now()))throw Error('لا يمكن إكمال زيارة قبل موعدها');
   if(item.checks.length!==5||item.checks.some(x=>![1,2,3].includes(x)))throw Error('راجع البنود الخمسة');
   if((item.checks[1]===1||item.checks[2]===1)&&!item.reference)throw Error('أدخل مرجع الصور أو القياسات');
  }
 }else if(!['2D','3D'].includes(item.kind)||!item.reference||!drawingSteps.includes(item.stage))throw Error('راجع بيانات الإصدار');
 const entry={...item,byId:user.id,at:new Date().toISOString()};
 if(!visit)entry.number=entries.filter(x=>x.kind===item.kind).length+1;
 const changed={...l,crmActivityLabel:(visit?visitLabels[item.status]+' '+item.date:item.kind+' R'+entry.number+' '+item.stage)+' · '+entry.at,crmActivities:old?entries.map(x=>x.id===item.id?entry:x):[...entries,entry]};
 let inter=db.inter;
 if(visit&&item.status===2){
  inter=[...inter,{id:uid(),leadId:l.id,visitId:item.id,date:item.date,channel:'زيارة موقع',outcome:item.checks.includes(2)?'تحتاج متابعة':'تمت المعاينة',note:item.purpose+' · '+item.note,byId:user.id}];
  if(!l.lastDate||l.lastDate<item.date)changed.lastDate=item.date;
 }
 return {...db,inter,leads:db.leads.map(x=>x.id===l.id?changed:x)};
}
function FieldDesk({db,me,apply,initialId,sb}){
 const [sel,select]=useState(initialId||''),[q,search]=useState(''),[mode,filter]=useState('all'),[draft,edit]=useState(null),[error,warn]=useState('');
 const leads=db.leads.filter(l=>isMine(me,l)),names=cIdx(db);
 const title=l=>[l.sketchNo,l.projectNo,names.get(l.clientId)?.name].filter(Boolean).join(' · ');
 const current=leads.find(l=>l.id===sel);
 const rows=leads.filter(l=>(!sel||sel===l.id)&&officeFind(title(l)).includes(officeFind(q))).flatMap(l=>activities(l).map(e=>({l,e}))).filter(({e})=>mode==='all'||mode===e.kind||mode==='due'&&e.kind==='visit'&&e.status<2&&e.date<=todayISO()).sort((a,b)=>b.e.date.localeCompare(a.e.date));
 const start=(l,e)=>{warn('');edit({base:l,e})};
 const submit=event=>{
  event.preventDefault();
  const f=new FormData(event.target),val=k=>String(f.get(k)||'').trim();
  const {base,e}=draft;
  const item={id:e.id||uid(),kind:val('kind'),reference:val('reference'),date:todayISO()};
  if(e.kind==='visit'){
   for(const k of ['date','time','staff','place','purpose','note'])item[k]=val(k);
   item.status=Number(val('status'));item.checks=visitSteps.map((_,i)=>Number(val('step'+i)));
  }else item.stage=val('stage');
  try{if(apply(base,item)){edit(null);filter('all');search('');select(base.id)}else warn('لم يُحفظ التعديل. راجع حالة الاتصال.')}catch(err){warn(err.message)}
 };
 if(draft){
  const {base,e}=draft,visit=e.kind==='visit';
  const input=(key,label,type='text',required=true)=><label>{label}<input className="in" name={key} type={type} required={required} defaultValue={e[key]||(key==='date'?todayISO():'')} maxLength={500}/></label>;
  return <div className="wrap"><form className="card fieldForm" onChange={()=>warn("")} onSubmit={submit}>
   <h3>{visit?'معاينة الموقع':'إصدار مخطط'} · {title(base)}</h3>
   {visit?<><input type="hidden" name="kind" value="visit"/>
    {input('date','التاريخ','date')}{input('time','الوقت بتوقيت دبي','time')}
    <label>المسؤول<select className="in" name="staff" required defaultValue={e.staff||base.engineerId||me.id}>{db.users.filter(u=>u.active!==false).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label>الحالة<select className="in" name="status" defaultValue={e.status||0}>{visitLabels.map((x,i)=><option key={x} value={i}>{x}</option>)}</select></label>
    {input('place','الموقع')}{input('purpose','الغرض')}
    {visitSteps.map((x,i)=><label key={x}>{x}<select className="in" name={'step'+i} defaultValue={e.checks?.[i]||0}>{['لم يُراجع','تم','يحتاج متابعة','لا ينطبق'].map((t,j)=><option key={t} value={j}>{t}</option>)}</select></label>)}
    {input('note','النتيجة والخطوة التالية أو سبب الإلغاء','text',false)}
   </>:<><label>نوع المخطط<select className="in" name="kind"><option>2D</option><option>3D</option></select></label><label>الإجراء<select name="stage" className="in">{drawingSteps.map(t=><option key={t}>{t}</option>)}</select></label></>}
   {input('reference',visit?'مرجع الصور أو القياسات':'مرجع المخطط أو ملاحظات المراجعة','text',!visit)}
   <p className="hint">يظهر المرجع لمن يمكنه قراءة الاسكتش. لا يغيّر الإسناد أو الاعتمادات.</p>
   {error&&<p className="warn" role="alert">{error}</p>}
   <div><button className="btn gold">حفظ</button> <button type="button" className="btn ghost" onClick={()=>edit(null)}>إلغاء</button></div>
  </form></div>
 }
 return <div className="wrap"><div className="dayTools">
  <input className="in" type="search" placeholder="بحث بالاسم أو الرقم" aria-label="بحث بالاسم أو الرقم" value={q} onChange={e=>{search(e.target.value);select('')}}/>
  <select className="in" aria-label="الاسكتش" value={sel} onChange={e=>select(e.target.value)}><option value="">كل السجلات · اختر للإضافة</option>{leads.filter(l=>officeFind(title(l)).includes(officeFind(q))).map(l=><option key={l.id} value={l.id}>{title(l)}</option>)}</select>
  {current&&canEdit(me,current)&&current.workst!=='Done'&&<><button className="btn gold" onClick={()=>start(current,{kind:'visit'})}>+ معاينة</button><button className="btn ghost" onClick={()=>start(current,{kind:'2D'})}>+ إصدار مخطط</button></>}
 </div><div className="dayTabs">{[['all','الكل'],['due','معاينات مستحقة'],['visit','الزيارات'],['2D','2D'],['3D','3D']].map(([k,t])=><button key={k} className={'btn '+(mode===k?'gold':'ghost')} aria-pressed={mode===k} onClick={()=>filter(k)}>{t}</button>)}</div>
 {current&&<DesignCycle key={current.id} lead={current} db={db} me={me} apply={apply}/>}
 {current&&<ProjectJump lead={current}/>}
 {current&&sb&&<DrawingRoom key={current.id+':'+me.id} lead={current} sb={sb} me={me}/>}
 {!rows.length&&<p className="card empty">لا توجد نتائج. اختر اسكتشًا لإضافة معاينة أو إصدار.</p>}
 {rows.map(({l,e})=><article className="card fieldItem" key={e.id}>
 <h3>{title(l)}</h3><p>{e.date} · {e.kind==='visit'?visitLabels[e.status]+' · '+e.time+' · '+uName(db,e.staff):<><bdi dir="ltr">{e.kind} R{e.number}</bdi> · {e.stage}</>}</p>
 {e.kind==='visit'&&<details><summary>{e.place} · {e.purpose}</summary>{visitSteps.map((x,i)=><p key={x}>{x} · {['لم يُراجع','تم','يحتاج متابعة','لا ينطبق'][e.checks[i]]}</p>)}{e.note}</details>}
 <p>{e.reference}</p><small>سجّلها {uName(db,e.byId)}</small>
 {e.kind==='visit'&&e.status<2&&canEdit(me,l)&&l.workst!=='Done'&&<button className="btn ghost sm" onClick={()=>start(l,e)}>تحديث الزيارة</button>}
 </article>)}</div>
}

const extraFields={area:'المنطقة',emirate:'الإمارة',source:'المصدر',mainType:'النوع الرئيسي',subType:'النوع الفرعي',refBy:'الإحالة'};
const extraValue=(r,key)=>String((['source','refBy'].includes(key)?r.c:r.l)[key]||'غير محدد');
const orderedColumns=ids=>[...new Set(['name',...ids.filter(k=>['proj','sk'].includes(k)),...ids.filter(k=>!['name','proj','sk','act'].includes(k)),'act'])].map(id=>COLS.find(c=>c.id===id)).filter(Boolean);
function RecordTools({db,rows,pageRows,vis,toast,batch,me,archived}){
 const [key,setKey]=useState('required'),[value,pick]=useState(''),[marked,mark]=useState([]);
 const team=db.users.filter(u=>u.active!==false).map(u=>({id:u.id,l:u.name}));
 const options=key==='required'?REQUIRED:key==='workst'?WORKST:team;
 const selected=rows.filter(r=>marked.includes(r.l.id));
 async function download(excel){
  try{
   const columns=vis.filter(x=>x.id!=='act'),data=[columns.map(c=>c.l),...(excel?rows:pageRows).map(r=>columns.map(c=>String(printCell(c.id,r,db)??'')))];
   let blob;
   if(excel){
    if(!window.ExcelJS)return toast('مكتبة Excel غير متاحة حاليًا');
    const wb=new window.ExcelJS.Workbook(),sheet=wb.addWorksheet('CRM',{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
    sheet.addRows(data);sheet.getRow(1).font={bold:true};sheet.columns.forEach(c=>c.width=22);
    blob=new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
   }else{
    const safe=t=>'"'+(/^[\s\u200b\ufeff]*[=+@-]/.test(t)?"'":'')+t.replace(/"/g,'""')+'"';
    blob=new Blob(['\ufeff',data.map(row=>row.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
   }
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='CRM-'+todayISO()+(excel?'.xlsx':'.csv');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch(err){toast(err.message)}
 }
 return <div className="dayTools">
 {can(me,'data')&&<><button className="btn sm ghost" onClick={()=>download(false)}>CSV للصفحة</button><button className="btn sm ghost" onClick={()=>download(true)}>Excel للنتائج</button></>}
 {me.role==='owner'&&!archived&&batch&&<details className="bulk"><summary>تعديل جماعي · {selected.length}</summary>
 <div className="dayTools"><select aria-label="الحقل" className="in" value={key} onChange={e=>{setKey(e.target.value);pick('')}}>{Object.entries({required:'المطلوب',workst:'حالة العمل',ownerId:'المسؤول',engineerId:'المهندس'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <select aria-label="القيمة" className="in" value={value} onChange={e=>pick(e.target.value)}><option value="">اختر قيمة</option>{options.map(o=><option key={o.id||o} value={o.id||o}>{dsp(o.l||o)}</option>)}</select>
 <button className="btn sm ghost" onClick={()=>mark(rows.map(r=>r.l.id))}>كل النتائج</button><button className="btn sm ghost" onClick={()=>mark([])}>مسح التحديد</button></div>
 <div className="bulkList">{rows.map(({l,c})=><label key={l.id}><input type="checkbox" checked={marked.includes(l.id)} onChange={e=>mark(e.target.checked?[...marked,l.id]:marked.filter(x=>x!==l.id))}/> {l.sketchNo} · {c.name}</label>)}</div>
 <button className="btn gold" disabled={!value||!selected.length} onClick={()=>{if(confirm('تعديل '+selected.length+' سجل إلى '+(options.find(o=>o.id===value)?.l||dsp(value))+'؟')&&batch(selected,key,value))mark([])}}>تطبيق على المحدد</button>
 </details>}
 </div>
}
function CrmLens({db,open}){
 const [dim,setDim]=useState('engineerId'),[choice,choose]=useState(null),[start,from]=useState(''),[end,to]=useState('');
 const names=cIdx(db),groups=new Map();
 for(const l of db.leads){
  const date=String(l.createdAt||'').slice(0,10);
  if((start&&date<start)||(end&&(!date||date>end)))continue;
  const c=names.get(l.clientId)||{};
  const label=dim==='grade'?gradeOf(l.grade).l:dim.endsWith('Id')?uName(db,l[dim]):extraFields[dim]?extraValue({l,c},dim):l[dim];
  const k=label||'غير محدد';if(!groups.has(k))groups.set(k,[]);groups.get(k).push({l,c});
 }
 const all=[...groups].sort((a,b)=>b[1].length-a[1].length);
 return <section className="card lens"><div className="dayTools"><h3>تحليل السجلات</h3><select className="in" aria-label="تجميع حسب" value={dim} onChange={e=>{setDim(e.target.value);choose(null)}}>{Object.entries({engineerId:'المهندس',ownerId:'المسؤول',grade:'الجدية',workst:'الحالة',required:'المطلوب',...extraFields}).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>
 <label>إنشاء من <input type="date" value={start} onChange={e=>from(e.target.value)}/></label><label>إلى <input type="date" value={end} onChange={e=>to(e.target.value)}/></label></div>
 <details><summary>مقارنة الأداء والتحويل</summary><div className="scroll"><table><thead><tr>{['المجموعة','العدد','موقّع','نشط','غير فعال','تحويل المحسوم','متوسط أيام التوقيع'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{all.map(([k,rs])=>{
 const win=rs.filter(({l})=>l.grade==='proj'),lost=rs.filter(({l})=>l.grade==='dead').length;
 const days=win.map(({l})=>{const at=l.gradeLog?.find(h=>h.g==='proj')?.date;return at&&l.createdAt?diffDays(at,l.createdAt.slice(0,10)):NaN}).filter(n=>Number.isFinite(n)&&n>=0);
 return <tr key={k}><td><button className="btn sm ghost" onClick={()=>choose(k)}>{dsp(k)}</button></td><td>{rs.length}</td><td>{win.length}</td><td>{rs.filter(({l})=>gradeOf(l.grade).live).length}</td><td>{lost}</td><td>{win.length+lost?Math.round(win.length*100/(win.length+lost))+'%':'—'}</td><td>{days.length?Math.round(days.reduce((a,b)=>a+b,0)/days.length):'—'}</td></tr>
 })}</tbody></table></div></details>
 <div className="lensBars">{all.map(([k,rs])=><button key={k} aria-pressed={choice===k} onClick={()=>choose(choice===k?null:k)}><span>{dsp(k)}</span><meter min="0" max={all[0][1].length} value={rs.length}/><b>{rs.length}</b></button>)}</div>
 {!all.length&&<p>لا توجد سجلات في الفترة المحددة</p>}
 {groups.has(choice)&&<div className="bulkList">{groups.get(choice).map(({l,c})=><button key={l.id} className="btn ghost sm" onClick={()=>open(l)}>{l.sketchNo} · {c.name} · {l.nextDate||'بدون موعد'}</button>)}</div>}
 </section>
}
function FollowBrief({db,l,client}){
 const last=(db.inter||[]).filter(i=>i.leadId===l.id).sort((a,b)=>String(b.date).localeCompare(a.date))[0];
 const lead=db.leads.find(x=>x.id===l.id)||l;
 const entries=activities(lead);
 const next=entries.filter(e=>e.kind==='visit'&&e.status<2).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0];
 const [msg,write]=useState('');
 const texts=['نرجو تأكيد موعد المتابعة'+(l.nextDate?' يوم '+l.nextDate:'')+'.','هل يناسبكم تحديد موعد لمعاينة الموقع؟','نرجو موافاتنا بملاحظاتكم على المخطط.'];
 const drawings=entries.filter(e=>['2D','3D'].includes(e.kind));
 return <section className="fieldItem">
  <h3>ملخص المتابعة</h3><ProjectJump lead={lead}/>
  {designState(lead).last&&<p>آخر حدث تصميم · {designState(lead).last.date} · {designState(lead).last.event} · {designState(lead).last.note}</p>}
  <p>{l.workst||'الحالة غير محددة'} · {dsp(l.required)||'المطلوب غير محدد'} · {uName(db,l.engineerId)||'غير مسند'}</p>
  <p>آخر تواصل موثّق · {last?[last.date,last.channel,last.note].filter(Boolean).join(' · '):'لا يوجد'}</p>
  <p>المتابعة · {l.nextDate||'غير محددة'} · التسليم · {l.deliverDate||'غير محدد'}</p>
  {l.snoozeReason&&l.snoozed>0&&<p>سبب التأجيل · {l.snoozeReason}</p>}
  {next&&<p>المعاينة · {next.date} · {next.time} · {next.place} · {uName(db,next.staff)}</p>}
  <details><summary>مقارنة مراجع الإصدارات · {drawings.length}</summary>
   {drawings.map(e=><p key={e.id}><bdi dir="ltr">{e.kind} R{e.number}</bdi> · {e.date} · {e.stage} · {e.reference}</p>)}
  </details>
  <h3>مسودة للتواصل اليدوي</h3>
  <select className="in" aria-label="غرض الرسالة" onChange={e=>write(e.target.value?'أهلًا '+client.name+'، بخصوص '+(l.projectNo?'المشروع '+l.projectNo:'الاسكتش '+l.sketchNo)+'، '+e.target.value:'')}>
  <option value="">اختر الغرض</option>{texts.map(t=><option key={t}>{t}</option>)}</select>
  <textarea rows="4" aria-label="مسودة الرسالة" className="in" value={msg} onChange={e=>write(e.target.value)}/>
  <p className="hint">انسخ النص بعد المراجعة. لا يُحفظ ولا يُرسل تلقائيًا.</p>
 </section>
}
function Agenda({db,me,open,field,moveGrade,sb}){
 const dragged=useRef(null);
 const movable=l=>!!moveGrade&&!!l&&gradeOf(l.grade).live&&!l.projectNo&&canEdit(me,l)&&l.workst!=='Done';
 const change=(l,g)=>{
  if(movable(l)&&g.live&&l.grade!==g.id&&confirm('نقل '+name(l)+' إلى '+g.l+'؟'))moveGrade(l,g.id);
 };
 const [mode,tab]=useState(sb?'meetings':'calendar'),[date,day]=useState(todayISO()),[user,person]=useState(''),[q,search]=useState('');
 const people=cIdx(db),name=l=>(people.get(l.clientId)?.name||'—')+' · '+l.sketchNo;
 const matched=db.leads.filter(l=>isMine(me,l)&&officeFind(name(l)+' '+(l.projectNo||'')).includes(officeFind(q)));
 const leads=matched.filter(l=>l.workst!=='Done');
 const today=todayISO(),end=addDays(today,6);
 const activeStaff=db.users.filter(u=>u.active!==false);
 const disabledStaff=new Set(db.users.filter(u=>u.active===false).map(u=>u.id));
 useEffect(()=>{if(user&&!db.users.some(u=>u.id===user&&u.active!==false))person('')},[user,db.users]);
 const events=leads.flatMap(l=>[
  ...(gradeOf(l.grade).live&&l.nextDate?[{l,date:l.nextDate,what:'متابعة',who:l.ownerId}]:[]),
  ...(l.deliverDate&&l.workst!=='جاهز'?[{l,date:l.deliverDate,what:'تسليم',who:l.engineerId}]:[]),
  ...activities(l).filter(e=>e.kind==='visit'&&e.status<2).map(e=>({l,date:e.date,what:'معاينة '+e.time,who:e.staff,visit:true}))
 ]).map(e=>({...e,who:e.who&&!disabledStaff.has(e.who)?e.who:null})).filter(e=>!user||e.who===user).sort((a,b)=>a.date.localeCompare(b.date)||a.what.localeCompare(b.what));
 const week=Array.from({length:7},(_,i)=>addDays(date,i));
 const first=date.slice(0,7)+'-01';
 const offset=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;
 const month=Array.from({length:31},(_,i)=>addDays(first,i)).filter(d=>d.slice(0,7)===first.slice(0,7));
 const step=n=>day(mode==='month'?(n>0?addDays(month.at(-1),1):addDays(first,-1).slice(0,7)+'-01'):addDays(date,n*7));
 const historical=matched.filter(l=>!user||l.engineerId===user||l.ownerId===user);
 const selected=historical.filter(l=>l.workst!=='Done');
 const waiting=selected.filter(l=>designState(l).since);
 const row=l=><button className="btn ghost" key={l.id} onClick={()=>open(l)}>{name(l)} · {dsp(l.required)||'—'} · {l.nextDate||l.deliverDate||'بدون موعد'}</button>;
 return <div className="wrap">
 {mode!=='meetings'&&<div className="dayTools"><input className="in" type="search" placeholder="بحث بالاسم أو رقم الاسكتش أو المشروع" value={q} onChange={e=>search(e.target.value)}/>
 <select className="in" aria-label="تصفية الموظفين" value={user} onChange={e=>person(e.target.value)}><option value="">كل الموظفين</option>{activeStaff.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select>
  {['calendar','month','load'].includes(mode)&&<>
 <button className="btn ghost" onClick={()=>step(-1)}>السابق</button>
 <label>{mode==='month'?'تاريخ العرض':'بداية الأسبوع'} <input className="in" type="date" value={date} onChange={e=>day(e.target.value||todayISO())}/></label>
 <button className="btn ghost" onClick={()=>day(todayISO())}>اليوم</button>
 <button className="btn ghost" onClick={()=>step(1)}>التالي</button></>}</div>}
 {mode!=='meetings'&&<div className="crmStats officeStats">
 {[[selected.filter(l=>l.grade==='vimp').length,'على التوقيع','pipeline'],[selected.filter(l=>l.projectNo).length,'مشاريع بأرقام','projects'],[events.filter(e=>e.date>=today&&e.date<=end).length,'من اليوم حتى '+end,'calendar'],[waiting.length,'بانتظار العميل','waiting'],[events.filter(e=>e.date<todayISO()).length,'مواعيد متأخرة','overdue']].map(([n,t,k])=><button key={k} onClick={()=>{if(k==='calendar')day(today);tab(k)}}><span>{t}</span><strong>{n}</strong></button>)}
 </div>}
 <div className="dayTabs">{[...(sb?[['meetings','اجتماعات المكتب']]:[]),['summary','نظرة عامة'],['calendar','الأسبوع'],['month','الشهر'],['projects','المشاريع'],['timeline','خط التسليم'],['cycle','دورة التصميم'],['waiting','انتظار العميل'],['overdue','المتأخرة'],['ask','اسأل السجل'],['load','عبء العمل'],['pipeline','الفرص'],['alerts','تنبيهات البيانات']].map(([id,t])=><button className={'btn '+(mode===id?'gold':'ghost')} key={id} aria-pressed={mode===id} onClick={()=>tab(id)}>{t}</button>)}</div>
 {mode==='meetings'&&<OfficeMeetings db={db} me={me} sb={sb}/>}
 {['summary','projects','timeline','cycle','waiting','ask','overdue'].includes(mode)&&<OfficeInsights key={mode} {...{selected:mode==='waiting'?waiting:selected,historical,events,open,db,me,mode,field}}/>}
 <div className={'agendaGrid '+(mode==='month'?'monthGrid':mode==='pipeline'?'opportunityGrid':'')}>
 {mode==='month'&&Array.from({length:offset},(_,i)=><div className="monthSpace" aria-hidden="true" key={i}/>)}
 {['month','calendar'].includes(mode)&&(mode==='month'?month:week).map(d=><article data-day={d} aria-current={d===todayISO()?'date':undefined} className="card fieldItem" key={d}><h3>{new Date(d+'T12:00:00Z').toLocaleDateString('ar-EG',{weekday:'long',timeZone:'Asia/Dubai'})} · {d}</h3>
 {!events.some(e=>e.date===d)&&<p>لا مواعيد</p>}{events.filter(e=>e.date===d).map((e,i)=><button key={i} className="btn ghost" onClick={()=>e.visit?field(e.l.id):open(e.l)}>{e.what} · {name(e.l)} · {uName(db,e.who)||(e.who?'الموظف غير ظاهر':'غير مسند')}</button>)}</article>)}
 {mode==='load'&&[...new Set(events.map(e=>e.who))].map(id=>{const list=events.filter(e=>e.who===id);return <article key={JSON.stringify(id)} className="card fieldItem"><h3>{uName(db,id)||(id?'الموظف غير ظاهر':'غير مسند')}</h3><p>متأخر {list.filter(e=>e.date<todayISO()).length} · الأسبوع المعروض {list.filter(e=>week.includes(e.date)).length}</p>{list.filter(e=>week.includes(e.date)||e.date<todayISO()).map((e,i)=><button className="btn ghost" key={i} onClick={()=>open(e.l)}>{e.date} · {e.what} · {name(e.l)}</button>)}</article>})}
 {mode==='load'&&!events.length&&<p>لا مواعيد</p>}
 {mode==='pipeline'&&GRADES.map(g=>{const entries=selected.filter(l=>l.grade===g.id);return <article className="card fieldItem" key={g.id} onDragOver={e=>{if(g.live&&dragged.current)e.preventDefault()}} onDrop={e=>{e.preventDefault();change(dragged.current,g);dragged.current=null}}>
 <h3>{g.l} · {entries.length}</h3>{entries.map(l=><div className="opCard" key={l.id} draggable={movable(l)}
 onDragStart={e=>{dragged.current=l;e.dataTransfer.setData('text/plain','CRM');e.dataTransfer.effectAllowed='move'}} onDragEnd={()=>{dragged.current=null}}>
 {row(l)}{movable(l)&&<select className="in" aria-label={'تغيير جدية '+name(l)} value={l.grade} onChange={e=>change(l,gradeOf(e.target.value))}>{GRADES.filter(x=>x.live).map(x=><option key={x.id} value={x.id}>{x.l}</option>)}</select>}</div>)}</article>})}
 {mode==='alerts'&&[['بدون موعد',l=>gradeOf(l.grade).live&&!l.nextDate],['بدون مهندس نشط',l=>!db.users.some(u=>u.active!==false&&u.id===l.engineerId)],['تأجيل متكرر',l=>l.snoozed>=3],['مراجعة الربط',l=>Boolean(l.projectNo)!==(l.grade==='proj')]].map(([t,match])=><article key={t} className="card fieldItem"><h3>{t} · {selected.filter(match).length}</h3>{selected.filter(match).map(row)}</article>)}
 </div></div>
}
async function drawingCanvas(bytes,type,canvas,page=1){
 const ctx=canvas.getContext('2d');
 if(type==='application/pdf'){
  const pdf=await import('../vendor/pdfjs-6/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc=new URL('../vendor/pdfjs-6/pdf.worker.min.mjs',document.baseURI).href;
  const task=pdf.getDocument({data:bytes.slice(),isEvalSupported:false,useWasm:false,maxImageSize:20000000,disableFontFace:true});
  try{
   const doc=await task.promise, sheet=await doc.getPage(page);
   const raw=sheet.getViewport({scale:1}),viewport=sheet.getViewport({scale:Math.min(3,2200/Math.max(raw.width,raw.height))});
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   await sheet.render({canvasContext:ctx,viewport}).promise;
   return doc.numPages;
  }finally{await task.destroy()}
 }
 if(!['image/jpeg','image/png'].includes(type))throw Error();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
 let w=0,h=0;
 if(type==='image/png'){
  if(v.getUint32(0)!==0x89504e47||v.getUint32(12)!==0x49484452)throw Error();
  w=v.getUint32(16);h=v.getUint32(20);
 }else{
  if(v.getUint16(0)!==0xffd8)throw Error();
  for(let i=2;i<bytes.length;){
   if(bytes[i++]!==255)throw Error();
   while(bytes[i]===255)i++;
   const marker=bytes[i++],len=v.getUint16(i);
   if(len<2||marker===218||marker===217)throw Error();
   if([192,193,194].includes(marker)){h=v.getUint16(i+3);w=v.getUint16(i+5);break}
   i+=len;
  }
 }
 if(!w||!h||w*h>25000000||Math.max(w,h)>20000)throw Error();
 const image=await createImageBitmap(new Blob([bytes],{type}));
 try{
  if(image.width*image.height>25000000)throw Error();
  const scale=Math.min(1,2200/Math.max(image.width,image.height));
  canvas.width=Math.ceil(image.width*scale);canvas.height=Math.ceil(image.height*scale);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return 1;
 }finally{image.close()}
}
function DrawingRoom({sb,me,lead}){
 const revisions=activities(lead).filter(e=>['2D','3D'].includes(e.kind));
 const [stored,set]=useState([]),[reload,refresh]=useState(0),[message,notify]=useState(''),[busy,wait]=useState(false);
 const [ids,pick]=useState([]),[images,view]=useState([]),[zoom,size]=useState(100),[overlay,layer]=useState(false),[alpha,blend]=useState(50);
 const [cad,setCad]=useState(null);
 const editOriginal=canEdit(me,lead);
 useEffect(()=>{
  let active=true;
  setCad(null);
  if(editOriginal)sb.from('nitaq_crm_cad').select('revision_id').eq('lead_id',lead.id).then(({data,error})=>{
   if(active)setCad(error?false:data.map(row=>row.revision_id));
  });
  return ()=>{active=false};
 },[editOriginal,reload,lead.id,me.authId]);
 async function original(e,file){
  if(busy)return;
  wait(true);notify('');
  try{
   await verify();
   if(file){
    if(!/\.dwg$/i.test(file.name)||file.size<1024||file.size>5242880)throw Error('اختر ملف DWG من 1 كيلوبايت حتى 5 ميجابايت.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!/^AC10(12|14|15|18|21|24|27|32)$/.test(String.fromCharCode(...bytes.slice(0,6))))throw Error('توقيع الملف غير مدعوم. راجع إصدار DWG.');
    if(!confirm('إرفاق '+file.name+' بالإصدار '+label(e)+'؟ لا يمكن استبدال الأصل بعد رفعه.'))return;
    let raw='';
    for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    await verify();
    const {error}=await sb.from('nitaq_crm_cad').insert({lead_id:lead.id,revision_id:e.id,payload:btoa(raw)});
    refresh(n=>n+1);
    if(error)throw Error(error.code==='23505'?'سبق إرفاق الأصل بهذا الإصدار.':'لم يتأكد رفع الأصل. حدّث الملفات قبل المحاولة مجددًا.');
    notify('تم حفظ أصل DWG');
   }else{
    const {data,error}=await sb.from('nitaq_crm_cad').select('payload').eq('lead_id',lead.id).eq('revision_id',e.id).single();
    if(error)throw Error('تعذّر تنزيل الأصل. راجع الاتصال والصلاحية.');
    await verify();
    download({bytes:Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0)),id:e.id,type:'application/octet-stream'});
   }
  }catch(err){notify(err.message)}finally{wait(false)}
 }
 const files=[...stored.map(x=>({id:x.revision_id,kind:x.kind,number:x.revision_number,reference:x.revision_reference})),...revisions.filter(e=>!stored.some(x=>x.revision_id===e.id))];
 const live=useRef(false);
 useEffect(()=>{
  live.current=true;let active=true;
  sb.from('nitaq_crm_drawings').select('revision_id,kind,revision_number,revision_reference,created_at').eq('lead_id',lead.id).then(({data,error})=>{
   if(active){view([]);pick([]);if(error)notify('تعذرت قراءة قائمة الملفات. تحقق من الاتصال والصلاحية.');else set(data)}
  });
  return ()=>{active=false;live.current=false};
 },[reload]);
 const label=e=>e.kind+' R'+e.number+' · '+e.reference;
 const verify=async()=>{
  const user=await sb.auth.getUser();
  if(!live.current||!me.authId||user.data?.user?.id!==me.authId)throw Error('تغيّر الحساب. أعد فتح السجل.');
 };
 async function upload(e,file){
  if(!file||busy)return;
  wait(true);notify('');
  try{
   if(!file.size||file.size>2097152||!['image/png','image/jpeg','application/pdf'].includes(file.type))throw Error('اختر PDF أو PNG أو JPEG حتى 2 ميجابايت');
   const bytes=new Uint8Array(await file.arrayBuffer());
   try{await drawingCanvas(bytes,file.type,document.createElement('canvas'))}catch{throw Error('تعذرت قراءة المخطط. راجع الملف وكلمة الحماية أو استخدم صورة.')}
   let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
   await verify();
   const {error}=await sb.from('nitaq_crm_drawings').insert({lead_id:lead.id,revision_id:e.id,kind:e.kind,revision_number:String(e.number??''),revision_reference:String(e.reference??''),file_type:file.type,payload:btoa(raw)});
   if(error)throw Error(error.code==='23505'?'سبق إرفاق ملف بهذا الإصدار. أنشئ إصدارًا جديدًا.':'لم يتأكد الرفع. تأكد من حفظ الإصدار والصلاحية ثم حدّث القائمة.');
   notify('تم رفع الملف لهذا الإصدار');
  }catch(err){notify(err.message)}finally{wait(false);refresh(n=>n+1)}
 }
 async function load(chosen,page=1){
  wait(true);notify('');view([]);
  try{
   await verify();
   const out=await Promise.all(chosen.map(async id=>{
    const {data,error}=await sb.from('nitaq_crm_drawings').select('payload,file_type').eq('lead_id',lead.id).eq('revision_id',id).single();
    if(error)throw Error();
    const canvas=document.createElement('canvas'),bytes=Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0));
    const pages=await drawingCanvas(bytes,data.file_type,canvas,page);
    return {id,canvas,pages,page,bytes,type:data.file_type};
   }));
   await verify();view(out);
  }catch{notify('تعذر فتح المخطط أو الصفحة المطلوبة. راجع الاتصال والصلاحية.')}finally{wait(false)}
 }
 function download(x){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([x.bytes],{type:x.type}));
  a.download='NITAQ-'+lead.sketchNo+'-'+x.id+'.'+(x.type==='application/octet-stream'?'dwg':x.type.split('/')[1]);
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 return <section className="card fieldItem drawings">
 <h3>ملفات المخططات · {lead.sketchNo}</h3>
 <p>أرفق معاينة PDF أو صورة حتى 2 ميجابايت بعد حفظ الإصدار. يراها من يملك قراءة الاسكتش. للتعديل أنشئ إصدارًا جديدًا. لا يمكن حذف السجل المرفق، استخدم الأرشيف.</p>
 <button className="btn ghost sm" disabled={busy} onClick={()=>{notify('');refresh(n=>n+1)}}>تحديث الملفات</button>
 {editOriginal&&<p>{cad===false?'تعذرت قراءة الأصول. اضغط تحديث الملفات.':'بعد حفظ المعاينة، يمكنك إرفاق أصل DWG حتى 5 ميجابايت. المقارنة للمعاينات فقط.'}</p>}
 {files.map(e=><div className="fileRow"  key={e.id}>
 {stored.some(x=>x.revision_id===e.id&&x.kind===e.kind)?<label><input type="checkbox" checked={ids.includes(e.id)} disabled={busy||ids.length===2&&!ids.includes(e.id)} onChange={ev=>{view([]);pick(ev.target.checked?[...ids,e.id]:ids.filter(id=>id!==e.id))}}/> <bdi>{label(e)}</bdi></label>:<><bdi>{label(e)}</bdi>{canEdit(me,lead)&&lead.workst!=='Done'&&<input aria-label={'رفع '+label(e)} disabled={busy} type="file" accept="application/pdf,image/jpeg,image/png" onChange={ev=>{upload(e,ev.target.files[0]);ev.target.value=''}}/>}</>}
 {editOriginal&&Array.isArray(cad)&&stored.some(x=>x.revision_id===e.id)&&(cad.includes(e.id)?
 <button type="button" className="btn ghost sm" disabled={busy} aria-label={'تنزيل DWG '+label(e)} onClick={()=>original(e)}>تنزيل DWG</button>:
 lead.workst!=='Done'&&<label>أصل DWG <input type="file" accept=".dwg" disabled={busy} aria-label={'إرفاق DWG '+label(e)} onChange={ev=>{const f=ev.target.files[0];ev.target.value='';if(f)original(e,f)}}/></label>)}
 </div>)}
 <p role="status">{busy?'جارٍ معالجة الملف…':message}</p>
 <button className="btn gold" disabled={busy||!ids.length} onClick={()=>load(ids)}>{ids.length===2?'مقارنة الإصدارين':'فتح الإصدار'}</button>
 {images.length>0&&<>
 <div className="dayTools"><label>التكبير <input type="range" min="100" max="300" step="10" value={zoom} onChange={e=>size(+e.target.value)}/> {zoom}%</label>
 {images.length===2&&<><label><input type="checkbox" checked={overlay} onChange={e=>layer(e.target.checked)}/> تراكب بصري</label>{overlay&&<label>شفافية المخطط الثاني <input type="range" value={alpha} onChange={e=>blend(+e.target.value)}/></label>}</>}
 <button className="btn ghost" onClick={()=>view([])}>إغلاق المعاينة</button></div>
 <p>المقارنة بصرية حسب عرض الصفحة. اختلاف مقياس الرسم أو الإطار يؤثر في التطابق.</p>
 {images.map(x=><div key={x.id}><bdi>{label(files.find(e=>e.id===x.id)||{kind:'',number:'',reference:x.id})}</bdi> <button className="btn sm ghost" onClick={()=>download(x)}>تنزيل</button></div>)}
 <div className="drawingScroll"><div className="drawingPair" style={{width:zoom+'%',gridTemplateColumns:images.length===2&&!overlay?'1fr 1fr':'1fr'}}>
 {images.map((x,i)=><div key={x.id} style={overlay?{gridArea:'1/1',opacity:i?alpha/100:1}:{}} ref={el=>{if(el)el.replaceChildren(x.canvas)}}/>)}</div></div>
 <div className="dayTools"><button className="btn ghost" disabled={images[0].page===1} onClick={()=>load(ids,images[0].page-1)}>السابقة</button>صفحة {images[0].page} من {Math.min(...images.map(x=>x.pages))}<button className="btn ghost" disabled={images.some(x=>x.page>=x.pages)} onClick={()=>load(ids,images[0].page+1)}>التالية</button></div>
 </>}
 </section>
}

/* ورقة بيانات المشروع بتتفتح في العقود والتكاليف، متعبّية من السجل المفتوح */
const EMIRATE_EN={'الشارقة':'Sharjah','دبي':'Dubai','عجمان':'Ajman','أبوظبي':'Abu Dhabi','أم القيوين':'Umm Al Quwain','رأس الخيمة':'Ras Al Khaimah','الفجيرة':'Fujairah'};
function ProjectSheetButton({lead,client,engineer}){
 if(location.protocol==='file:')return null;
 return <button type="button" className="btn ghost" onClick={()=>{
  const t=v=>String(v||'').trim();
  const vals={ownerName:t(client.name),ownerTel:t(client.phone),projNo:t(lead.projectNo),emirate:t(lead.emirate),emirateEn:EMIRATE_EN[lead.emirate]||'',area:t(lead.area),projType:t(lead.desc),engineer:t(engineer)};
  try{sessionStorage.setItem('nq_sheet',JSON.stringify({sketch:t(lead.sketchNo),vals}))}catch(_){alert('المتصفح مانع التخزين. تعذر فتح الورقة');return}
  if(window.parent!==window){parent.postMessage({type:'nitaq-open-sheet'},location.origin);return}
  window.open('../contracts/index.html');sessionStorage.removeItem('nq_sheet');
 }}>ورقة بيانات المشروع</button>
}

function ProjectJump({lead}){
 if(lead.grade!=='proj'||!lead.projectNo||window.parent===window||location.protocol==='file:')return null;
 return <button type="button" className="btn ghost" onClick={()=>{
  if(!lead.accountingId&&!confirm('لا يوجد معرّف حسابات مرتبط. البحث برقم المشروع فقط؟ راجع المالك قبل المتابعة.'))return;
  parent.postMessage({type:'nitaq-open-engineering',number:String(lead.projectNo),account:String(lead.accountingId||'')},location.origin);
 }}>فتح في متابعة المشاريع · {lead.projectNo}</button>
}

const designEvents=['انتظار العميل','استلام رد العميل','طلب تعديل من العميل','سبب تأخير التسليم','استئناف التصميم'];
const designEntries=l=>Array.isArray(l.crmDesignLog)?l.crmDesignLog:[];
const allowedDesignEvents=since=>designEvents.filter((_,i)=>since?[1,2,3].includes(i):i!==1);
function designState(l){
 const history=designEntries(l);
 let since='',days=0;
 for(const e of history){
  if(e.event===designEvents[0]&&!since)since=e.date;
  if(since&&(e.event===designEvents[1]||e.event===designEvents[2])){days+=Math.max(0,diffDays(e.date,since));since=''}
 }
 if(since)days+=Math.max(0,diffDays(todayISO(),since));
 return {since,days,last:history.at(-1)};
}
function DesignCycle({lead,me,apply,db}){
 const [draft,setDraft]=useState(null),[error,warn]=useState('');
 const {since,days}=designState(lead);
 const history=designEntries(lead);
 const editable=canEdit(me,lead)&&lead.workst!=='Done';
 const stale=draft&&!NitaqCrmSafety.equal(draft,lead);
 const [choice,pickEvent]=useState('');
 const options=allowedDesignEvents(since);
 async function submit(ev){
  ev.preventDefault();
  if(stale||!options.includes(choice))return;
  const data=new FormData(ev.currentTarget);
  try{
   const saved=await apply(draft,{id:uid(),kind:'cycle',date:data.get('date'),event:data.get('event'),note:data.get('note').trim()});
   if(saved!==true)throw Error('لم يُقبل التحديث. راجع حالة الحفظ.');
   setDraft(null);warn('');
  }catch(ex){warn(ex.message)}
 }
 return <section className="card fieldItem">
 <div className="dayTools"><h3>دورة التصميم</h3>
 <span>{since?'بانتظار العميل منذ '+since:'لا يوجد انتظار مفتوح'} · إجمالي الانتظار المسجّل {days} يوم</span>
 {editable&&!draft&&<button className="btn ghost" onClick={()=>{setDraft(lead);pickEvent(options[0])}}>تسجيل حدث</button>}</div>
 {editable&&draft&&<form className="dayTools" onSubmit={submit}>
 <select name="event" aria-label="حدث التصميم" className="in" required value={choice} onChange={e=>pickEvent(e.target.value)}><option value="" disabled>اختر الحدث</option>{options.map(t=><option key={t}>{t}</option>)}</select>
 <input aria-label="تاريخ الحدث" name="date" type="date" className="in" required min={history.at(-1)?.date} max={todayISO()} defaultValue={todayISO()}/>
 <input aria-label="ملاحظة الحدث" name="note" className="in" placeholder="السبب أو مرجع التواصل" maxLength={500} required/>
  {stale&&<div role="alert" className="warn">تغيّر السجل أثناء الكتابة. آخر حدث مسجل · {history.at(-1)?.event||'لا يوجد'} {history.at(-1)?.date} · راجع الحدث والتاريخ قبل الحفظ.
 <button type="button" className="btn ghost" onClick={()=>{setDraft(lead);pickEvent('');warn('')}}>استخدام أحدث نسخة والاحتفاظ بالملاحظة</button></div>}
 <button disabled={!!stale||!options.includes(choice)} className="btn gold">حفظ الحدث</button><button className="btn ghost" type="button" onClick={()=>{setDraft(null);warn('')}}>إلغاء</button>
 {error&&<span role="alert">{error}</span>}</form>}
 {history.length>0&&<details><summary>سجل التصميم · {history.length}</summary>{history.slice().reverse().map(e=><p key={e.id}>{e.date} · {e.event} · {uName(db,e.byId)} — {e.note}</p>)}</details>}
 </section>
}
function OfficeInsights({selected,historical,events,open,db,me,mode,field}){
 const [ask,choose]=useState(mode==='overdue'?2:0);
 const now=todayISO(),clients=cIdx(db);
 const title=l=>[clients.get(l.clientId)?.name,l.sketchNo,l.projectNo].filter(Boolean).join(' · ');
 const hot=selected.filter(l=>l.grade==='vimp');
 const late=events.filter(e=>e.date<now);
 const projects=selected.filter(l=>l.projectNo);
 const list=(rows,detail)=>rows.length?rows.map(l=><button className="btn ghost" key={l.id} onClick={()=>open(l)}>{title(l)} · {detail(l)}</button>):<p>لا توجد سجلات مطابقة</p>;
 if(mode==='projects'||mode==='timeline'){
  const items=projects.slice().sort((a,b)=>(a.deliverDate||'9999').localeCompare(b.deliverDate||'9999'));
  return <section className="card fieldItem officeRows"><h3>{mode==='projects'?'المشاريع المرتبطة':'التسليمات حسب الموعد'} · {items.length}</h3>
  {!items.length&&<p>لا توجد مشاريع بأرقام ضمن النتائج.</p>}
  {items.map(l=><article key={l.id}>
   <button className="btn ghost" onClick={()=>open(l)}>{title(l)}</button>
   <span>{uName(db,l.engineerId)||'بدون مهندس'} · {l.workst||'حالة غير مسجلة'}</span>
   <span>التسليم · {l.deliverDate||'غير محدد'}</span>
   {mode==='timeline'&&<span>المتابعة · {l.nextDate||'غير محددة'}</span>}
   <ProjectJump lead={l}/></article>)}</section>
 }
 if(mode==='cycle'||mode==='waiting')return <section className="card fieldItem officeRows"><h3>{mode==='waiting'?'بانتظار العميل · '+selected.length:'إصدارات المخططات وانتظار العميل'}</h3>
 {selected.length===0&&<p>لا توجد نتائج</p>}
 {selected.map(l=>{const {since,days,last}=designState(l);return <article key={l.id}>
 <button className="btn ghost" onClick={()=>field(l.id)}>{title(l)}</button>
 <bdi>{['2D','3D'].map(k=>k+' × '+activities(l).filter(a=>a.kind===k).length).join(' · ')}</bdi>
 <span>{since?'انتظار منذ '+since:last?.event||'لا توجد أحداث'} · {days} يوم انتظار مسجّل</span></article>})}</section>;
 if(mode==='summary')return <section className="card fieldItem"><h3>حركة السجلات بما فيها الأرشيف</h3>
 {[7,30].map(n=>{const from=addDays(now,1-n),within=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}/.test(s)&&s.slice(0,10)>=from&&s.slice(0,10)<=now;return <p key={n}>آخر {n} أيام · {historical.filter(l=>within(l.createdAt)).length} سجل جديد · {historical.filter(l=>Array.isArray(l.gradeLog)&&l.gradeLog.some(g=>g?.g==='proj'&&within(g.date))).length} سجل انتقل لمشروع</p>})}
 <h3>على التوقيع · {hot.length}</h3>{list(hot,l=>l.nextDate||'بدون موعد')}</section>;
 const questions=['مين الأقرب للتعاقد؟','مين عليه ضغط؟','إيه المتأخر؟','مين محتاج تدخل اليوم؟'];
 if(can(me,'reports'))questions.push('أي مصدر أعلى تحويل؟');
 const counts=new Map(),sources=new Map();
 for(const e of events.filter(e=>e.date<=addDays(now,6)))counts.set(e.who,(counts.get(e.who)||0)+1);
 if(ask===4&&can(me,'reports'))for(const l of historical){
  if(!['proj','dead'].includes(l.grade))continue;
  const k=clients.get(l.clientId)?.source||'غير محدد',s=sources.get(k)||[0,0];
  s[1]++;if(l.grade==='proj')s[0]++;sources.set(k,s)
 }
 return <section className="card fieldItem">{mode!=='overdue'&&<div className="dayTabs">{questions.map((t,i)=><button className={'btn '+(i===ask?'gold':'ghost')} aria-pressed={i===ask} key={t} onClick={()=>choose(i)}>{t}</button>)}</div>}
 <p className="hint">{ask===4?'بحسب النتائج المطابقة بما فيها الأرشيف':'بحسب السجلات المفتوحة المطابقة للفلاتر'} · {now}</p>
 {ask===0&&list(hot,l=>'هام جدًا · '+(l.nextDate||'بدون موعد'))}
 {ask===1&&<><p>المواعيد المتأخرة والمستحقة خلال سبعة أيام</p>{!counts.size&&<p>لا مواعيد</p>}{[...counts].sort((a,b)=>b[1]-a[1]).map(([id,count])=><details key={JSON.stringify(id)}><summary>{uName(db,id)||(id?'الموظف غير ظاهر':'غير مسند')} · {count}</summary>{events.filter(e=>e.who===id&&e.date<=addDays(now,6)).map((e,i)=><button key={i} className="btn ghost" onClick={()=>open(e.l)}>{title(e.l)} · {e.what} · {e.date}</button>)}</details>)}</>}
 {ask===2&&(late.length?late.map((e,i)=><button key={i} className="btn ghost" onClick={()=>open(e.l)}>{title(e.l)} · {e.what} · {e.date} · {uName(db,e.who)||(e.who?'الموظف غير ظاهر':'غير مسند')}</button>):<p>لا يوجد تأخير مسجّل</p>)}
 {ask===3&&list(selected.filter(l=>['today','late','none'].includes(followUp(l).k)),l=>followUp(l).l)}
 {ask===4&&can(me,'reports')&&<><p>المشاريع من إجمالي المشروع وغير الفعّال ضمن النتائج الحالية</p>{!sources.size&&<p>لا توجد نتائج محسومة</p>}{[...sources].sort((a,b)=>b[1][0]/b[1][1]-a[1][0]/a[1][1]).map(([k,[won,n]])=><p key={k}>{k} · {won} من {n} · {Math.round(100*won/n)}%</p>)}</>}
 </section>
}
