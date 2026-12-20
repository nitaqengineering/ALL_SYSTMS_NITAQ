// The server baseline is independent of local undo history and preview filters.
let sharedWorkspace = null;
let sharedWorkspacePending = null;
let sharedWorkspaceRestorePending = null;
let sharedWorkspaceBusy = false;
let sharedWorkspaceQueued = false;
let sharedWorkspaceSaveTimer = null;
let sharedWorkspaceRevision = null;
let sharedWorkspaceActor = null;
let sharedWorkspacePermissions = null;
const localManagerPreview = managerPreview;
const localEngineerPermissions = engineerPermissions;
const localWriteDb = writeDb;
const localRestoreBackup = restoreBackup;
const localOpenActivity = openActivity;
let workspaceInviteBusy=false;

function workspaceGate(message,actions=[]) {
  let overlay=document.getElementById('workspaceGate');
  if(!overlay){
    overlay=document.createElement('section');
    overlay.id='workspaceGate';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-labelledby','workspaceGateTitle');
    const card=document.createElement('div');
    card.className='gate-card';
    overlay.append(card);
    document.body.append(overlay);
  }
  const card=overlay.querySelector('.gate-card');
  card.replaceChildren();
  const brand=document.createElement('div');
  brand.className='gate-brand';
  brand.innerHTML='نطاق<small>NITAQ ENGINEERING</small>';
  const heading=document.createElement('h2');
  heading.id='workspaceGateTitle';
  heading.textContent='متابعة المشاريع';
  const text=document.createElement('p');
  text.textContent=message;
  text.setAttribute('role','status');
  card.append(brand,heading,text);
  for(const [label,action] of actions){
    const button=document.createElement('button');
    button.className='btn';
    button.type='button';
    button.textContent=label;
    button.onclick=action;
    card.append(button);
  }
  document.querySelector('main').inert=true;
  return card;
}

// Routine saves are non-blocking; only errors, conflicts and initial reads use the gate.
function workspaceSaveStatus(message,saving=false) {
  window.NITAQ_SHARED_SAVING=saving;
  for(const id of ['savehint','workspaceSaveStatus']){
    const hint=document.getElementById(id);
    if(hint){hint.textContent=message;hint.setAttribute('aria-busy',String(saving));}
  }
}

function closeWorkspaceGate() {
  document.getElementById('workspaceGate')?.remove();
  document.querySelector('main').inert=false;
}

function workspaceSettings(state) {
  const {projects,...settings}=state;
  return settings;
}

let workspaceCapabilitiesClient=null;
async function assertWorkspaceCapabilities(client){
  if(workspaceCapabilitiesClient===client)return;
  const result=await client.rpc('nitaq_engineering_capabilities_v1');
  if(result.error||result.data?.version!==1||!['workspaceEditConsistency','editProject','ready','dwgEgy','rev'].every(key=>result.data.features?.[key]===true))
    throw Error('قاعدة المشاريع تحتاج تحديث الصلاحيات والحالات 020 قبل استخدام هذه النسخة. لم نغيّر بياناتك.');
  workspaceCapabilitiesClient=client;
}

