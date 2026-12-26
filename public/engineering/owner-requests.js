/* العقد وطلبات المالك جوه ملف مستندات المشروع. مصدرهم الوحيد ورقة بيانات المشروع في العقود والتكاليف،
   فمفيش نسخة تانية هنا: بنقرا منها، والطلب الجديد بيتكتب فيها. */
const plainName=v=>String(v||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toUpperCase();
/* «105» و«105-NT-2026» نفس المشروع، لكن نفس الرقم في سنتين مختلفتين لأ — نفس قاعدة contracts/cloud.js */
function sameProjectNo(a,b){a=plainName(a);b=plainName(b);if(!a||!b)return false;const year=/-NT-\d{4}$/,bare=v=>v.replace(year,'').replace(/^0+(?=\d)/,'');return a===b||(!(year.test(a)&&year.test(b))&&bare(a)===bare(b))}
function matchSheet(files,p){
 const found=(files||[]).filter(f=>!f.deleted).map(f=>({f,byNo:sameProjectNo(f.projNo,p.id),owner:!f.owner||!p.name||plainName(f.owner)===plainName(p.name)}))
  .filter(x=>x.byNo||(p.sketch&&!String(x.f.projNo||"").trim()&&plainName(x.f.sketch)===plainName(p.sketch)));
 const mine=found.filter(x=>x.owner),hit=mine.find(x=>x.byNo)||mine[0];
 return hit?{file:hit.f}:found.length?{other:found[0].f}:{};
}
async function contractsCall(name,args={}){
 const client=await loadAccountingCloudClient();let r;
 try{r=await client.rpc(name,args)}catch(_){throw Error('مفيش اتصال. جرّب تاني')}
 if(!r.error)return r.data;
 if(r.error.code==='PGRST202')throw Error('العقود المشتركة لسه ما اتشغلتش على قاعدة البيانات');
 throw Error(!r.status||r.status>=500?'مفيش اتصال. جرّب تاني':'تعذر قراءة ورقة بيانات المشروع');
}
async function readSheet(p){
 const match=matchSheet((await contractsCall('nitaq_contracts_list_v1')).files,p);
 if(!match.file)return match;
 const got=await contractsCall('nitaq_contracts_get_v1',{p_uid:match.file.uid});
 return got.result==='found'?{file:got.file,payload:got.payload}:{};
}
function requestLines(text){return String(text||'').split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{const m=s.match(/^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2})\s*[-–:—]?\s*(.*)$/);return m?{date:m[1],text:m[2]}:{date:'',text:s}})}
/* الطلب بيتضاف على أحدث نسخة، ولو زميل حفظ في نفس اللحظة بنقرا تاني ونعيد. الإعادة بعد رد ضايع ما بتكررش السطر */
async function addOwnerRequest(uid,text,date){
 const line=date.split('-').reverse().join('/')+' - '+String(text).replace(/\s+/g,' ').trim();
 for(let i=0;i<4;i++){
  const got=await contractsCall('nitaq_contracts_get_v1',{p_uid:uid});
  if(got.result!=='found')throw Error('ورقة البيانات اتحذفت من العقود والتكاليف');
  const vals=got.payload.project.vals,old=String(vals.requests||'').trim();
  if(old.split('\n').some(s=>s.trim()===line))return got;
  vals.requests=old?old+'\n'+line:line;
  const saved=await contractsCall('nitaq_contracts_save_v1',{p_uid:uid,p_expected:got.file.revision,p_payload:got.payload});
  if(saved.result==='saved'||saved.result==='unchanged')return {file:saved.file,payload:got.payload};
  if(saved.result==='deleted')throw Error('ورقة البيانات اتحذفت من العقود والتكاليف');
 }
 throw Error('زميل بيعدّل نفس الورقة دلوقتي. جرّب تاني');
}
const sheetTrack=[['contract','توقيع العقد'],['taklif','خطاب التكليف'],['downPay','الدفعة المقدمة']];
function sheetHTML(p,s){
 const open=docButton('فتح ورقة بيانات المشروع','project-sheet',p);
 if(s.other)return `<p>فيه ورقة بنفس الرقم باسم <b>${esc(s.other.owner)}</b>، والاسم هنا <b>${esc(p.name)}</b>. افتحها وحدد هي نفس المشروع ولا لأ.</p>${open}`;
 if(!s.file)return `<p>لسه مفيش ورقة بيانات للمشروع ده. افتحها مرة واحدة وهتتملي من بيانات المشروع، وبعدها الطلبات تتسجل من هنا.</p>${open}`;
 const checks=s.payload.project.checks||{},rows=requestLines(s.payload.project.vals.requests);
 return `<ul class="sheet-track">${sheetTrack.map(([k,label])=>`<li class="${checks[k]?'on':''}"><span aria-hidden="true">${checks[k]?'✓':'○'}</span> ${label}: <b>${checks[k]?'تم':'لسه'}</b></li>`).join('')}</ul>
 <h4>طلبات المالك <span class="sub">${rows.length}</span></h4>
 ${rows.length?`<ol class="sheet-requests">${rows.map(r=>`<li>${r.date?`<bdi dir="ltr">${esc(r.date)}</bdi> `:''}${esc(r.text)}</li>`).join('')}</ol>`:'<p class="sub">لسه مفيش طلبات متسجلة.</p>'}
 <div class="sheet-add"><label for="sheet-text">طلب جديد من المالك</label><input id="sheet-text" maxlength="500" placeholder="مثال: تكبير المجلس متر من جهة الشارع"><label for="sheet-date">التاريخ</label><input id="sheet-date" type="date" value="${esc(today())}"><button type="button" class="btn xs" data-sheet-add="${esc(s.file.uid)}">إضافة الطلب</button></div>${open}`;
}
let sheetTurn=0;
async function loadSheetSection(p){
 const box=$('#sheetSection');if(!box)return;const turn=++sheetTurn;
 let html;try{html=sheetHTML(p,await readSheet(p))}catch(e){html=`<p class="late">${esc(e.message)}</p><button type="button" class="btn xs" data-sheet-retry="1">إعادة المحاولة</button>`}
 if(turn===sheetTurn&&box.isConnected){box.dataset.project=p.id;box.innerHTML=html}
}
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='sheet-text'){e.preventDefault();$('[data-sheet-add]')?.click()}});
document.addEventListener('click',async e=>{
 const b=e.target.closest?.('[data-sheet-add],[data-sheet-retry]');if(!b||b.disabled)return;
 const p=projects.find(p=>p.id===($('#sheetSection')?.dataset.project));if(!p)return;
 if(b.dataset.sheetRetry){b.disabled=true;return loadSheetSection(p)}
 const text=$('#sheet-text').value.trim(),date=$('#sheet-date').value;
 if(!text)return toast('اكتب طلب المالك الأول');if(!date)return toast('حدد التاريخ');
 b.disabled=true;
 try{const s=await addOwnerRequest(b.dataset.sheetAdd,text,date);const box=$('#sheetSection');if(box?.dataset.project===p.id){box.innerHTML=sheetHTML(p,s);$('#sheet-text')?.focus()}toast('اتسجل في ورقة بيانات المشروع')}
 catch(err){toast(err.message);b.disabled=false}
});
