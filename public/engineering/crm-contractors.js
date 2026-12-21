// Read the CRM directory only when requested. Never send an engineering token to CRM.
(()=>{
 let crm;
 async function readNames(){
   if(!window.NITAQ_SHARED_ACTIVE||!sharedWorkspaceActor)throw Error('افتح متابعة المشاريع بحسابك السحابي.');
   const engineering=await loadAccountingCloudClient();
   if(!crm)crm=window.supabase.createClient('https://hihjleshocaazanwyqdu.supabase.co','sb_publishable_9kNiWtyb5EYMDedkn9ec-g_AR5vzqCN',{auth:{
     persistSession:true,autoRefreshToken:false,detectSessionInUrl:false
   }});
   const [a,b]=await Promise.all([engineering.auth.getUser(),crm.auth.getUser()]);
   const user=a.data?.user,other=b.data?.user;
   if(a.error||!user?.email||user.id!==sharedWorkspaceActor)throw Error('راجع تسجيل الدخول في متابعة المشاريع.');
   if(b.error||!other?.email||other.email.toLowerCase()!==user.email.toLowerCase())
     throw Error('افتح CRM بنفس البريد في هذا المتصفح، ثم ارجع واضغط إعادة المحاولة.');
   const result=await crm.rpc('nitaq_crm_tender_names_v1');
   if(result.error||!Array.isArray(result.data))throw Error('تعذّر تحميل أسماء المقاولين. راجع الاتصال وحاول مجددًا.');
   return result.data;
 }
 const usable=el=>el?.isConnected&&!el.disabled&&!el.readOnly;
 document.addEventListener('click',event=>{
   const btn=event.target.closest?.('[data-crm-pick]');
   if(!btn)return;
   const prev=btn.previousElementSibling;
   const target=prev?.matches('label')?prev.querySelector('input'):prev;
   if(!usable(target))return toast('تعديل هذه الخانة غير متاح لحسابك.');
   const multi=btn.dataset.crmPick==='many', actor=sharedWorkspaceActor;
   const dialog=document.createElement('dialog');
   dialog.className='crmTenderPicker';
   dialog.setAttribute('aria-label','اختيار من سجل المقاولين');
   dialog.innerHTML=`<header><strong>${multi?'إضافة مقاولين إلى العروض':'اختيار مقاول'}</strong>
    <button type="button" class="btn" data-close>إغلاق</button></header>
    <label>بحث بالاسم أو الشركة<input type="search" autocomplete="off"></label>
    <p role="status"></p><div class="crmNames"></div>
    <footer><button type="button" class="btn" data-retry>إعادة المحاولة</button>
    <a href="../crm/index.html" target="_blank" rel="noopener">فتح CRM</a>
    <button type="button" class="btn primary" data-apply>إضافة المحدد</button></footer>`;
   document.body.append(dialog);
   const el=s=>dialog.querySelector(s),list=el('.crmNames'),status=el('p'),search=el('input'),apply=el('[data-apply]');
   const selected=new Map(),original=target.value;
   let rows=[];
   const valid=()=>dialog.open&&usable(target)&&actor===sharedWorkspaceActor;
   function commit(value){
     if(!valid()||target.value!==original){dialog.close();toast('تغيّرت الخانة. افتح القائمة من جديد.');return}
     if(target.maxLength>0&&value.length>target.maxLength){status.textContent='الاسم أطول من الحقل المتاح.';return}
     dialog.close();
     target.value=value;
     target.dispatchEvent(new Event('input',{bubbles:true}));
     target.dispatchEvent(new Event('change',{bubbles:true}));
   }
   const update=()=>{apply.disabled=!selected.size;apply.textContent='إضافة المحدد ('+selected.size+')'};
   function draw(){
     list.replaceChildren();
     const term=search.value.trim().toLowerCase();
     for(const row of rows){
       const name=[row.name,row.company&&row.company!==row.name?row.company:''].filter(Boolean).join(' · ');
       if(!name.toLowerCase().includes(term))continue;
       const item=document.createElement('button');
       item.type='button';item.textContent=name;
       if(multi)item.setAttribute('aria-pressed',String(selected.has(row.id)));
       item.onclick=()=>{
         if(!multi)return commit(name);
         if(selected.has(row.id))selected.delete(row.id);else selected.set(row.id,name);
         item.setAttribute('aria-pressed',String(selected.has(row.id)));update();
       };
       list.append(item);
     }
     status.textContent=!rows.length?'لا يوجد مقاولون متاحون لحسابك. راجع سجل المقاولين في CRM.':!list.childElementCount?'لا توجد نتائج مطابقة':multi?'تُضاف الأسماء إلى الملاحظات دون إرسال دعوات.':'اختر الاسم لتعبئة الخانة.';
   }
   apply.hidden=!multi;update();
   apply.onclick=()=>{
     const lines=original.split(/\r?\n/).map(s=>s.trim());
     const added=[...new Set(selected.values())].map(n=>'مقاول: '+n).filter(n=>!lines.includes(n));
     if(!added.length){status.textContent='الأسماء المحددة موجودة بالفعل.';return}
     commit([original,...added].filter(Boolean).join('\n'));
   };
   async function load(){
     search.disabled=true;el('[data-retry]').hidden=true;
     status.textContent='جارٍ تحميل سجل المقاولين…';
     try{
       rows=await readNames();
       if(!valid()){dialog.close();return}
       search.disabled=false;search.oninput=draw;draw();search.focus();
     }catch(e){status.textContent=e.message;el('[data-retry]').hidden=false}
   }
   el('[data-close]').onclick=()=>dialog.close();
   el('[data-retry]').onclick=load;
   dialog.onclose=()=>dialog.remove();
   dialog.showModal();load();
 });
})();