async function readSharedWorkspace() {
  const client=await loadAccountingCloudClient();
  await assertWorkspaceCapabilities(client);
  let readVersion=3;
  for(let attempt=0;attempt<3;attempt++){
    let after=null,revision=null,settings=null,permissions=null;
    const all=[],seen=new Set();
    let consistent=true;
    for(let page=0;page<10000;page++){
      let result=readVersion===3
        ?await client.rpc('nitaq_engineering_workspace_read_v3',{p_after:after})
        :readVersion===2?await client.rpc('nitaq_engineering_workspace_read_v2',{p_after:after})
        :await client.rpc('nitaq_engineering_workspace_read_v1',{p_after:after});
      if(readVersion===3&&result.error?.code==='PGRST202'&&String(result.error.message||'').includes('nitaq_engineering_workspace_read_v3')){
        readVersion=2;result=await client.rpc('nitaq_engineering_workspace_read_v2',{p_after:after});
      }
      if(readVersion===2&&result.error?.code==='PGRST202'&&String(result.error.message||'').includes('nitaq_engineering_workspace_read_v2')){
        readVersion=1;result=await client.rpc('nitaq_engineering_workspace_read_v1',{p_after:after});
      }
      if(result.error)throw Error(result.error.code==='42501'
        ?'حسابك يحتاج تفعيل صلاحية مساحة المشاريع المشتركة.'
        :'تعذرت قراءة المشاريع المشتركة. راجع الاتصال وتسجيل الدخول.');
      const data=NitaqWorkspaceWire.decode(result.data);
      if(!data||!Array.isArray(data.projects)||!Number.isSafeInteger(data.revision))
        throw Error('رد خدمة المشاريع غير صالح.');
      if(revision===null&&data.settings?.stageSchema!==2)throw Error('يلزم تطبيق تحديث حذف مرحلتي الإعداد 020 على قاعدة المشاريع قبل تشغيل هذه النسخة.');
      if(revision===null){revision=data.revision;settings=data.settings;permissions=data.permissions}
      if(revision!==data.revision){consistent=false;break}
      let previous=after;
      for(const project of data.projects){
        if(typeof project?.id!=='string'||seen.has(project.id))throw Error('صفحة المشاريع تحتوي معرفًا غير صالح أو مكررًا.');
        seen.add(project.id);previous=project.id;
      }
      all.push(...data.projects);
      if(readVersion>=2){
        if(data.projects.length>500||!(data.next_after===null||typeof data.next_after==='string'))throw Error('مؤشر صفحات المشاريع غير صالح.');
        if(data.next_after===null)return {state:{...settings,projects:all},revision,permissions};
        if(!data.projects.length||data.next_after!==previous)throw Error('مؤشر صفحات المشاريع غير متسق.');
      }else if(data.projects.length<100)return {state:{...settings,projects:all},revision,permissions};
      const next=previous;
      if(after!==null&&next===after)throw Error('تعذرت قراءة بقية المشاريع.');
      after=next;
    }
    if(consistent)throw Error('عدد صفحات المشاريع تجاوز الحد المسموح.');
  }
  throw Error('المشاريع بتتحدث حاليًا. أعد القراءة للحصول على نسخة متسقة.');
}

function applySharedWorkspace(state,revision,permissions=sharedWorkspacePermissions) {
  if(!validDatabase(state))throw Error('بيانات المشاريع المشتركة تحتاج مراجعة.');
  db={...state,undoStack:[],activity:[]};
  projects=db.projects;
  sharedWorkspace=JSON.parse(JSON.stringify(state));
  sharedWorkspaceRevision=revision;
  sharedWorkspaceQueued=false;
  if(sharedWorkspaceSaveTimer!==null)clearTimeout(sharedWorkspaceSaveTimer);
  sharedWorkspaceSaveTimer=null;
  workspaceSaveStatus('تمت قراءة المشاريع المشتركة',false);
  sharedWorkspacePermissions=permissions;
  window.NITAQ_SHARED_ACTIVE=true;
  saveWarning='';
  storageReadFailed=false;
  previewUser=permissions?.manager?'':permissions?.name||'';
  window.NitaqView?.syncActor(sharedWorkspaceActor,accountingCloudConfig.url);
  syncUserChoices();
  if(!permissions?.manager) {
    previewUser=permissions?.name||'';
    document.getElementById('previewUser').disabled=true;
  }
  initUndo();
  updateFilter(true);
  document.getElementById('savehint').textContent='حفظ مشترك على Supabase';
  if(typeof engineeringCloudButton!=='undefined')engineeringCloudButton.hidden=true;
}

function downloadWorkspaceDraft() {
  const url=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='nitaq-unsaved-projects-'+Date.now()+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function refreshSharedWorkspace() {
  workspaceGate('جارٍ قراءة المشاريع المشتركة…');
  try {
    const latest=await readSharedWorkspace();
    applySharedWorkspace(latest.state,latest.revision,latest.permissions);
    closeWorkspaceGate();
  }catch(error){
    workspaceGate(error.message,[['إعادة القراءة',()=>void refreshSharedWorkspace()]]);
  }
}

// نص كل مشروع في النسخة المرجعية يُحسب مرة واحدة ويُعاد استخدامه حتى تُستبدل النسخة بعد حفظ أو قراءة.
const workspaceBaselineText=new WeakMap();
function baselineText(project){
  if(!project)return 'null';
  let text=workspaceBaselineText.get(project);
  if(text===undefined){text=JSON.stringify(project);workspaceBaselineText.set(project,text);}
  return text;
}

function stableSettingsJson(value) {
  if(Array.isArray(value))return '['+value.map(stableSettingsJson).join(',')+']';
  if(value&&typeof value==='object')
    return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableSettingsJson(value[key])).join(',')+'}';
  return JSON.stringify(value===undefined?null:value);
}
function workspaceRequest(after) {
  const beforeById=new Map(sharedWorkspace.projects.map(project=>[project.id,project]));
  const afterById=new Map(after.projects.map(project=>[project.id,project]));
  const changes=[];
  for(const id of new Set([...beforeById.keys(),...afterById.keys()])){
    const before=beforeById.get(id)||null,next=afterById.get(id)||null;
    if(baselineText(before)!==JSON.stringify(next))changes.push({id,before,after:next});
  }
  const beforeSettings=workspaceSettings(sharedWorkspace),afterSettings=workspaceSettings(after);
  const changed=stableSettingsJson(beforeSettings)!==stableSettingsJson(afterSettings);
  return {p_operation:crypto.randomUUID(),p_changes:changes,
    p_settings_before:changed?beforeSettings:null,p_settings_after:changed?afterSettings:null};
}

// Only rebase one edit to an existing task. All other writes retain the normal conflict gate.
function independentTaskEdit(request,remote){
  const a=request.p_settings_before,b=request.p_settings_after;
  if(request.p_changes.length||![a,b,remote].every(x=>Array.isArray(x?.tasks)))return null;
  const same=(x,y)=>stableSettingsJson(x)===stableSettingsJson(y);
  const rest=x=>({...x,tasks:[]});
  if(!same(rest(a),rest(b))||!same(rest(a),rest(remote))||a.tasks.length!==b.tasks.length)return null;
  for(const x of [a,b,remote])if(x.tasks.some(t=>!t?.id)||new Set(x.tasks.map(t=>t.id)).size!==x.tasks.length)return null;
  const edits=b.tasks.filter((t,i)=>!same(t,a.tasks[i]));
  if(edits.length!==1)return null;
  const edit=edits[0],old=a.tasks.find(t=>t.id===edit.id);
  if(!old||!same(old,remote.tasks.find(t=>t.id===edit.id)))return null;
  return {...remote,tasks:remote.tasks.map(t=>t.id===edit.id?edit:t)};
}
async function retryIndependentTask(pending){
  if(sharedWorkspaceBusy||sharedWorkspacePending!==pending||sharedWorkspaceQueued)return;
  sharedWorkspaceBusy=true;
  workspaceGate('جارٍ مقارنة المهمة بأحدث نسخة…');
  try{
    const client=await loadAccountingCloudClient();
    const latest=await readSharedWorkspace();
    const identity=await client.auth.getUser();
    const before=workspaceSettings(latest.state);
    const after=independentTaskEdit(pending.request,before);
    if(!after||identity.error||identity.data?.user?.id!==sharedWorkspaceActor||
       stableSettingsJson(latest.permissions)!==stableSettingsJson(sharedWorkspacePermissions)||
       stableSettingsJson(latest.state.projects)!==stableSettingsJson(pending.after.projects)||
       pending!==sharedWorkspacePending||sharedWorkspaceQueued||stableSettingsJson(JSON.parse(snapshot()))!==stableSettingsJson(pending.after))throw Error();
    const request={p_operation:crypto.randomUUID(),p_changes:[],p_settings_before:before,p_settings_after:after};
    const next={...after,projects:latest.state.projects};
    if(!validDatabase(next))throw Error();
    const merged=structuredClone(after.tasks);
    const baseline=structuredClone(latest.state);
    db.tasks=merged;
    sharedWorkspace=baseline;
    sharedWorkspaceRevision=latest.revision;
    sharedWorkspacePending={request,after:next};
    db.undoStack=[];
    committedState=snapshot();
  }catch{
    workspaceGate('تعذر دمج المهمة بأمان. نزّل تعديلاتك قبل إعادة القراءة.',[
      ['تنزيل تعديلاتك',downloadWorkspaceDraft],
      ['قراءة النسخة السحابية',()=>{sharedWorkspacePending=null;void refreshSharedWorkspace()}]
    ]);
    return;
  }finally{sharedWorkspaceBusy=false}
  await saveSharedWorkspace();
}

async function saveSharedWorkspace() {
  if(sharedWorkspaceBusy||!sharedWorkspacePending)return;
  if(sharedWorkspaceSaveTimer!==null)clearTimeout(sharedWorkspaceSaveTimer);
  sharedWorkspaceSaveTimer=null;
  sharedWorkspaceBusy=true;
  let confirmed=false;
  workspaceSaveStatus('جارٍ الحفظ…',true);
  if(document.getElementById('workspaceGate'))workspaceGate('جارٍ تأكيد الحفظ…');
  try {
    const client=await loadAccountingCloudClient();
    const user=await client.auth.getUser();
    if(user.error||user.data?.user?.id!==sharedWorkspaceActor)throw Error('تغير حساب الاتصال. ارجع لحسابك لتأكيد الحفظ.');
    const pending=sharedWorkspacePending;
    let result=await client.rpc('nitaq_engineering_workspace_save_v2',pending.request);
    // القاعدة لم تُحدَّث بعد بدالة الحفظ الجماعي (تحديث 012): الحفظ حتى 100 مشروع
    // يمرّ بالدالة الأصلية v1 بنفس الطلب ونفس فحص التعارض، وهي ذرية لهذا الحجم.
    // المسار البديل يعمل فقط حين يؤكد الخادم أن الدالة نفسها غير موجودة (PGRST202 باسمها).
    // أخطاء الصلاحيات والتعارض والاتصال تبقى كما هي وتظهر للمستخدم.
    const saveV2Missing=result.error&&result.error.code==='PGRST202'&&
      ((result.error.message||'')+' '+(result.error.details||'')).includes('nitaq_engineering_workspace_save_v2');
    if(saveV2Missing){
      if(pending.request.p_changes.length>100){
        workspaceGate('القاعدة تحتاج تحديث الحفظ الجماعي (012) قبل حفظ أكثر من 100 مشروع دفعة واحدة. لم يُحفظ شيء.',[
          ['تنزيل تعديلاتك',downloadWorkspaceDraft],
          ['إلغاء التعديل ومتابعة المشاريع',()=>{sharedWorkspacePending=null;void refreshSharedWorkspace()}]
        ]);
        return;
      }
      result=await client.rpc('nitaq_engineering_workspace_save_v1',pending.request);
    }
    if(result.error) {
      if(result.status>=400&&result.status<500&&![408,429].includes(result.status)){
        const permissionReasons={
          'Project administration requires manager':'هذا التعديل يحتاج صلاحية «تعديل بيانات المشروع» أو دور مدير أو مالك. صلاحية «تعديل كل البنود» تخص حالات المراحل، والمستندات وإدارة النظام لها صلاحيات منفصلة.',
          'Permit and supervision require manager':'تعديل الإجازة أو بيانات الإشراف متاح للمدير. صلاحية تعديل البنود لا تشمل هذه الإجراءات.',
          'Only managers can change workspace settings':'تغيير قوائم النظام والمستخدمين والإعدادات متاح للمدير فقط.',
          'Stage is assigned to another engineer':'هذا البند مسند لمهندس آخر. راجع صلاحية «تعديل كل البنود» للحساب المسجل.',
          'Accounting owner name is read-only':'اسم المالك المرتبط بالحسابات يُحدّث من نظام الحسابات.',
          'Project owner assignment requires permission':'تغيير مسؤول المشروع يحتاج صلاحية الإسناد.',
          'Assignment requires permission':'تغيير المسؤول يحتاج صلاحية الإسناد.',
          'Exemption requires manager':'اعتماد استثناء «لا يلزم» متاح للمدير فقط.',
          'Workflow is assigned to another engineer':'التقديمات والمراجعات لهذا البند تخص المهندس المسند إليه؛ صلاحية تعديل حالات البنود وحدها لا تمنح إدارة التقديمات.'
        };
        const message=result.error.code==='42501'?(permissionReasons[result.error.message]||'حسابك لا يملك صلاحية هذا الإجراء. السبب: '+(result.error.message||'راجع الدور والصلاحيات للحساب المسجل.'))
          :'رفضت القاعدة التعديل. '+(result.error.message||'راجع بيانات المشروع.');
        workspaceGate(message+' — المشروع '+pending.request.p_changes.map(change=>change.id).join('، '),[
          ['تنزيل تعديلاتك',downloadWorkspaceDraft],
          ['إلغاء التعديل المرفوض ومتابعة المشاريع',()=>{sharedWorkspacePending=null;void refreshSharedWorkspace()}]
        ]);
        return;
      }
      throw Error('نتيجة الحفظ غير مؤكدة. أعد المحاولة لتأكيد نفس الطلب.');
    }
    if(result.data?.result==='conflict'){
      workspaceGate('حصل تعديل أحدث في '+result.data.project+
        '. احتفظ بتعديلاتك ثم اقرأ النسخة الحالية وراجع التغيير.',[
          ...(pending.request.p_settings_before&&!sharedWorkspaceQueued&&independentTaskEdit(pending.request,pending.request.p_settings_before)?
            [['دمج وحفظ إذا لم تتغير مهمتي',()=>void retryIndependentTask(pending)]]:[]),
          ['تنزيل تعديلاتك',downloadWorkspaceDraft],
          ['قراءة النسخة السحابية',()=>{sharedWorkspacePending=null;void refreshSharedWorkspace()}]
        ]);
      return;
    }
    if(!['saved','already_saved'].includes(result.data?.result))
      throw Error('تعذر تأكيد نتيجة الحفظ. أعد إرسال نفس الطلب.');
    sharedWorkspace=pending.after;
    sharedWorkspacePending=null;
    sharedWorkspaceRevision=result.data.revision??null;
    saveWarning='';
    closeWorkspaceGate();
    renderKeepingFocus();
    confirmed=true;
    workspaceSaveStatus(sharedWorkspaceQueued?'جارٍ حفظ باقي التعديلات…':'تم الحفظ على Supabase',sharedWorkspaceQueued);
  } catch(error){
    workspaceGate(error.message,[
      ['إعادة تأكيد الحفظ',()=>void saveSharedWorkspace()],
      ['تسجيل الدخول مجددًا',()=>void startSharedWorkspace()],
      ['تنزيل تعديلاتك',downloadWorkspaceDraft]
    ]);
  } finally {
    sharedWorkspaceBusy=false;
    if(confirmed&&sharedWorkspaceQueued){sharedWorkspaceQueued=false;writeDb();}
    else if(!confirmed)workspaceSaveStatus('لم يتأكد الحفظ — راجع الرسالة',false);
  }
}

writeDb=function(message){
  if(!sharedWorkspace)return localWriteDb(message);
  if(sharedWorkspacePending&&sharedWorkspaceSaveTimer===null){
    if(sharedWorkspaceBusy){sharedWorkspaceQueued=true;renderKeepingFocus();workspaceSaveStatus('جارٍ الحفظ — تعديلات إضافية في الانتظار…',true);return;}
    return toast('أكد نتيجة الحفظ السابق أولًا.');
  }
  // While waiting, replace the unsent snapshot with the newest one. In-flight
  // requests are immutable and use the same operation ID for uncertain retries.
  if(sharedWorkspaceSaveTimer!==null)clearTimeout(sharedWorkspaceSaveTimer);
  sharedWorkspaceSaveTimer=null;
  const after=JSON.parse(snapshot());
  const request=workspaceRequest(after);
  if(!request.p_changes.length&&request.p_settings_after===null){
    sharedWorkspacePending=null;
    renderKeepingFocus();workspaceSaveStatus('تم الحفظ على Supabase',false);return;
  }
  sharedWorkspacePending={request,after};
  renderKeepingFocus();workspaceSaveStatus('تعديلات بانتظار الحفظ…',true);
  sharedWorkspaceSaveTimer=setTimeout(()=>{sharedWorkspaceSaveTimer=null;void saveSharedWorkspace();},1000);
};

restoreBackup=function(){
  if(!sharedWorkspace)return localRestoreBackup();
  if(sharedWorkspaceBusy||sharedWorkspacePending)throw Error('انتظر تأكيد حفظ التعديلات الحالية قبل استعادة نسخة.');
  if(document.getElementById('replaceBackup').disabled||!document.getElementById('replaceBackup').checked)
    throw Error('افحص النسخة وأكّد الاستبدال أولًا.');
  const restored=readBackup(document.getElementById('backupText').value);
  normalizeCoordination(restored);
  if(sharedWorkspaceRevision===null)throw Error('حدّث النسخة السحابية من زر الحفظ المشترك قبل الاستعادة.');
  sharedWorkspaceRestorePending={p_operation:crypto.randomUUID(),
    p_expected_revision:sharedWorkspaceRevision,p_document:restored};
  void restoreSharedWorkspace();
};

async function restoreSharedWorkspace(){
  if(sharedWorkspaceBusy)return;
  sharedWorkspaceBusy=true;
  workspaceGate('جارٍ استعادة النسخة على Supabase…');
  try{
    const client=await loadAccountingCloudClient();
    const user=await client.auth.getUser();
    if(user.error||user.data?.user?.id!==sharedWorkspaceActor)throw Error('تغير حساب الاتصال. ادخل بنفس حساب المدير لإكمال الاستعادة.');
    const result=await client.rpc('nitaq_engineering_workspace_restore_v1',sharedWorkspaceRestorePending);
    if(result.error&&(/^(22|23)/.test(result.error.code||'')||['42501','P0001'].includes(result.error.code))){
      sharedWorkspaceRestorePending=null;
      workspaceGate('رُفضت الاستعادة ولم تُغيّر البيانات. راجع صلاحية النسخة وبيانات المالك والأرض المرجعية في الحسابات.',[
        ['الرجوع للمشاريع الحالية',()=>void refreshSharedWorkspace()]
      ]);
      return;
    }
    if(result.error)throw Error('لم تتأكد الاستعادة. أعد تأكيد نفس الطلب؛ إذا استمر الخطأ راجع صلاحية النسخة.');
    if(result.data?.result==='conflict'){
      sharedWorkspaceRestorePending=null;
      workspaceGate('تغيرت المشاريع منذ قراءتها. اقرأ النسخة الحالية وراجع الاستعادة قبل إعادة تنفيذها.',[
        ['قراءة النسخة الحالية',()=>void refreshSharedWorkspace()]
      ]);
      return;
    }
    if(!['restored','already_restored'].includes(result.data?.result))throw Error('تعذر تأكيد نتيجة الاستعادة.');
    sharedWorkspaceRestorePending=null;
    await refreshSharedWorkspace();
    toast('تمت استعادة مشاريع النسخة على Supabase.');
  }catch(error){
    workspaceGate(error.message,[
      ['إعادة تأكيد الاستعادة',()=>void restoreSharedWorkspace()],
      ['تسجيل الدخول مجددًا',()=>void startSharedWorkspace()]
    ]);
  }finally{sharedWorkspaceBusy=false}
}
openActivity=function(){
  if(!sharedWorkspace)return localOpenActivity();
  void (async()=>{
    try{
      const client=await loadAccountingCloudClient();
      const result=await client.rpc('nitaq_engineering_workspace_audit_v1');
      if(result.error)throw Error('تعذرت قراءة سجل التغييرات السحابي.');
      const entries=[];
      function difference(before,after,path,record,project){
        if(JSON.stringify(before)===JSON.stringify(after))return;
        if((before===null||typeof before!=='object')&&(after===null||typeof after!=='object')){
          const target=path.length===3&&path[0]==='stages'&&['date','note'].includes(path[2])
            ?{key:path[1],field:path[2]}:undefined;
          entries.push({at:record.at,by:record.email||record.actor,project,
            field:path.map(part=>titles[part]||part).join(' · '),before:before??null,after:after??null,target});
          return;
        }
        for(const key of new Set([...Object.keys(before||{}),...Object.keys(after||{})])){
          if(key==='history')continue;
          difference(before?.[key],after?.[key],[...path,key],record,project);
        }
      }
      for(const record of result.data){
        for(const change of record.request.changes){
          difference(change.before,change.after,[],record,change.id);
        }
        if(record.request.settingsBefore!==null)
          difference(record.request.settingsBefore,record.request.settingsAfter,['الإعدادات'],record,'—');
      }
      db.activity=entries.slice(-500);
      localOpenActivity();
    }catch(error){toast(error.message)}
  })();
};
document.getElementById('activity').onclick=()=>openActivity();

async function startSharedWorkspace() {
  const panel=workspaceGate('سجّل الدخول بحساب نطاق لفتح المشاريع المشتركة.');
  const form=document.createElement('form');
  form.className='gate-form';
  form.innerHTML='<label>البريد الإلكتروني<input name="email" type="email" autocomplete="username" placeholder="name@nitaq.ae" required></label>'+
    '<label>كلمة مرور الحساب<input name="password" type="password" autocomplete="current-password" required></label>'+
    '<button class="btn primary">دخول</button>'+
    '<p class="gate-help">حساب جديد أو نسيت كلمة المرور؟ افتح رابط الدعوة أو الاستعادة من بريدك لضبط كلمة مرور، أو كلّم الإدارة.</p>';
  panel.append(form);
  form.onsubmit=async event=>{
    event.preventDefault();
    const email=form.elements.email.value.trim(),password=form.elements.password.value;
    form.elements.password.value='';
    form.querySelector('button').disabled=true;
    try {
      const client=await loadAccountingCloudClient();
      const result=await client.auth.signInWithPassword({email,password});
      if(result.error)throw Error('تعذر الدخول. تأكد من البريد وكلمة المرور. لو الحساب جديد أو نسيت كلمة المرور، افتح رابط الدعوة أو الاستعادة من بريدك لضبط كلمة مرور جديدة.');
      if(sharedWorkspacePending||sharedWorkspaceRestorePending){
        if(result.data.user.id!==sharedWorkspaceActor)throw Error('ادخل بنفس الحساب الذي أرسل طلب الحفظ المعلق.');
        if(sharedWorkspaceRestorePending)await restoreSharedWorkspace();
        else await saveSharedWorkspace();
        return;
      }
      sharedWorkspaceActor=result.data.user.id;
      const latest=await readSharedWorkspace();
      applySharedWorkspace(latest.state,latest.revision,latest.permissions);
      closeWorkspaceGate();
    }catch(error){
      panel.querySelector('p').textContent=error.message;
    }finally{form.querySelector('button').disabled=false}
  };
}

const workspaceConnect=document.createElement('button');
workspaceConnect.type='button';
workspaceConnect.className='btn';
workspaceConnect.id='workspaceSaveNow';
workspaceConnect.textContent='حفظ الآن';
workspaceConnect.title='حفظ تلقائي بعد آخر تعديل بثانية، أو اضغط للحفظ فورًا';
workspaceConnect.onclick=()=>{
  if(sharedWorkspaceRestorePending)return void restoreSharedWorkspace();
  if(sharedWorkspacePending)return void saveSharedWorkspace();
  if(sharedWorkspace)return writeDb();
  void startSharedWorkspace();
};
document.getElementById('projectsTab').after(workspaceConnect);
const workspaceSaveIndicator=document.createElement('span');
workspaceSaveIndicator.id='workspaceSaveStatus';workspaceSaveIndicator.className='sub';
workspaceSaveIndicator.setAttribute('role','status');workspaceSaveIndicator.setAttribute('aria-live','polite');
workspaceSaveIndicator.setAttribute('aria-atomic','true');
workspaceConnect.after(workspaceSaveIndicator);

async function checkSharedWorkspaceUpdates(){
  if(!sharedWorkspace||sharedWorkspaceBusy||sharedWorkspacePending||sharedWorkspaceRestorePending||document.getElementById('edit').open||
    (typeof followupDrafts!=='undefined'&&followupDrafts.size)||snapshot()!==committedState||
    document.activeElement?.matches('#table input,#table textarea,#table select'))return;
  try {
    const client=await loadAccountingCloudClient();
    const result=await client.rpc('nitaq_engineering_workspace_revision_v1');
    if(result.error){
      if(result.error.code==='42501')workspaceGate('صلاحية حسابك لمساحة المشاريع غير متاحة. راجع الإدارة.',[
        ['تسجيل الدخول',()=>void startSharedWorkspace()]
      ]);
      return;
    }
    if(result.data===sharedWorkspaceRevision)return;
    const latest=await readSharedWorkspace();
    if(sharedWorkspaceBusy||sharedWorkspacePending||document.getElementById('edit').open||snapshot()!==committedState)return;
    applySharedWorkspace(latest.state,latest.revision,latest.permissions);
  }catch{
    document.getElementById('savehint').textContent='تعذر تحديث المشاريع. تحقق من الاتصال.';
  }
}
setInterval(()=>void checkSharedWorkspaceUpdates(),30000);
window.addEventListener('focus',()=>void checkSharedWorkspaceUpdates());
window.addEventListener('beforeunload',event=>{
  if(sharedWorkspacePending||sharedWorkspaceRestorePending){event.preventDefault();event.returnValue=''}
});
async function onboardWorkspaceUser(){
  const client=await loadAccountingCloudClient();
  const result=await client.auth.getUser();
  if(result.error||!result.data?.user)return startSharedWorkspace();
  const invitedEmail=new URLSearchParams(location.search).get('email');
  if(invitedEmail&&result.data.user.email?.toLowerCase()!==invitedEmail.toLowerCase()){
    return workspaceGate('الحساب المفتوح مختلف عن حساب الدعوة. افتح رابط دعوتك الصحيح أو سجّل الدخول بحسابك.',[
      ['تسجيل الدخول',()=>void startSharedWorkspace()]
    ]);
  }
  const panel=workspaceGate('اختر كلمة مرور لحساب '+result.data.user.email+' في نطاق.');
  const form=document.createElement('form');
  form.className='gate-form';
  form.innerHTML='<label>كلمة المرور الجديدة<input name="password" type="password" minlength="12" autocomplete="new-password" required></label>'+
    '<label>تأكيد كلمة المرور<input name="confirmPassword" type="password" minlength="12" autocomplete="new-password" required></label>'+
    '<button class="btn primary">حفظ وفتح المشاريع</button>'+
    '<p class="gate-help">اختر كلمة مرور قوية لا تقل عن 12 حرفًا؛ هتستخدمها كل مرة تدخل فيها.</p>';
  panel.append(form);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.elements.password.value!==form.elements.confirmPassword.value){
      panel.querySelector('p').textContent='كلمتا المرور غير متطابقتين.';
      return;
    }
    form.querySelector('button').disabled=true;
    try{
      const update=await client.auth.updateUser({password:form.elements.password.value});
      form.elements.password.value='';
      form.elements.confirmPassword.value='';
      if(update.error)throw Error('تعذر تعيين كلمة المرور. أعد المحاولة أو اطلب دعوة جديدة.');
      sharedWorkspaceActor=result.data.user.id;
      const latest=await readSharedWorkspace();
      applySharedWorkspace(latest.state,latest.revision,latest.permissions);
      history.replaceState(null,'',location.pathname);
      closeWorkspaceGate();
    }catch(error){panel.querySelector('p').textContent=error.message}
    finally{form.querySelector('button').disabled=false}
  };
}

async function offerWorkspacePasswordReset(client,user){
  if(!confirm('حساب '+user.email+' موجود بالفعل. إرسال رابط لتعيين كلمة مرور إلى بريده؟')){
    toast('الحساب موجود؛ لم يتم إرسال رسالة جديدة.');
    return;
  }
  const redirectTo=new URL('index.html?onboard=1',location.href).href;
  const result=await client.auth.resetPasswordForEmail(user.email,{redirectTo});
  if(result.error)throw Error('تعذر طلب رابط تعيين كلمة المرور. انتظر دقيقة وأعد المحاولة؛ وإذا استمر الخطأ راجع إعدادات البريد.');
  toast('تم طلب إرسال رابط تعيين كلمة المرور إلى '+user.email+'. راجع البريد الوارد والرسائل غير المرغوب فيها.');
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-invite-user]');
  if(!button||!sharedWorkspace||workspaceInviteBusy||!managerPreview())return;
  const user=projectUsers().find(item=>item.id===button.dataset.inviteUser);
  if(!user?.email)return toast('احفظ البريد الإلكتروني للمستخدم أولًا.');
  if(user.active===false)return toast('فعّل المستخدم قبل إرسال الدعوة.');
  if(!confirm('إرسال دعوة إلى '+user.email+' لإنشاء حساب دخوله في نطاق، أو فحص حسابه الموجود؟'))return;
  void (async()=>{
    workspaceInviteBusy=true;
    button.disabled=true;
    try{
      const client=await loadAccountingCloudClient();
      const result=await client.functions.invoke('invite-workspace-user',{body:{email:user.email}});
      if(result.error)throw Error('تعذر إرسال الدعوة. تحقق من الاتصال، ولو أرسلت دعوة حالًا انتظر دقيقة.');
      if(result.data?.error)throw Error(result.data.error);
      if(result.data?.result==='already_registered'){
        await offerWorkspacePasswordReset(client,user);
      }else if(result.data?.link&&typeof show==='function'){
        show('رابط دعوة المهندس','ابعت الرابط للمهندس — '+esc(user.email),
          '<p>انسخ الرابط وابعته للمهندس (واتساب أو إيميل). يفتحه ويختار كلمة مرور حسابه على نظام متابعة المشاريع، وبعدها يدخل بإيميله وكلمة المرور.</p>'+
          '<input id="inviteLinkBox" readonly value="'+esc(result.data.link)+'" style="width:100%;direction:ltr;font-size:12px" onclick="this.select()">'+
          '<p><button type="button" class="btn primary" onclick="navigator.clipboard.writeText(document.getElementById(\'inviteLinkBox\').value).then(function(){toast(\'اتنسخ الرابط\')})">نسخ الرابط</button></p>'+
          '<p class="sub">الرابط صالح لفترة محدودة؛ لو انتهت اعمل دعوة جديدة.</p>','documentHub');
        setTimeout(function(){var el=document.getElementById('inviteLinkBox');if(el){el.focus();el.select();}},60);
      }else{
        toast('تم إنشاء الدعوة.');
      }
    }catch(error){toast(error.message)}
    finally{workspaceInviteBusy=false;button.disabled=false}
  })();
});

if(window.NITAQ_REQUIRE_SHARED){
  if(new URLSearchParams(location.search).get('onboard')==='1'||location.hash.indexOf('type=recovery')>=0){
    void onboardWorkspaceUser().catch(error=>workspaceGate(error.message,[
      ['تسجيل الدخول',()=>void startSharedWorkspace()]
    ]));
  }else void startSharedWorkspace();
}

managerPreview=function(){
  if(!sharedWorkspace)return localManagerPreview();
  return sharedWorkspacePermissions?.manager===true&&localManagerPreview();
};
engineerPermissions=function(name){
  if(!sharedWorkspace)return localEngineerPermissions(name);
  if(sharedWorkspacePermissions?.manager)return localEngineerPermissions(name);
  return {edit:sharedWorkspacePermissions?.permissions?.edit===true,
    assign:sharedWorkspacePermissions?.permissions?.assign===true,
    editAll:sharedWorkspacePermissions?.permissions?.editAll===true,
    editDocuments:sharedWorkspacePermissions?.permissions?.editDocuments===true,
    editProject:sharedWorkspacePermissions?.permissions?.editProject===true};
};
