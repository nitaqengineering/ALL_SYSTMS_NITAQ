/* ================= تقرير حالة المشروع للمالك (عربي/إنجليزي) =================
   يفتح في تاب جديدة عبر Blob URL: التقرير قابل للمراجعة والتعديل، بلغتين (عربي/إنجليزي)،
   وبه حالة المخططات + الاعتمادات من الدوائر الحكومية + حالة المناقصات. ومنه يُصدَّر PDF أو
   يُرسَل كرسالة واتساب. فرونت-إند بالكامل من بيانات المشروع المحمّلة؛ لا يلمس القاعدة أو السحابة. */
(function(){
 const STATUS={payment:{ar:'في انتظار الدفع',en:'Awaiting payment',c:'s-payment'},rev:{ar:'المخططات تحتاج مراجعة',en:'Drawings need review',c:'s-review'},'dwg egy':{ar:'Req Egy — مطلوب إجراء في مصر',en:'Req Egy — Action required in Egypt',c:'s-egy'},dwg:{ar:'جارٍ العمل على المخططات',en:'Drafting',c:'s-drafting'},'SUB COM':{ar:'إعادة تقديم الملاحظات',en:'Resubmitted',c:'s-resubmitted'},REQ:{ar:'قيد العمل',en:'In progress',c:'s-required'},READY:{ar:'جاهز للتقديم',en:'Ready to submit',c:'s-ready'},
   SUB:{ar:'تم التقديم',en:'Submitted',c:'s-sub'},COM:{ar:'عليه ملاحظات',en:'Returned with comments',c:'s-com'},
   OK:{ar:'معتمد',en:'Approved',c:'s-ok'},'N/A':{ar:'لا يلزم',en:'N/A',c:'s-na'},
   HOLD:{ar:'موقوف',en:'On hold',c:'s-hold'},DONE:{ar:'مغلق',en:'Closed',c:'s-closed'}};
 const ICON={payment:'◷',rev:'⚠️','dwg egy':'✏️',dwg:'✏️','SUB COM':'🔁',REQ:'🔸',READY:'📋',SUB:'📤',COM:'⚠️',OK:'✅','N/A':'➖',HOLD:'⏸️',DONE:'🔒'};
 const TENDER={payment:{ar:'في انتظار الدفع',en:'Awaiting payment'},rev:{ar:'مستندات المناقصة تحتاج مراجعة',en:'Tender documents need review'},'dwg egy':{ar:'Req Egy — مطلوب إجراء في مصر',en:'Req Egy — Action required in Egypt'},dwg:{ar:'جارٍ إعداد مستندات المناقصة',en:'Preparing tender documents'},'SUB COM':{ar:'إعادة تقديم الملاحظات',en:'Resubmitted'},REQ:{ar:'في انتظار استلام عروض الأسعار',en:'Awaiting quotations'},
   READY:{ar:'جاهز للتقديم إلى المناقصة',en:'Ready to submit to tender'},
   SUB:{ar:'تم التقديم إلى المناقصة',en:'Submitted to tender'},
   COM:{ar:'دراسة عروض الأسعار',en:'Studying quotations'},
   OK:{ar:'تم الترسية / اعتماد المقاول',en:'Awarded / contractor approved'},
   HOLD:{ar:'موقوف',en:'On hold'},DONE:{ar:'مغلق',en:'Closed'},'N/A':{ar:'لا يلزم',en:'N/A'}};
 const EN_TITLE={design:'Architectural design',planning:'Planning',coordination:'Drawings coordination',electric:'Electricity',water:'Water',gas:'Gas',telecom:'Telecom',civil:'Civil Defence',munArch:'Municipal (Architectural)',munStruct:'Municipal (Structural)',munSanitary:'Municipal (Sanitary)',tender:'Tender'};
 const T={
   title:{ar:'تقرير حالة المشروع',en:'Project Status Report'},
   subtitle:{ar:'نطاق للاستشارات الهندسية — إدارة ومتابعة المشاريع',en:'NITAQ Engineering Consultancy — Project Management'},
   date:{ar:'بتاريخ',en:'Date'},owner:{ar:'المالك',en:'Owner'},projectNo:{ar:'رقم المشروع',en:'Project No.'},
   sketch:{ar:'اسكتش',en:'Sketch'},location:{ar:'الموقع',en:'Location'},desc:{ar:'وصف المشروع',en:'Description'},
   service:{ar:'جهة الخدمات',en:'Utility Authority'},municipality:{ar:'البلدية',en:'Municipality'},
   pct:{ar:'نسبة البنود المعتمدة',en:'Approved items'},phase:{ar:'المرحلة الحالية',en:'Current Phase'},
   permit:{ar:'إجازة البناء',en:'Building Permit'},contract:{ar:'عقد المقاول',en:'Contractor Agreement'},
   signed:{ar:'موقّع',en:'Signed'},unsigned:{ar:'غير موقّع',en:'Not signed'},
   next:{ar:'الخطوة القادمة',en:'Next Step'},
   secDraw:{ar:'حالة المخططات',en:'Drawings Status'},
   secApp:{ar:'الاعتمادات من الدوائر الحكومية',en:'Government Approvals'},
   secTen:{ar:'حالة المناقصات',en:'Tender Status'},
   cItem:{ar:'البند',en:'Item'},cStatus:{ar:'الحالة',en:'Status'},cDate:{ar:'التاريخ',en:'Date'},cNote:{ar:'ملاحظات',en:'Notes'},
   tStatus:{ar:'حالة المناقصة',en:'Tender status'},tType:{ar:'نوع التعاقد',en:'Contract type'},
   tContractor:{ar:'المقاول',en:'Contractor'},tOffers:{ar:'العروض / ملاحظات',en:'Offers / notes'},
   main:{ar:'مقاول رئيسي',en:'Main contractor'},sub:{ar:'مقاول باطن',en:'Subcontractor'},
   footer:{ar:'نطاق للاستشارات الهندسية · الشارقة — الإمارات',en:'NITAQ Engineering Consultancy · Sharjah — UAE'},
   waTitle:{ar:'تحديث حالة المشروع — نطاق للاستشارات الهندسية',en:'Project Status Update — NITAQ Engineering Consultancy'},
   waProject:{ar:'المشروع',en:'Project'},
 };
 const ROW={
   des:{ar:'المخطط المعماري',en:'Architectural drawings'},
   str:{ar:'المخطط الإنشائي',en:'Structural drawings'},
   san:{ar:'المخطط الصحي',en:'Sanitary drawings'},
   coord:{ar:'تنسيق ومطابقة المخططات',en:'Drawings coordination'},
   plan:{ar:'التخطيط والمساحة',en:'Planning & Survey'},
   civ:{ar:'الدفاع المدني',en:'Civil Defence'},
   tel:{ar:'الاتصالات',en:'Telecom'},
 };
 const logoURL=()=> 'data:image/svg+xml;base64,'+REPORT_LOGO;

 function groupStatus(p,ks){
   const sts=ks.filter(k=>!(k==='gas'&&p.service==='FEWA')).map(k=>p.stages[k]?p.stages[k].status:'N/A');
   if(!sts.length)return 'N/A';
   if(sts.every(s=>['OK','N/A','DONE'].includes(s)))return 'OK';
   if(sts.some(s=>s==='COM'))return 'COM';
   if(sts.some(s=>s==='rev'))return 'rev';
   if(sts.some(s=>s==='SUB COM'))return 'SUB COM';
   if(sts.some(s=>s==='SUB'))return 'SUB';
   if(sts.some(s=>s==='payment'))return 'payment';
   if(sts.some(s=>s==='READY'))return 'READY';
   if(sts.some(s=>s==='dwg egy'))return 'dwg egy';
   if(sts.some(s=>s==='dwg'))return 'dwg';
   if(sts.every(s=>s==='HOLD'))return 'HOLD';
   return 'REQ';
 }
 const stStat=(p,ks)=>ks.length>1?groupStatus(p,ks):p.stages[ks[0]].status;
 const included=(p,k)=>!(k==='gas'&&p.service==='FEWA')&&p.stages[k].status!=='N/A';
 const pctOf=(p,ks)=>{const a=ks.filter(k=>included(p,k));return a.length?Math.round(100*a.filter(k=>p.stages[k].status==='OK').length/a.length):0;};
 const PHASE={design:{ar:'التصميم',en:'Design'},approvals:{ar:'الاعتمادات',en:'Approvals'},permit:{ar:'إجازة البناء',en:'Permit'},tender:{ar:'المناقصة',en:'Tender'},construction:{ar:'التنفيذ',en:'Construction'}};
 // Macro project journey: each phase is done / current / upcoming.
 function phases(p){
   const allOK=ks=>ks.filter(k=>included(p,k)).every(k=>p.stages[k].status==='OK');
   const order=[
     {key:'design',done:allOK(['design','coordination'])},
     {key:'approvals',done:allOK(['planning','civil','electric','water','gas','telecom','munArch','munStruct','munSanitary'])},
     {key:'permit',done:permit(p)==='صدرت'},
     {key:'tender',done:['OK','N/A'].includes(p.stages.tender.status)},
     {key:'construction',done:false},
   ];
   let currentSet=false;
   return order.filter(o=>o.key!=='tender'||p.stages.tender.status!=='N/A').map(o=>{let state;if(o.done)state='done';else if(!currentSet){state='current';currentSet=true;}else state='upcoming';return {key:o.key,state};});
 }

 function derive(p,lang){
   const pm=permit(p);
   let permitLabel;
   if(p.stages.design.status==='HOLD')permitLabel=lang==='en'?'On hold':'موقوف';
   else if(pm==='صدرت')permitLabel=(lang==='en'?'Issued':'صادرة')+(p.permitIssue&&p.permitIssue.number?(' · '+(lang==='en'?'No. ':'رقم ')+p.permitIssue.number):'');
   else{const map={'بانتظار المتطلبات':'Pending requirements','جاهز للإصدار':'Ready to issue','تم التقديم':'Submitted','جاهز':'Ready'};permitLabel=lang==='en'?(map[pm]||pm):pm;}
   const title=k=>lang==='en'?(EN_TITLE[k]||k):columnTitle(k);
   const applicable=keys.filter(k=>!(k==='gas'&&p.service==='FEWA'));
   let currentPhase,nextStep;
   if(p.stages.design.status==='DONE'){currentPhase=lang==='en'?'Closed':'مغلق';nextStep=lang==='en'?'No active follow-up':'لا توجد متابعة نشطة';}
   else if(p.stages.design.status==='HOLD'){currentPhase=lang==='en'?'On hold':'موقوف';nextStep=lang==='en'?'Awaiting a decision to resume':'بانتظار قرار استئناف العمل';}
   else if(pm==='صدرت'){currentPhase=lang==='en'?'Permit issued':'صدرت إجازة البناء';nextStep=lang==='en'?'Confirm the next contractual milestone':'تحديد الإجراء التالي حسب العقد';}
   else{
     const miss=(typeof missing==='function')?missing(p):[];
     if(!((typeof ready==='function')&&ready(p))&&miss.length){
       currentPhase=lang==='en'?'Completing permit requirements':'استكمال متطلبات إجازة البناء';
       const list=activeKeys(p).filter(k=>miss.some(x=>x===titles[k]||x.startsWith(titles[k]+' — '))).map(title);
       if(!p.contract)list.unshift(lang==='en'?'Signed contractor agreement':'عقد مقاول موقّع');
       nextStep=(lang==='en'?'Follow up on ':'متابعة ')+list.join(lang==='en'?', ':'، ');
     }
     else{
       const open=applicable.find(k=>!['OK','N/A','DONE','HOLD'].includes(p.stages[k].status));
       if(open){currentPhase=title(open);nextStep=title(open)+' — '+(STATUS[p.stages[open].status]?STATUS[p.stages[open].status][lang]:(lang==='en'?'Verify status':'تأكيد الحالة'));}
       else{currentPhase=lang==='en'?'Ready to issue building permit':'جاهز لإصدار إجازة البناء';nextStep=lang==='en'?'Proceed with permit issuance':'استكمال إجراءات إصدار إجازة البناء';}
     }
   }
   return {permitLabel,currentPhase,nextStep};
 }

 function model(p){
   p=structuredClone(p);
   for(const k of keys){p.stages[k]??={status:'unknown'};if(!p.stages[k].status)p.stages[k].status='unknown'}
   for(const k of activeKeys(p)){
     const st=p.stages[k],last=latestSubmission(workflowStage(p,k).submissions);
     if(st.status==='N/A'&&st.exemptedBy)continue;
     if(st.status==='N/A'||(st.status==='OK'&&last&&last.outcome!=='اعتماد'))st.status='unknown';
   }
   const percent=pctOf(p,keys);
   const meta=ks=>{const a=ks.filter(k=>!(k==='gas'&&p.service==='FEWA'));
     if(a.length===1)return {date:p.stages[a[0]].date||'',note:p.stages[a[0]].ownerNote||''};
     const dates=a.map(k=>p.stages[k].date).filter(Boolean).sort();
     const notes=a.map(k=>p.stages[k].ownerNote).filter(Boolean);
     return {date:dates.length?dates[dates.length-1]:'',note:notes.join(' · ')};};
   const row=(label,ks)=>{const mt=meta(ks);return {label,st:stStat(p,ks),date:mt.date,note:mt.note};};
   const lines=ks=>ks.filter(k=>!(k==='gas'&&p.service==='FEWA')).map(k=>row({ar:columnTitle(k),en:EN_TITLE[k]},[k]));
   const drawings=lines(['design','coordination']);
   const approvals=lines(['planning','civil','telecom','electric','water','gas','munArch','munStruct','munSanitary']);
   const tStatus=p.stages.tender?p.stages.tender.status:'N/A';
   const tender={show:tStatus!=='N/A',status:tStatus,contractor:(p.tender&&p.tender.contractor)||'',offers:(p.tender&&p.tender.offers)||''};
   const secPct={draw:pctOf(p,['design','coordination']),
     app:pctOf(p,['planning','civil','electric','water','gas','telecom','munArch','munStruct','munSanitary']),
     tender:tStatus==='OK'?100:0};
   return {p,percent,drawings,approvals,tender,secPct,phases:phases(p),date:today(),ar:derive(p,'ar'),en:derive(p,'en')};
 }

 const CSS=`
 *{box-sizing:border-box}
 body{margin:0;background:#eef1f4;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#1d2733;padding:18px}
 .toolbar{max-width:820px;margin:0 auto 14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:10px 12px;position:sticky;top:10px;z-index:5;box-shadow:0 2px 10px rgba(0,0,0,.05);direction:rtl}
 .toolbar button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:9px 14px;font-weight:700;background:#132a46;color:#fff}
 .toolbar button.gold{background:#a9824f}
 .toolbar button.ghost{background:#eef1f4;color:#132a46;border:1px solid #d7dce2}
 .toolbar .tip{font-size:12px;color:#6a7684;margin-inline-start:auto}
 #flash{position:fixed;top:16px;left:50%;transform:translateX(-50%);background:#1a7f37;color:#fff;padding:9px 16px;border-radius:8px;opacity:0;transition:opacity .25s;z-index:20;font-weight:700}
 .nreport{--navy:#132a46;--gold:#a9824f;--line:#e4e7ec;--soft:#f7f8fa;--ink:#1d2733;--muted:#6a7684;
   background:#fff;color:var(--ink);max-width:820px;margin:0 auto;border:1px solid var(--line);border-radius:10px;overflow:hidden}
 .nreport.hidden{display:none}
 .nreport[dir=ltr] th,.nreport[dir=ltr] td,.nreport[dir=ltr] .idbox div{text-align:left}
 .nreport .hd{display:flex;align-items:center;gap:14px;padding:18px 22px;background:var(--navy);color:#fff}
 .nreport .hd img{height:42px;width:auto}
 .nreport .hd .t{flex:1}.nreport .hd h2{margin:0;font-size:20px}
 .nreport .hd .s{font-size:12px;opacity:.82;margin-top:2px}
 .nreport .hd .d{font-size:12px;opacity:.9;white-space:nowrap}
 .nreport .idbox{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
 .nreport .idbox div{background:#fff;padding:9px 14px;text-align:right}
 .nreport .idbox span{display:block;font-size:10.5px;color:var(--muted);margin-bottom:2px}
 .nreport .idbox b{font-size:13px;font-weight:700;display:inline-block;min-width:20px}
 .nreport .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;padding:16px 22px}
 .nreport .kpi{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:12px;text-align:center}
 .nreport .kpi .big{font-size:26px;font-weight:800;color:var(--navy);line-height:1.1}
 .nreport .kpi .lab{font-size:11px;color:var(--muted);margin-bottom:5px}
 .nreport .kpi .val{font-size:13px;font-weight:700;line-height:1.3}
 .nreport .barwrap{padding:0 22px 6px}
 .nreport .bar{height:12px;background:var(--soft);border:1px solid var(--line);border-radius:999px;overflow:hidden}
 .nreport .bar>i{display:block;height:100%;background:linear-gradient(90deg,var(--gold),#c6a66f)}
 .nreport.hide-pct .pct-kpi,.nreport.hide-pct .barwrap{display:none}
 .nreport.hide-draw [data-sec=draw],.nreport.hide-app [data-sec=app],.nreport.hide-tender [data-sec=tender]{display:none}
 .toolbar .toggles{display:flex;gap:6px;flex-wrap:wrap;align-items:center;width:100%;border-top:1px solid #eef1f4;margin-top:4px;padding-top:8px}
 .toolbar .toggles .lbl{font-size:12px;color:#6a7684;font-weight:700}
 .toolbar .chip{font:inherit;cursor:pointer;border:1px solid #cdd3da;border-radius:999px;padding:5px 12px;font-weight:700;font-size:12.5px;background:#132a46;color:#fff}
 .toolbar .chip.off{background:#fff;color:#9aa4b0;text-decoration:line-through}
 .nreport .next{margin:4px 22px 14px;padding:11px 14px;background:#fff7ec;border:1px solid #efd9b5;border-radius:8px;font-size:13px}
 .nreport .next b{color:var(--gold)}
 .nreport h3{margin:16px 22px 12px;font-size:16px;color:var(--navy);text-align:center;font-weight:800;position:relative;padding-bottom:9px}
 .nreport h3::after{content:'';position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:56px;height:3px;background:var(--gold);border-radius:2px}
 .nreport table{width:calc(100% - 44px);margin:0 22px 16px;border-collapse:collapse;font-size:13px;table-layout:fixed}
 .nreport .cbnd{width:34%}.nreport .cstat{width:22%}.nreport .cdate{width:18%}.nreport .cnote{width:26%}
 .nreport .tbnd{width:40%}
 .nreport.hide-date .cdate{display:none}.nreport.hide-note .cnote{display:none}
 .nreport th,.nreport td{border:1px solid var(--line);padding:8px 10px;text-align:right;overflow-wrap:break-word}
 .nreport td.rdate{font-size:12px;color:var(--muted);direction:ltr;text-align:center}
 .nreport td.rnote{font-size:12px;color:var(--ink)}
 .nreport th{background:var(--soft);color:var(--muted);font-size:11px;font-weight:700}
 .nreport td.rl{font-weight:600}
 .nreport .pill{display:inline-block;padding:3px 11px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid transparent;white-space:nowrap}
 .nreport .s-payment{background:#f5dff2;color:#792268;border-color:#d8aacd}
 .nreport .s-review{background:#fff0d9;color:#8a4800;border-color:#e4b675}
 .nreport .s-egy{background:#eee7f8;color:#60338b;border-color:#cbb6e3}
 .nreport .pill.s-ok{background:#e6f4ea;color:#1a7f37;border-color:#bfe3c9}
 .nreport .pill.s-sub{background:#e8f0fe;color:#1f6feb;border-color:#c6dafc}
 .nreport .pill.s-com{background:#fdf0e3;color:#b26a00;border-color:#f3d9b5}
 .nreport .pill.s-work{background:#eef1f4;color:#4b5563;border-color:#dde2e8}
 .nreport .pill.s-hold{background:#fde8e3;color:#9a3412;border-color:#f3c7ba}
 .nreport .pill.s-na{background:#f2f4f6;color:#8a95a1;border-color:#e2e6ea}
 .nreport .stsel{font:inherit;font-weight:700;font-size:12px;border:1px solid transparent;border-radius:999px;padding:3px 26px 3px 10px;cursor:pointer;-webkit-appearance:none;appearance:none;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%239aa4b0' stroke-width='1.5'/></svg>");background-repeat:no-repeat;background-position:left 9px center;max-width:100%}
 .nreport .stsel.s-ok{background-color:#e6f4ea;color:#1a7f37;border-color:#bfe3c9}
 .nreport .stsel.s-sub{background-color:#e8f0fe;color:#1f6feb;border-color:#c6dafc}
 .nreport .stsel.s-com{background-color:#fdf0e3;color:#b26a00;border-color:#f3d9b5}
 .nreport .stsel.s-work{background-color:#eef1f4;color:#4b5563;border-color:#dde2e8}
 .nreport .stsel.s-hold{background-color:#fde8e3;color:#9a3412;border-color:#f3c7ba}
 .nreport .stsel.s-na{background-color:#f2f4f6;color:#8a95a1;border-color:#e2e6ea}
 .nreport .selplain{font:inherit;font-weight:600;font-size:12.5px;border:1px solid #dde2e8;border-radius:7px;padding:3px 10px;cursor:pointer;background:#fff;max-width:100%}
 .toolbar .legendbar{display:flex;gap:7px;flex-wrap:wrap;align-items:center;width:100%;border-top:1px solid #eef1f4;margin-top:4px;padding-top:8px}
 .toolbar .legendbar .klbl{font-size:12px;color:#6a7684;font-weight:700}
 .toolbar .legendbar .pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid transparent}
 .toolbar .legendbar .s-ok{background:#e6f4ea;color:#1a7f37;border-color:#bfe3c9}
 .toolbar .legendbar .s-sub{background:#e8f0fe;color:#1f6feb;border-color:#c6dafc}
 .toolbar .legendbar .s-com{background:#fdf0e3;color:#b26a00;border-color:#f3d9b5}
 .toolbar .legendbar .s-work{background:#eef1f4;color:#4b5563;border-color:#dde2e8}
 .toolbar .legendbar .s-hold{background:#fde8e3;color:#9a3412;border-color:#f3c7ba}
 .toolbar .legendbar .s-na{background:#f2f4f6;color:#8a95a1;border-color:#e2e6ea}
 /* Same status colours as the project grid, including interactive selects and legend. */
 .nreport :is(.pill,.stsel).s-required,.toolbar .legendbar .s-required{background-color:#e6e9ef;color:#354358;border-color:transparent}
 .nreport :is(.pill,.stsel).s-drafting,.toolbar .legendbar .s-drafting{background-color:#dceaff;color:#174d93;border-color:transparent}
 .nreport :is(.pill,.stsel).s-egy,.toolbar .legendbar .s-egy{background-color:#eee7f8;color:#60338b;border-color:transparent}
 .nreport :is(.pill,.stsel).s-payment,.toolbar .legendbar .s-payment{background-color:#f5dff2;color:#792268;border-color:transparent}
 .nreport :is(.pill,.stsel).s-review,.toolbar .legendbar .s-review{background-color:#fff0d9;color:#8a4800;border-color:transparent}
 .nreport :is(.pill,.stsel).s-ready,.toolbar .legendbar .s-ready{background-color:#f3e5c4;color:#78520c;border-color:transparent}
 .nreport :is(.pill,.stsel).s-sub,.toolbar .legendbar .s-sub{background-color:#d9f1f6;color:#075c70;border-color:transparent}
 .nreport :is(.pill,.stsel).s-com,.toolbar .legendbar .s-com{background-color:#f3ddd2;color:#883a1b;border-color:transparent}
 .nreport :is(.pill,.stsel).s-resubmitted,.toolbar .legendbar .s-resubmitted{background-color:#e5e8ff;color:#3d4094;border-color:transparent}
 .nreport :is(.pill,.stsel).s-ok,.toolbar .legendbar .s-ok{background-color:#ddeae6;color:#2e6e63;border-color:transparent}
 .nreport :is(.pill,.stsel).s-hold,.toolbar .legendbar .s-hold{background-color:#fce3ea;color:#93284b;border-color:transparent}
 .nreport :is(.pill,.stsel).s-closed,.toolbar .legendbar .s-closed{background-color:#34465a;color:#ffffff;border-color:transparent}
 .nreport :is(.pill,.stsel).s-na,.toolbar .legendbar .s-na{background-color:#f0f1f2;color:#606773;border-color:transparent}

 .nreport .exec{margin:14px 22px 6px;padding:12px 15px;background:#f3f6fb;border:1px solid #e1e8f2;border-radius:8px;font-size:13.5px;line-height:1.7;text-align:center;color:var(--ink)}
 .nreport .exec b{color:var(--navy)}
 .nreport .timeline{display:flex;gap:0;padding:10px 22px 4px;overflow:hidden}
 .nreport .step{flex:1;text-align:center;position:relative;font-size:11px;color:var(--muted)}
 .nreport .step .dot{width:22px;height:22px;border-radius:50%;background:#e4e7ec;color:#fff;display:flex;align-items:center;justify-content:center;margin:0 auto 5px;font-size:11px;font-weight:800;position:relative;z-index:2}
 .nreport .step::before{content:'';position:absolute;top:11px;right:50%;width:100%;height:3px;background:#e4e7ec;z-index:1}
 .nreport[dir=ltr] .step::before{right:auto;left:50%}
 .nreport .step:first-child::before{display:none}
 .nreport .step.done .dot{background:var(--gold)}
 .nreport .step.done::before{background:var(--gold)}
 .nreport .step.current .dot{background:var(--navy);box-shadow:0 0 0 4px rgba(19,42,70,.15)}
 .nreport .step.current{color:var(--navy);font-weight:800}
 .nreport .legend{display:flex;gap:7px;flex-wrap:wrap;justify-content:center;padding:4px 22px 10px}
 .nreport .legend .pill{font-size:10.5px;padding:2px 9px}
 .nreport .secpct{font-size:12px;font-weight:800;color:var(--gold);margin-inline-start:6px}
 .nreport.manual .pct-kpi,.nreport.manual .pct-only,.nreport.manual .timeline,.nreport.hide-pct .pct-only{display:none}
 .nreport .donutwrap{display:flex;justify-content:center;align-items:center}
 .nreport .donut{width:76px;height:76px}
 .nreport .donut .track{fill:none;stroke:#eef1f4;stroke-width:3.4}
 .nreport .donut .prog{fill:none;stroke:var(--gold);stroke-width:3.4;stroke-linecap:round}
 .nreport .donut text{fill:var(--navy);font-size:9px;font-weight:800;text-anchor:middle}
 .nreport .ft{padding:12px 22px;border-top:1px solid var(--line);background:var(--soft);font-size:11.5px;color:var(--muted);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
 .nreport .ft b{color:var(--navy)}
 [contenteditable]{outline:none;border-radius:4px}
 [contenteditable]:hover{box-shadow:inset 0 0 0 1px #d9c08a}
 [contenteditable]:focus{box-shadow:inset 0 0 0 2px #a9824f;background:#fffaf0}
 .wabox{max-width:820px;margin:16px auto 0;background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:14px;direction:rtl}
 .wabox label{display:block;font-weight:700;margin-bottom:6px}
 .wabox textarea{width:100%;min-height:280px;font:inherit;font-size:13px;line-height:1.7;padding:10px;border:1px solid #e4e7ec;border-radius:8px}
 @media print{
   @page{size:A4;margin:7mm}
   html,body{background:#fff;padding:0;margin:0}
   .toolbar,.wabox,#flash,.no-print{display:none !important}
   [contenteditable]:hover,[contenteditable]:focus{box-shadow:none !important;background:transparent !important}
   .nreport{border:none;border-radius:0;max-width:100%;font-size:11px;break-inside:avoid}
   .nreport .sec,.nreport table,.nreport tr,.nreport thead{break-inside:avoid}
   .nreport .hd{padding:8px 14px}
   .nreport .hd img{height:30px}
   .nreport .hd h2{font-size:15px}
   .nreport .hd .s{font-size:10px}
   .nreport .idbox div{padding:3px 10px}
   .nreport .idbox span{font-size:9px;margin-bottom:1px}
   .nreport .idbox b{font-size:11px}
   .nreport .exec{margin:6px 14px 3px;padding:5px 11px;font-size:10.5px;line-height:1.45}
   .nreport .timeline{padding:4px 14px 1px}
   .nreport .step{font-size:9px}
   .nreport .step .dot{width:16px;height:16px;margin-bottom:3px;font-size:9px}
   .nreport .step::before{top:8px;height:2px}
   .nreport .kpis{padding:6px 14px;gap:7px}
   .nreport .kpi{padding:5px}
   .nreport .kpi .lab{font-size:9px;margin-bottom:2px}
   .nreport .kpi .val{font-size:11px}
   .nreport .donut{width:48px;height:48px}
   .nreport .next{margin:2px 14px 6px;padding:5px 11px;font-size:10.5px}
   .nreport h3{margin:8px 14px 4px;font-size:12.5px;padding-bottom:5px}
   .nreport h3::after{width:46px;height:2px}
   .nreport .secpct{font-size:11px}
   .nreport table{margin:0 14px 6px;font-size:10px}
   .nreport th,.nreport td{padding:3px 7px}
   .nreport th{font-size:9.5px}
   .nreport .pill{font-size:9.5px;padding:1px 7px}
   .nreport .stsel{font-size:9.5px;padding:1px 18px 1px 7px}
   .nreport td.rdate,.nreport td.rnote{font-size:9.5px}
   .nreport .ft{padding:9px 14px;font-size:11px}
   .nreport .idbox span,.nreport .kpi .lab,.nreport .step,.nreport th{font-size:11px}
   .nreport .idbox b,.nreport .kpi .val,.nreport .next,.nreport table{font-size:13px}
   .nreport h3{font-size:15px;margin-top:12px}
   .nreport th,.nreport td{padding:5px 7px}
   .nreport td.rdate,.nreport td.rnote{font-size:12px;overflow-wrap:anywhere}
   .nreport .stsel{appearance:none;background-image:none!important;font-size:11.5px;padding:3px;text-align:center}
   .nreport .kpi{padding:9px}
   .nreport .exec{font-size:12px}
   .nreport .sec,.nreport table{break-inside:auto}
   .nreport h3{break-after:avoid}
 }`;

 function reportBody(m,lang){
   const p=m.p,id=s=>esc(String(s==null?'':s)),ed=' contenteditable="plaintext-only" spellcheck="false"';
   const dir=lang==='en'?'ltr':'rtl';
   const d=m[lang];
   const descVal=lang==='en'?(p.descEn||p.desc):p.desc;
   const SORD=['OK','SUB','SUB COM','COM','dwg','dwg egy','rev','payment','REQ','READY','HOLD','N/A','DONE'];
   const sopt=(c,cur)=>`<option value="${c}"${c===cur?' selected':''}>${id(STATUS[c][lang])}</option>`;
   const ssel=cur=>cur==='unknown'?(lang==='ar'?'قيد التحقق':'Unverified'):`<select class="stsel ${(STATUS[cur]||{}).c||'s-work'}" aria-label="${lang==='ar'?'حالة البند':'Item status'}" onchange="stChange(this)">${SORD.includes(cur)?'':`<option value="${id(cur)}" selected>${id(typeof statusMeaning==='function'?(statusMeaning(cur)||cur):cur)}</option>`}${SORD.map(c=>sopt(c,cur)).join('')}</select>`;
   const rowsOf=arr=>arr.map(r=>`<tr data-row><td class="rl cbnd">${id(r.label[lang])}</td><td class="rs cstat">${ssel(r.st)}</td><td class="rdate cdate"${ed}>${id(r.date)||'—'}</td><td class="rnote cnote"${ed}>${id(r.note)||'—'}</td></tr>`).join('');
   const TORD=['REQ','dwg','dwg egy','rev','payment','COM','READY','SUB','SUB COM','OK','HOLD','DONE','N/A'];
   const topt=(c,cur)=>`<option value="${c}"${c===cur?' selected':''}>${id((TENDER[c]||{})[lang]||c)}</option>`;
   const tsel=cur=>cur==='unknown'?(lang==='ar'?'قيد التحقق':'Unverified'):`<select class="stsel ${(STATUS[cur]||{}).c||'s-work'}" aria-label="${lang==='ar'?'حالة البند':'Item status'}" onchange="stChange(this)">${TORD.includes(cur)?'':`<option value="${id(cur)}" selected>${id(typeof statusMeaning==='function'?(statusMeaning(cur)||cur):cur)}</option>`}${TORD.map(c=>topt(c,cur)).join('')}</select>`;
   const ctypeSel=`<select class="selplain" onchange="syncWA()"><option value="main" selected>${id(T.main[lang])}</option><option value="sub">${id(T.sub[lang])}</option></select>`;
   const secp=pc=>` <span class="secpct pct-only">${pc}%</span>`;
   const sec=(key,secKey,pc,rows)=>`<div class="sec" data-sec="${secKey}" data-title="${id(T[key][lang])}"><h3>${id(T[key][lang])}${secp(pc)}</h3><table><thead><tr><th class="cbnd">${id(T.cItem[lang])}</th><th class="cstat">${id(T.cStatus[lang])}</th><th class="cdate">${id(T.cDate[lang])}</th><th class="cnote">${id(T.cNote[lang])}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
   let tender='';
   if(m.tender.show){
     tender=`<div class="sec" data-sec="tender" data-title="${id(T.secTen[lang])}"><h3>${id(T.secTen[lang])}${secp(m.secPct.tender)}</h3><table><tbody>`+
       `<tr data-row><td class="rl tbnd">${id(T.tStatus[lang])}</td><td class="rs">${tsel(m.tender.status)}</td></tr>`+
       `<tr data-row><td class="rl tbnd">${id(T.tType[lang])}</td><td class="rs">${ctypeSel}</td></tr>`+
       `<tr data-row><td class="rl tbnd">${id(T.tContractor[lang])}</td><td class="rs"${ed}>${id(m.tender.contractor)||'—'}</td></tr>`+
       `<tr data-row><td class="rl tbnd">${id(T.tOffers[lang])}</td><td class="rs"${ed}>${id(m.tender.offers)||'—'}</td></tr>`+
       `</tbody></table></div>`;
   }
   const donut=`<div class="donutwrap"><svg class="donut" viewBox="0 0 36 36"><circle class="track" cx="18" cy="18" r="15.915"/><circle class="prog" cx="18" cy="18" r="15.915" stroke-dasharray="${m.percent} ${100-m.percent}" stroke-dashoffset="25"/><text x="18" y="21" data-f="pct">${m.percent}%</text></svg></div>`;
   const timeline=stopped(p)?'':`<div class="timeline">${m.phases.map(ph=>`<div class="step ${ph.state}"><div class="dot">${ph.state==='done'?'✓':''}</div>${id(PHASE[ph.key][lang])}</div>`).join('')}</div>`;
   const summary=lang==='en'
     ? 'Approval rates count applicable items equally. They do not measure construction progress.'
     : 'النسب محسوبة بعدد البنود المعتمدة من البنود المطلوبة، ولا تعبّر عن نسبة تنفيذ أعمال البناء.';
   return `<div class="nreport${lang==='en'?' hidden':''}" id="report-${lang}" data-lang="${lang}" dir="${dir}">
     <div class="hd"><img src="${logoURL()}" alt="NITAQ"><div class="t"><h2>${id(T.title[lang])}</h2><div class="s">${id(T.subtitle[lang])}</div></div><div class="d">${id(T.date[lang])}<br><b data-f="date"${ed}>${id(m.date)}</b></div></div>
     <div class="idbox">
       <div><span>${id(T.owner[lang])}</span><b data-f="owner"${ed}>${id(p.name)||'—'}</b></div>
       <div><span>${id(T.projectNo[lang])}</span><b data-f="projectNo"${ed}>${id(p.id)}${p.sketch?(' · '+id(T.sketch[lang])+' '+id(p.sketch)):''}</b></div>
       <div><span>${id(T.location[lang])}</span><b data-f="location"${ed}>${id(p.location)||'—'}</b></div>
       <div><span>${id(T.desc[lang])}</span><b data-f="desc"${ed}>${id(descVal)||'—'}</b></div>
       <div><span>${id(T.service[lang])}</span><b${ed}>${id(p.service)||'—'}</b></div>
       <div><span>${id(T.municipality[lang])}</span><b${ed}>${id(p.municipality)||'—'}</b></div>
     </div>
     <div class="exec"${ed}>${summary}</div>
     ${timeline}
     <div class="kpis">
       <div class="kpi pct-kpi"><div class="lab">${id(T.pct[lang])}</div>${donut}</div>
       <div class="kpi"><div class="lab">${id(T.phase[lang])}</div><div class="val" data-f="phase"${ed}>${id(d.currentPhase)}</div></div>
       <div class="kpi"><div class="lab">${id(T.permit[lang])}</div><div class="val" data-f="permit"${ed}>${id(d.permitLabel)}</div></div>
       <div class="kpi"><div class="lab">${id(T.contract[lang])}</div><div class="val" data-f="contract"${ed}>${id(p.contract?T.signed[lang]:T.unsigned[lang])}</div></div>
     </div>
     <div class="next"><b>${id(T.next[lang])}:</b> <span data-f="next"${ed}>${id(d.nextStep)}</span></div>
     ${sec('secDraw','draw',m.secPct.draw,rowsOf(m.drawings))}
     ${sec('secApp','app',m.secPct.app,rowsOf(m.approvals))}
     ${tender}
     <div class="ft"><span><b>${id(T.footer[lang])}</b></span><span>📞 ‎+971 56 629 9449 · +971 54 524 6000 · ✉ INFO@NITAQ.AE</span></div>
   </div>`;
 }

 function reportDoc(m){
   const title=esc(T.title.ar.replace(/\s+/g,' '))+' '+esc(m.p.id)+' — '+esc(m.p.name||'');
   const WA=JSON.stringify({ar:{title:T.waTitle.ar,owner:T.owner.ar,project:T.waProject.ar,no:T.projectNo.ar,pct:T.pct.ar,phase:T.phase.ar,permit:T.permit.ar,contract:T.contract.ar,next:T.next.ar,date:T.date.ar,footer:T.footer.ar},en:{title:T.waTitle.en,owner:T.owner.en,project:T.waProject.en,no:T.projectNo.en,pct:T.pct.en,phase:T.phase.en,permit:T.permit.en,contract:T.contract.en,next:T.next.en,date:T.date.en,footer:T.footer.en}});
   const legData=l=>['OK','SUB','SUB COM','COM','READY','dwg','dwg egy','rev','payment','REQ','HOLD','N/A'].map(k=>({c:STATUS[k].c,t:STATUS[k][l]}));
   const LEG=JSON.stringify({ar:legData('ar'),en:legData('en')});
   return `<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${CSS}</style></head><body>
   <div id="flash"></div>
   <div class="toolbar no-print">
     <button class="gold" onclick="exportPDF()">🖨 تصدير PDF</button>
     <button class="ghost" onclick="saveHTML()">💾 حفظ HTML</button>
     <button onclick="openWA()">📱 إرسال واتساب</button>
     <button class="ghost" onclick="copyWA()">📋 نسخ النص</button>
     <button class="ghost" onclick="syncWA()">↻ تحديث النص من التقرير</button>
     <button class="ghost" id="langBtn" onclick="toggleLang()">English</button>
     <span class="tip">راجع وعدّل أي نص داخل التقرير قبل التصدير.</span>
     <span class="toggles"><span class="lbl">إظهار / إخفاء الجداول:</span>
       <button class="chip" onclick="toggleSection(this,'draw')">المخططات</button>
       <button class="chip" onclick="toggleSection(this,'app')">الاعتمادات</button>
       <button class="chip" onclick="toggleSection(this,'tender')">المناقصات</button>
       <button class="chip" onclick="toggleSection(this,'pct')">نسبة البنود المعتمدة</button>
       <button class="chip" onclick="toggleSection(this,'date')">التاريخ</button>
       <button class="chip" onclick="toggleSection(this,'note')">ملاحظات</button>
     </span>
     <span class="legendbar" id="legendbar"></span>
   </div>
   ${reportBody(m,'ar')}
   ${reportBody(m,'en')}
   <div class="wabox no-print"><label for="wa">نص واتساب جاهز للنسخ والإرسال (يتبع لغة التقرير؛ حدّثه بزرّ «تحديث النص»)</label><textarea id="wa"></textarea></div>
   <script>
   var WAL=${WA};var LEG=${LEG};
   var CLS={"REQ":"s-required","dwg":"s-drafting","dwg egy":"s-egy","payment":"s-payment","rev":"s-review","READY":"s-ready","SUB":"s-sub","COM":"s-com","SUB COM":"s-resubmitted","OK":"s-ok","HOLD":"s-hold","DONE":"s-closed","N/A":"s-na"};
   function active(){return document.querySelector('.nreport:not(.hidden)');}
   function lang(){var a=active();return a?a.getAttribute('data-lang'):'ar';}
   function stChange(sel){
     const index=Array.from(sel.closest('.nreport').querySelectorAll('select')).indexOf(sel);
     document.querySelectorAll('.nreport').forEach(a=>{
     const peer=a.querySelectorAll('select')[index];
     peer.value=sel.value;
     a.classList.add('manual');
     a.querySelector('.exec').textContent=a.dir==='rtl'?'مسودة معدّلة يدويًا. راجع المرحلة والخطوة القادمة قبل الإرسال.':'Manually edited draft. Verify the phase and next step before sharing.';
     peer.className='stsel '+(CLS[sel.value]||'s-work');});syncWA();}
   function renderLegend(){var g=lang(),el=document.getElementById('legendbar');if(!el)return;
     el.innerHTML='<span class="klbl">'+(g==='en'?'Legend:':'مفتاح الألوان:')+'</span>'+LEG[g].map(function(x){return '<span class="pill '+x.c+'">'+x.t+'</span>';}).join('');}
   function val(f){var a=active();var e=a&&a.querySelector('[data-f="'+f+'"]');return e?e.textContent.trim():'';}
   function pctShown(){var a=active();return a&&!a.classList.contains('hide-pct')&&!a.classList.contains('manual');}
   function syncWA(){
     var g=lang(),w=WAL[g],L=['*'+w.title+'*',''];
     L.push(w.owner+': '+val('owner'));
     L.push(w.project+': '+val('desc')+' · '+val('location'));
     L.push(w.no+': '+val('projectNo'));
     L.push('');
     if(pctShown())L.push('📊 '+w.pct+': '+val('pct'));
     L.push('📍 '+w.phase+': '+val('phase'));
     L.push('🏛️ '+w.permit+': '+val('permit'));
     L.push('🧾 '+w.contract+': '+val('contract'));
     L.push(''+w.next+': '+val('next'));
     L.push('');
     active().querySelectorAll('.sec').forEach(function(s){
       if(active().classList.contains('hide-'+s.getAttribute('data-sec')))return;
       L.push('*'+s.getAttribute('data-title')+':*');
       s.querySelectorAll('[data-row]').forEach(function(tr){
         var rs=tr.querySelector('.rs'),sel=rs.querySelector('select');
         var v=sel?sel.options[sel.selectedIndex].text.trim():rs.textContent.trim();
         var line='• '+tr.querySelector('.rl').textContent.trim()+': '+v;
         var a=active(),dc=tr.querySelector('.rdate'),nc=tr.querySelector('.rnote');
         if(dc&&!a.classList.contains('hide-date')){var dv=dc.textContent.trim();if(dv&&dv!=='—')line+=' · 📅 '+dv;}
         if(nc&&!a.classList.contains('hide-note')){var nv=nc.textContent.trim();if(nv&&nv!=='—')line+=' · 📝 '+nv;}
         L.push(line);
       });
       L.push('');
     });
     L.push('📅 '+w.date+': '+val('date'));
     L.push(w.footer+' · ‎+971 56 629 9449 · +971 54 524 6000 · INFO@NITAQ.AE');
     document.getElementById('wa').value=L.join('\\n');
     return document.getElementById('wa').value;
   }
   function copyWA(){var t=document.getElementById('wa');t.focus();t.select();
     var done=function(){flash('تم نسخ النص');};
     try{document.execCommand('copy');done();}catch(e){if(navigator.clipboard)navigator.clipboard.writeText(t.value).then(done);}}
   function openWA(){window.open('https://wa.me/?text='+encodeURIComponent(document.getElementById('wa').value),'_blank');}
   function exportPDF(){window.print();}
   function saveHTML(){
     document.querySelectorAll('select').forEach(function(sel){
       for(var i=0;i<sel.options.length;i++){if(i===sel.selectedIndex)sel.options[i].setAttribute('selected','selected');else sel.options[i].removeAttribute('selected');}
     });
     var html='<!doctype html>\\n'+document.documentElement.outerHTML;
     var url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
     var a=document.createElement('a');a.href=url;
     a.download=('تقرير-'+(val('owner')||'')+'-'+(val('projectNo')||'')).replace(/[/:*?"<>|]/g,'_').slice(0,70)+'.html';
     document.body.appendChild(a);a.click();a.remove();
     setTimeout(function(){URL.revokeObjectURL(url);},3000);
     flash('اتحفظ ملف HTML على جهازك');
   }
   function toggleLang(){
     document.querySelectorAll('.nreport').forEach(function(r){r.classList.toggle('hidden');});
     var g=lang();
     document.getElementById('langBtn').textContent=g==='ar'?'English':'عربي';
     document.documentElement.setAttribute('lang',g);
     renderLegend();syncWA();
   }
   function toggleSection(btn,key){var cls='hide-'+key;
     document.querySelectorAll('.nreport').forEach(function(r){r.classList.toggle(cls);});
     btn.classList.toggle('off',active().classList.contains(cls));syncWA();}
   function flash(msg){var f=document.getElementById('flash');f.textContent=msg;f.style.opacity=1;setTimeout(function(){f.style.opacity=0;},1500);}
   window.addEventListener('load',function(){renderLegend();syncWA();});
   <\/script>
   </body></html>`;
 }

 function openOwnerReport(id){

   const p=(typeof projects!=='undefined'?projects:[]).find(x=>x.id===id);
   if(!p){if(typeof toast==='function')toast('المشروع غير موجود');return;}
   const html=reportDoc(model(p));
   let url=null;
   try{url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));}catch(e){url=null;}
   const w=window.open(url||'','_blank');if(w)w.opener=null;
   if(!w){if(url)try{URL.revokeObjectURL(url);}catch(e){}if(typeof toast==='function')toast('المتصفح منع فتح تاب جديدة — اسمح بالنوافذ المنبثقة ثم جرّب تاني');return;}
   if(!url){try{w.document.open();w.document.write(html);w.document.close();}catch(e){}}
   else setTimeout(()=>{try{URL.revokeObjectURL(url);}catch(e){}},120000);
 }

 window.openOwnerReport=openOwnerReport;
})();

const REPORT_LOGO='PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiPz4NCjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB2aWV3Qm94PSItNDAgLTQwIDU5MjggNDUxNSIgd2lkdGg9IjU5M3B0IiBoZWlnaHQ9IjQ1MnB0IiB4bWxuczpjMnBhPSJodHRwOi8vYzJwYS5vcmcvbWFuaWZlc3QiPjxtZXRhZGF0YT48YzJwYTptYW5pZmVzdD5BQUFXZ21wMWJXSUFBQUFlYW5WdFpHTXljR0VBRVFBUWdBQUFxZ0E0bTNFRFl6SndZUUFBQUJaY2FuVnRZZ0FBQUVkcWRXMWtZekp0WVFBUkFCQ0FBQUNxQURpYmNRTjFjbTQ2WXpKd1lUcGpaVGhoTmpSa05DMHdZMk5rTFRSaE1HRXRZbU14TVMwM09ESXlNV1ZqTUdFNE1qZ0FBQUFEbDJwMWJXSUFBQUFwYW5WdFpHTXlZWE1BRVFBUWdBQUFxZ0E0bTNFRFl6SndZUzVoYzNObGNuUnBiMjV6QUFBQUFMeHFkVzFpQUFBQVJHcDFiV1JqWW05eUFCRUFFSUFBQUtvQU9KdHhFMk15Y0dFdWFXNW5jbVZrYVdWdWRDNTJNd0FBQUFBWVl6SnphQkxEQnZlelpaSWpTNkZaNlpzajRkWUFBQUJ3WTJKdmNxTnBaR002Wm05eWJXRjBiV2x0WVdkbEwzTjJaeXQ0Yld4cWFXNXpkR0Z1WTJWSlJIZ3NlRzF3T21scFpEb3pObVpsWVRFM1ppMWpaREpoTFRRd01EZ3RPV0prWXkwek1HUmhNekV3TVRjME0yUnNjbVZzWVhScGIyNXphR2x3YUhCaGNtVnVkRTltQUFBQjRtcDFiV0lBQUFCQmFuVnRaR05pYjNJQUVRQVFnQUFBcWdBNG0zRVRZekp3WVM1aFkzUnBiMjV6TG5ZeUFBQUFBQmhqTW5Ob1ZwMGo5a1dRUHBNNlhTU2p6OGttU3dBQUFabGpZbTl5b21kaFkzUnBiMjV6Z3FKbVlXTjBhVzl1YTJNeWNHRXViM0JsYm1Wa2FuQmhjbUZ0WlhSbGNuT2hhMmx1WjNKbFpHbGxiblJ6Z2FKamRYSnNlQzF6Wld4bUkycDFiV0ptUFdNeWNHRXVZWE56WlhKMGFXOXVjeTlqTW5CaExtbHVaM0psWkdsbGJuUXVkak5rYUdGemFGZ2dQRG9yOHRRTTBwQjVBSjl0bzF2eFluT3UzK2cxWTlLYUdQWmY2OGFITkY2a1ptRmpkR2x2Ym5nZFkyOXRMbUZ1ZEdoeWIzQnBZeTVqYkdGMVpHVXVjSEp2ZG1sa1pXUnFjR0Z5WVcxbGRHVnljNkY0SDJOdmJTNWhiblJvY205d2FXTXViM0pwWjJsdUxXTnZibVpwWkdWdVkyVm5kVzVyYm05M2JtdGtaWE5qY21sd2RHbHZibmhtUTJ4aGRXUmxJSEJ5YjNacFpHVmtJSFJvYVhNZ1ptbHNaU0JoZENCMGFHVWdjbVZ4ZFdWemRDQnZaaUJoSUhWelpYSWdZVzVrSUcxaGVTQm9ZWFpsSUdOeVpXRjBaV1FnYjNJZ2JXOWthV1pwWldRZ2RHaGxJR1pwYkdVZ1kyOXVkR1Z1ZEhNdWJYTnZablIzWVhKbFFXZGxiblNoWkc1aGJXVm1RMnhoZFdSbGNtRnNiRUZqZEdsdmJuTkpibU5zZFdSbFpQVUFBQURJYW5WdFlnQUFBRUJxZFcxa1kySnZjZ0FSQUJDQUFBQ3FBRGliY1JOak1uQmhMbWhoYzJndVpHRjBZUUFBQUFBWVl6SnphRGxtTDJhYlMrWnIzRU1DN3ZxZ2sxSUFBQUNBWTJKdmNxVmpZV3huWm5Ob1lUSTFObU53WVdSTkFBQUFBQUFBQUFBQUFBQUFBR1JvWVhOb1dDQ2NneG90M1hnRFYwdldxNEtzT2JoMDBhU2NrOUdmRUZHQ0RrY2FFTXRPdldSdVlXMWxibXAxYldKbUlHMWhibWxtWlhOMGFtVjRZMngxYzJsdmJuT0JvbVZ6ZEdGeWRCakhabXhsYm1kMGFCa2VCQUFBQWo1cWRXMWlBQUFBSjJwMWJXUmpNbU5zQUJFQUVJQUFBS29BT0p0eEEyTXljR0V1WTJ4aGFXMHVkaklBQUFBQ0QyTmliM0tsWTJGc1oyWnphR0V5TlRacGMybG5ibUYwZFhKbGVFMXpaV3htSTJwMWJXSm1QUzlqTW5CaEwzVnlianBqTW5CaE9tTmxPR0UyTkdRMExUQmpZMlF0TkdFd1lTMWlZekV4TFRjNE1qSXhaV013WVRneU9DOWpNbkJoTG5OcFoyNWhkSFZ5WldwcGJuTjBZVzVqWlVsRWVDeDRiWEE2YVdsa09qRmxNVFppT0dOa0xUUmpOekl0TkRBeVlTMDVNR1ppTFdVMU1XRXpZMkZpTkRjM00zSmpjbVZoZEdWa1gyRnpjMlZ5ZEdsdmJuT0RvbU4xY214NExYTmxiR1lqYW5WdFltWTlZekp3WVM1aGMzTmxjblJwYjI1ekwyTXljR0V1YVc1bmNtVmthV1Z1ZEM1Mk0yUm9ZWE5vV0NBOE9pdnkxQXpTa0hrQW4yMmpXL0ZpYzY3ZjZEVmowcG9ZOWwvcnhvYzBYcUpqZFhKc2VDcHpaV3htSTJwMWJXSm1QV015Y0dFdVlYTnpaWEowYVc5dWN5OWpNbkJoTG1GamRHbHZibk11ZGpKa2FHRnphRmdndVh1cWpkYUwwZjZSUmZYbDgyTjlLVWp0blhoZ3FmT0RHSjg3MGR3a016eWlZM1Z5YkhncGMyVnNaaU5xZFcxaVpqMWpNbkJoTG1GemMyVnlkR2x2Ym5Ndll6SndZUzVvWVhOb0xtUmhkR0ZrYUdGemFGZ2dTSFJYb0ZxaEp0dENNUGQxd0RQeFVHbkIxSnduc01kZm5ReXpZMVI0QVVWMFkyeGhhVzFmWjJWdVpYSmhkRzl5WDJsdVptK2paRzVoYldWdlFXNTBhSEp2Y0dsaklFWnBiR1Z6WjNabGNuTnBiMjVsTVM0d0xqQnJjM0JsWTFabGNuTnBiMjVsTWk0MExqQUFBQkE0YW5WdFlnQUFBQ2hxZFcxa1l6Smpjd0FSQUJDQUFBQ3FBRGliY1FOak1uQmhMbk5wWjI1aGRIVnlaUUFBQUJBSVkySnZjdEtFV1FJU29nRW1HQ0ZaQWdvd2dnSUdNSUlCamFBREFnRUNBaFJBNWFBSzdzSTUwTDY0Zy9vR1FnVTlaMVVUQURBS0JnZ3Foa2pPUFFRREF6QkpNUmN3RlFZRFZRUUtFdzVCYm5Sb2NtOXdhV01zSUZCQ1F6RXVNQ3dHQTFVRUF4TWxRVzUwYUhKdmNHbGpJRU52Ym5SbGJuUWdRM0psWkdWdWRHbGhiSE1nVW05dmRDQkRRVEFlRncweU5qQTRNRGN4T0RRek5UWmFGdzB5T0RBNE1EWXhPVFF6TlRaYU1FUXhGekFWQmdOVkJBb1REa0Z1ZEdoeWIzQnBZeXdnVUVKRE1Ta3dKd1lEVlFRREV5QkJiblJvY205d2FXTWdRMnhoZFdSbElFTnZiblJsYm5RZ1UybG5ibWx1WnpCWk1CTUdCeXFHU000OUFnRUdDQ3FHU000OUF3RUhBMElBQkpoNkNtdkxVQmdGRk5VMHZVS2xPVnRFNmRqZDE3TDVTdXdYMExlbUZpc0JNM2RrZC8zY3lqeEZBM1FvNVM0NmZYMC9paFkwVlo3bWZiOUtGNzAzdDVPaldEQldNQTRHQTFVZER3RUIvd1FFQXdJSGdEQVZCZ05WSFNVRURqQU1CZ29yQmdFRUFZUG9YZ0lCTUF3R0ExVWRFd0VCL3dRQ01BQXdId1lEVlIwakJCZ3dGb0FVemxIaUJJRk9aRnNqK09QRXo1bytuTUhYWE1Jd0NnWUlLb1pJemowRUF3TURad0F3WkFJd01YTWRGSjRCZXRMTFZZN09SdUU5bm9xYmJBWk9abi9hQXJYeVR3RkFaZktyUHp4RjJ2UG9KTmYxK1VDZGcxWEdBakJ3WDF6ZDlXR3FZa3FtTDVTRnF3MVF5U2pyMXpKZnBKTTkrMXJkRHdTUExNT1BPakt1aVhqb1UvcFVVZUc5UndtaFkzQmhaRmtObmdBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFQWllRUEJtZmNjYVpySUlJcFpQWWZneGc5YmdaQTVrc0w1cjcxb2Y4WGcxTVpkUlpCcmhHcUN2bGlIbGk4MVlPYko2WS9VNThxZmRaVkcxczJ5WmhhZzIxVlU9PC9jMnBhOm1hbmlmZXN0PjwvbWV0YWRhdGE+PHRpdGxlPk5JVEFRPC90aXRsZT48c3ZnIHg9Ii00MC4wIiB5PSItNDAiIHdpZHRoPSI1OTI4LjAiIGhlaWdodD0iMzI2MS4wIiB2aWV3Qm94PSIwIDAgNTkyOC4wMDAwMDAgMzI2MS4wMDAwMDAiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDAuMDAwMDAwLDMyNjEuMDAwMDAwKSBzY2FsZSgwLjEwMDAwMCwtMC4xMDAwMDApIiBmaWxsPSIjQzlBMjVEIiBzdHJva2U9Im5vbmUiPjxwYXRoIGQ9Ik0zMDQ1NiAzMjE4NSBjLTQgLTE0IC00MCAtNTMgLTg0IC05MCAtMTM1IC0xMTMgLTg4NSAtODg3IC0xMTk3DQotMTIzNCAtNzcgLTg2IC0yNzIgLTI5MiAtNDM1IC00NTkgLTMwNSAtMzEzIC0zOTkgLTQxMyAtNjA2IC02NDMgLTY3IC03NA0KLTI0NyAtMjcwIC00MDEgLTQzNyAtMjc3IC0zMDAgLTMzNyAtMzc2IC0zNTQgLTQ0OSAtNSAtMjIgLTkgLTUzNDcgLTkgLTEyNDg2DQowIC0xMDg2NSAtMiAtMTI0NTIgLTE1IC0xMjQ3NiAtMjUgLTQ5IC0yOSAtNTAgLTcxNyAtNTMgbC02NDggLTMgLTMyIDMzIC0zMw0KMzIgLTUgMTQwMzMgLTUgMTQwMzIgLTIxIDQwIGMtMjYgNTEgLTc4IDc5IC0xMjkgNjkgLTU2IC0xMCAtMTE1IC02MiAtMzIxDQotMjc5IC0xMDQgLTExMCAtMzA0IC0zMTkgLTQ0NCAtNDY1IC0xNDAgLTE0NiAtMzAwIC0zMTcgLTM1NiAtMzgwIC01NiAtNjMNCi0xNDMgLTE2MCAtMTk1IC0yMTUgLTUyIC01NiAtMTg4IC0yMDQgLTMwNCAtMzMwIC0xMTUgLTEyNiAtMjczIC0yOTcgLTM1MA0KLTM3OCAtMjAwIC0yMTMgLTQwNCAtNDM2IC01ODAgLTYzMiAtODMgLTkzIC0xOTMgLTIxNCAtMjQzIC0yNjggLTUzIC01OCAtMTAzDQotMTIyIC0xMTkgLTE1NSBsLTI4IC01NyAwIC0xMzY5NSAwIC0xMzY5NSAzNCAtNzUgYzkzIC0yMDggMzc3IC01NTEgNjE2IC03NDQNCjIxMCAtMTcxIDM0NSAtMjQ1IDUwMyAtMjgxIGwxMDcgLTIzIDE0MzA1IC03IGMxODc2MCAtOSAxODMzNCAtOSAxODQ0MCAxMCA0Nw0KOCAxMzUgMjIgMTk1IDI5IDcyIDEwIDEzNCAyNSAxODAgNDQgMzkgMTYgODggMzUgMTEwIDQyIDExMCAzNiA0NTIgMjM5IDYyOQ0KMzcyIDI0NCAxODYgNTk2IDYxNSA3MzEgODkzIDEwMiAyMTAgMTY5IDQ4NyAxNjkgNjkwIC0xIDE1MCAtMjIgODIzIC0zOSAxMjI3DQotOCAxOTcgLTE1IDQ2OSAtMTUgNjA1IDAgMTY4IC01IDI3NyAtMTUgMzM4IC04IDUwIC0xOSAxNjkgLTI1IDI2NSAtNiA5NiAtMTUNCjIyMCAtMjAgMjc1IC01IDU1IC0xMiAyMzUgLTE1IDQwMCAtNCAxNjUgLTEyIDM1NCAtMjAgNDIwIC03IDY2IC0xNiAxNzQgLTIwDQoyNDAgLTMgNjYgLTEwIDE2MSAtMTUgMjEwIC01IDUwIC0xNCAxNjAgLTE5IDI0NSAtNiA4NSAtMTUgMjA5IC0yMSAyNzUgLTUgNjYNCi0xNSAyMjYgLTIxIDM1NSAtNSAxMjkgLTIxIDM2MSAtMzUgNTE1IC0xMyAxNTQgLTI0IDMyNyAtMjQgMzg1IDAgNTggLTcgMjA0DQotMTUgMzI1IC04IDEyMSAtMTkgMzEyIC0yNSA0MjUgLTYgMTEzIC0xNSAyMzcgLTIwIDI3NSAtNiAzOSAtMTcgMjkxIC0yNSA1NjANCi0xNyA1NzEgLTQyIDEwODcgLTU0IDExNjUgLTUgMzAgLTEwIDE1MCAtMTEgMjY1IC0zIDM3NCAtMTQgNTY1IC0zNSA2MDkgLTMxDQo2NSAtMTAxIDkyIC0xNzAgNjYgLTY2IC0yNSAtMjI2IC0xOTMgLTM3NCAtMzkzIC0xMTMgLTE1MiAtMjM3IC0zMDIgLTM2Ng0KLTQ0MiAtNjEgLTY2IC0xNzMgLTE5MiAtMjUwIC0yODAgLTQ4MyAtNTUzIC0xMDE5IC0xMDM1IC0xNTEzIC0xMzU5IC0zMjMNCi0yMTMgLTQyMSAtMzA4IC01MTIgLTQ5OCAtNzkgLTE2NCAtODUgLTIwMyAtODMgLTUzOCAzIC0zNTcgMzAgLTExNjAgNDQNCi0xMjUwIDUgLTM2IDEzIC0yNjUgMTkgLTUxMCA1IC0yNDUgMTQgLTU2MiAyMCAtNzA1IDUgLTE0MyAxMiAtNDE1IDE1IC02MDUgMw0KLTE5MCAxMiAtNDE1IDIwIC01MDAgMTUgLTE1OCAzNiAtNjI5IDM1IC03OTggMCAtMTEzIC0xNCAtMTQ2IC02OCAtMTYyIC01Mg0KLTE2IC0xMzY0IC03IC0xNDQyIDkgLTMwIDYgLTEzMCAxNSAtMjIyIDE5IC0xNDYgNyAtMTcxIDEwIC0xOTUgMjggLTYyIDQ2DQotOTMgMTQ4IC0xMTMgMzY0IC02IDYzIC0yNCAxNzEgLTQwIDI0MCAtMTYgNjkgLTM2IDE2NiAtNDUgMjE3IC04IDUwIC0yNiAxMjANCi0zOSAxNTUgLTEzIDM1IC0zMSAxMDEgLTQxIDE0OCAtOSA0NyAtMjkgMTI2IC00NSAxNzUgLTE1IDUwIC0zMyAxMjEgLTM5IDE1OA0KLTcgMzggLTIxIDkzIC0zMiAxMjMgLTExIDMwIC0zMSA5MSAtNDQgMTM3IC0xMyA0NSAtNDYgMTQ3IC03NSAyMjcgLTI4IDgwDQotNjYgMTg4IC04NCAyNDAgLTMyIDg5IC0xMDQgMjg0IC0xNDAgMzc1IC05IDIyIC0zOSAxMDMgLTY3IDE4MCAtOTIgMjUyIC0zMDUNCjc2NCAtNDIxIDEwMTAgLTMxMyA2NjMgLTM0MiA3MTggLTQ0MSA4MjIgLTk3IDEwMyAtMjY2IDE5MyAtNDI0IDIyNyAtMTYwIDM0DQotODQxIDMwIC0yMDI4IC0xNCAtNTE0NCAtMTg3IC0xMDU2NiAtMTg0IC0xNTc5NSAxMCAtMjk0IDExIC02NjMgMjQgLTgyMCAzMA0KLTE1NyA1IC0zNTUgMTQgLTQ0MCAyMCAtODUgNSAtMjM2IDE0IC0zMzUgMjAgLTk5IDYgLTE5OCAxMiAtMjIwIDE1IC0yMiAzDQotMTEyIDkgLTIwMCAxNSAtODggNSAtMTk4IDE3IC0yNDUgMjYgLTQ3IDggLTEyMyAyMiAtMTcwIDMwIC0xMDcgMTkgLTEzNyAzMQ0KLTE1OCA2MyAtMTYgMjMgLTE3IDgwMyAtMjIgMTE2MTEgLTMgNjQwMyAtOSAxMTU5NSAtMTQgMTE2MDggLTggMjEgLTEyIDIyDQotMTYxIDIyIGwtMTUzIDAgLTYgLTI1eiBtMTgzMzkgLTI3MDA5IGM0MiAtNDIgNDQgLTc0IDM2IC02MDEgLTYgLTQ0NyAtOA0KLTUwMyAtMjQgLTUzMiAtMzMgLTYyIC01MSAtNjUgLTI4OSAtNTIgLTE1OSA4IC00NjEgOCAtMTE5MyAwIC0xMjM4IC0xNA0KLTU3MTcgLTI5IC0xMTcxMCAtMzcgLTQzMzMgLTYgLTQ2NjMgLTYgLTQ2OTMgMTAgLTYwIDMxIC02MCAzNSAtNjggNDYyIC03DQo0MjggLTMgNDgzIDQyIDUyNSAzNSAzMiA5NiAzNCA1MTkgMTQgMTg3IC05IDU4NSAtMjAgODg1IC0yNSAzMDAgLTUgODExIC0xNA0KMTEzNSAtMjAgMTU5NCAtMjggMjQwOCAtMzQgNDQ4NSAtMzQgMjY2MiAwIDQxNjggMTggNjU3MCA3OSAxOTkyIDUxIDI4NTYgODgNCjMxODYgMTM0IDI0MSAzNSAzMzUgNDQgNzE5IDcwIDk0IDcgMTkzIDE2IDIyMCAyMCAxMDEgMTcgMTU0IDEzIDE4MCAtMTN6DQpNODYzMCAxODE5MCBjLTEwMSAtMTMgLTI4MSAtNzMgLTM2NyAtMTIxIC0yMzEgLTEzMSAtNDc2IC00ODEgLTY2NyAtOTU0IC0yNA0KLTYwIC02NSAtMTU5IC05MCAtMjIwIC0xMjcgLTMwMSAtMTk0IC00NzcgLTI1MiAtNjU1IC0zNCAtMTA3IC03MCAtMjE1IC03OQ0KLTI0MCAtMTAgLTI1IC0zMiAtOTIgLTUwIC0xNTAgLTE3IC01OCAtNjIgLTE5NiAtOTggLTMwNyAtMzcgLTExMCAtODcgLTI3Mg0KLTExMiAtMzYwIC01NyAtMTk4IC0xMTEgLTM0MCAtMTQxIC0zNzAgLTM2IC0zNiAtODYgLTMxIC0xMjEgMTIgLTM2IDQ1IC0xNDkNCjI1MyAtMjY0IDQ4NSAtMjIxIDQ0NiAtMjg5IDU3OCAtNDA3IDc5MCAtMjY2IDQ3OSAtMzcxIDYzMiAtNjc4IDk4NiAtMjU1IDI5Mw0KLTQyNCA0MjYgLTY2MiA1MTggLTE3NyA2OCAtMjkyIDY2IC00ODUgLTEwIC0yOTUgLTExNiAtNTk0IC00NDggLTc0NSAtODI5DQotMTE0IC0yODUgLTEyMSAtNjI4IC0xNyAtODQwIDEyNSAtMjU3IDM0OSAtNDU3IDYwNSAtNTQxIDEzMCAtNDIgMzUzIC00MiA0OTANCjAgMTU3IDQ5IDI0OSA0NSAzNzMgLTE3IDIxMSAtMTA0IDM0OCAtMjk1IDY0NyAtODk3IDEyMSAtMjQzIDIzNyAtNTIyIDM4NQ0KLTkyMCAyNiAtNjkgODIgLTIwOCAxMjUgLTMxMCA0MyAtMTAyIDExMiAtMjg4IDE1NSAtNDE1IDgxIC0yNDYgMTA0IC0yOTMgMTczDQotMzY3IDEyNyAtMTM2IDI4NyAtMTMwIDQxNyAxNCAxMDIgMTEzIDM2OCA3NjIgNTMxIDEyOTMgMjAgNjYgNDcgMTU0IDYwIDE5NQ0KMTIgNDEgNDYgMTQwIDc0IDIyMCAyOCA4MCA1OCAxNjggNjcgMTk1IDQ4IDE1OSA5OCAzMTkgMTIwIDM4NSAxNCA0MSAzOCAxMjANCjUzIDE3NSAxNiA1NSA0MCAxMzQgNTMgMTc1IDE0IDQxIDQ5IDE1NCA3NyAyNTAgMjkgOTYgNjkgMjI5IDkwIDI5NSAzNyAxMTMNCjg0IDI2NyAxNjUgNTQwIDY4IDIyNyAxMDYgMzA2IDE3NCAzNjggOTggODggMjAyIDYyIDUyNiAtMTM0IDQ1MyAtMjczIDU5OA0KLTMwNSA3OTYgLTE3OCAxNjUgMTA3IDMwNiAzMjggMzQ5IDU0NyAyNCAxMTggOCAzNDggLTM0IDQ5MiAtOTggMzQzIC0zMzggNjUwDQotNjE2IDc5MCAtMTU3IDc5IC00NTMgMTMxIC02MjAgMTEweiBNMTU4MTggMTgxNzAgYy0xMTkgLTM1IC0xODMgLTE0NSAtMzAzDQotNTIwIC0xMDggLTMzNyAtMTQ4IC00MTAgLTIyOCAtNDEwIC0yNSAwIC0xMTQgNDMgLTI0NyAxMjAgLTM2IDIwIC0xMzAgNzUNCi0yMTAgMTIxIC04MCA0NSAtMzM0IDIwOSAtNTY1IDM2MiAtNTI2IDM1MCAtNTMzIDM1NCAtNjMxIDMwNiAtODYgLTQxIC0xMjANCi05NyAtMjE4IC0zNjQgLTM3IC05OSAtNzMgLTE5NiAtODEgLTIxNSAtOCAtMTkgLTQ4IC0xMjkgLTg5IC0yNDUgLTg4IC0yNTANCi0xMDEgLTI4MyAtMjE4IC01MzMgLTE2OCAtMzYxIC0yNDkgLTQ3NiAtNDE4IC01OTIgLTIxOCAtMTUwIC0yNTMgLTI5MyAtMTE4DQotNDc1IDMwNiAtNDEzIDExOTYgLTEwNDEgMTgyNSAtMTI4OSAzMTQgLTEyMyA0NDAgLTExMCA2MTQgNjMgOTYgOTUgMTQxIDE2NA0KMjQwIDM2OCAxMTQgMjMzIDEzMCAyNDIgMjY2IDE1MCA0MyAtMzAgMTM0IC05MiAyMDMgLTEzOSAxNTUgLTEwNSAzMTkgLTIwMQ0KNTU0IC0zMjMgNDczIC0yNDUgNjI3IC0yNTQgODMyIC01MSAxNjQgMTY0IDI5MCA0MDggNTgxIDExMjYgMTExIDI3NSAyMDYgNTg0DQoyNDcgODEwIDkgNDcgMjcgMTIxIDQxIDE2NSAzMiAxMDQgMzMgMTgzIDEgMjUwIC01NyAxMjAgLTExOCAxNjkgLTM4OCAzMDgNCi0xMTMgNTggLTIyOCAxMTkgLTI1NSAxMzUgLTI2IDE2IC05MSA1MyAtMTQzIDgyIC0yMzkgMTM0IC02NjggNDEzIC05NTggNjIzDQotMjE3IDE1NyAtMjcyIDE4NSAtMzM0IDE2N3ogTTU2Mjc1IDE3NzM0IGMtOTYgLTQ5IC0xNTMgLTE1MyAtMjU1IC00NjQgLTE1DQotNDcgLTU0IC0xNDggLTg1IC0yMjUgLTMyIC03NyAtNjggLTE2OCAtODEgLTIwMyAtMTMgLTM1IC0zMCAtNzUgLTM4IC05MCAtOA0KLTE1IC0zMCAtNzIgLTUwIC0xMjcgLTc5IC0yMjEgLTk5IC0yNzQgLTE1MyAtMzk1IC04NyAtMTk0IC0yODIgLTU3MCAtMzIxDQotNjIwIC00OCAtNjEgLTgyIC05MCAtMTg3IC0xNjIgLTI2OSAtMTgxIC0zMjEgLTM0MSAtMTc4IC01NDkgODcgLTEyNiAzODUNCi00MzQgNTEzIC01MzAgMzAyIC0yMjYgNTIxIC0zODAgNjU1IC00NjEgNTAgLTMwIDE0MiAtODYgMjA2IC0xMjUgMjc0IC0xNjgNCjU2NyAtMzA5IDkxOSAtNDQzIDMwNiAtMTE3IDQ0MCAtOTIgNjUxIDEyMCAxMjQgMTI0IDE5NyAyNDYgMzYxIDU5OSAzMjEgNjkzDQo0NDAgMTAyNSA2MDQgMTY4MSA3MiAyODcgNTQgNDA5IC04MCA1NDQgLTc2IDc2IC0xMzcgMTExIC01NTYgMzE4IC00NDMgMjE5DQotNzQ0IDM5OCAtMTAzMCA2MTQgLTUyIDM5IC0xNTYgMTEyIC0yMzAgMTYyIC03NCA1MCAtMjAyIDE0MCAtMjg1IDIwMSAtMjI0DQoxNjYgLTMwMCAxOTcgLTM4MCAxNTV6IE0xNTU1NSAxMzQ4NSBjLTM4NSAtMzAgLTU5NSAtNzIgLTg0MCAtMTY1IC02MCAtMjMNCi0xNTAgLTU3IC0yMDAgLTc1IC00ODYgLTE4MSAtOTU2IC00NjggLTEzNzkgLTg0NSAtNzAwIC02MjEgLTExNDAgLTExOTMNCi0xNTQ0IC0yMDA0IC0zNzkgLTc2MiAtNTE0IC0xMjM1IC01NzggLTIwMTYgLTI2IC0zMTYgLTI3IC0zNTUgLTE1IC00MzcgNg0KLTQzIDE2IC0xNDEgMjEgLTIxOCAyNyAtMzQ2IDc3IC01NTkgMjI1IC05NTAgMTgzIC00ODUgNDcyIC04OTIgOTI1IC0xMzAzDQo0NjQgLTQyMiAxMjM5IC03NzEgMTk0MCAtODc2IDI5NSAtNDQgNDAwIC01NiA1NjUgLTY2IDk5IC01IDIwOSAtMTIgMjQ1IC0xNQ0KMjY3IC0yMiAxNjE3IDggMTg2NyA0MSA2MiA4IDE3MiAxOSAyNDQgMjQgNzMgNiAxODIgMTcgMjQzIDI1IDYxIDkgMTQ3IDIwDQoxOTEgMjUgNDQgNSAxNzAgMjIgMjgwIDM2IDI1NSAzNSAzMDkgMjUgMzMxIC02MSA0MyAtMTcxIC0yOTcgLTM1NSAtNzQ2IC00MDUNCi0xMDIgLTExIC0yMTQgLTI3IC0yNTAgLTM1IC04OSAtMTkgLTMwNSAtMzQgLTY5MCAtNDUgLTE5OCAtNiAtMzYwIC0xNiAtNDE1DQotMjUgLTEwOCAtMTggLTMwMzcgLTIzIC0zMTU1IC01IC0xNjUgMjUgLTEyODMgMzAgLTcxMTAgMzEgLTM2MTYgMCAtNTE5NiAtMw0KLTUyMjAgLTEwIC0xOSAtNiAtNDcgLTExIC02MiAtMTEgbC0yOCAwIDAgLTE0ODggMCAtMTQ4OCA3OCAtMTIgYzEyNyAtMjANCjE0NTc5IC0xNyAxNDc5NyAzIDg4IDggMjMwIDE1IDMxNSAxNSA4NSAxIDIxNiA1IDI5MCAxMCA3NCA1IDIzMCAxNCAzNDUgMjANCjExNiA2IDI5OCAyMCA0MDUgMzAgMTA3IDExIDI2NyAyNyAzNTUgMzUgODggOSAyMDcgMjQgMjY1IDM1IDU4IDEwIDE1OSAyNg0KMjI1IDM1IDIyNCAzMCA0ODUgODEgNzMwIDE0MiA1NSAxNCAxMzQgMzQgMTc1IDQ0IDczIDE4IDEzMCAzNiA0NDUgMTM0IDQ1MQ0KMTQxIDU2MSAxODcgOTY1IDQwMiAzNDQgMTg0IDUwNCAyOTkgNzMwIDUyMyAyNzMgMjcwIDQxMiA1MDYgNTM5IDkxMCA1MCAxNTkNCjQ5IDE1NSA2MSAyOTYgNiA2NSAxOSAxNjEgMzAgMjE0IDQ3IDIzMiA0MiA4MzQgLTEwIDExNDAgLTUgMzAgLTE0IDE4NiAtMjANCjM0NSAtMTMgMzQ2IC0yMyA0NjIgLTQ5IDU3NSAtMTEgNDcgLTI3IDE4MCAtMzUgMjk1IC05IDExNiAtMjMgMjM1IC0zMSAyNjUNCi04IDMwIC0yNCAxMjMgLTM2IDIwNSAtMjYgMTg5IC0xMjIgNzAwIC0xNTQgODIwIC0xMyA0OSAtMjYgMTEwIC0zMCAxMzUgLTMNCjI1IC0yMSA5NyAtNDAgMTYwIC0xOCA2MyAtNDIgMTUzIC01NCAyMDAgLTI1IDEwMyAtNTkgMjIyIC0xMTEgMzk1IC0yMiA3Mg0KLTQzIDE0NCAtNDYgMTYwIC0yOCAxMjYgLTI4MCA3ODggLTQwOSAxMDc1IC0yMzMgNTE4IC0zOTYgODQ5IC01MTMgMTA0MCAtNDkNCjgwIC0xNjEgMjY3IC0yNTAgNDE1IC01MDQgODQ3IC0xMzE2IDE2NDggLTE5OTUgMTk3MCAtMTc4IDg0IC00ODQgMjAxIC02NTcNCjI1MSAtMjg1IDgyIC03MjkgMTEyIC0xMTU1IDc5eiBtMzkzIC0zNzMwIGMxNDMgLTI4IDMwNyAtMTI4IDM5NSAtMjQwIDIzIC0zMA0KNjMgLTEwMSA4NyAtMTU3IDQzIC0xMDIgNDQgLTEwNSA0OCAtMjM2IDQgLTE1MCAtMiAtMTc3IC03MCAtMzIxIC05NiAtMjAyDQotMzM4IC0zNTEgLTU2OSAtMzUxIC0zMzcgMCAtNTgxIDE4OCAtNjUwIDUwMCAtNzIgMzI5IDU3IDYxMCAzNDYgNzUwIDEzNiA2Ng0KMjY4IDgzIDQxMyA1NXoiLz48L2c+PC9zdmc+PHN2ZyB4PSItMzQuMCIgeT0iMzQ2NiIgd2lkdGg9IjU5MTYuMCIgaGVpZ2h0PSIxMDA5LjAiIHZpZXdCb3g9IjAgMCA1OTE2LjAwMDAwMCAxMDA5LjAwMDAwMCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMC4wMDAwMDAsMTAwOS4wMDAwMDApIHNjYWxlKDAuMTAwMDAwLC0wLjEwMDAwMCkiIGZpbGw9IiNDOUEyNUQiIHN0cm9rZT0ibm9uZSI+PHBhdGggZD0iTTEwNzU4IDk2NzggYy01NSAtMTAgLTg3IC0zNCAtMTE4IC04OSBsLTI1IC00NCAtNSAtMjc4OCAtNSAtMjc4OQ0KLTI0IC0xOSBjLTQwIC0zMyAtNTcgLTI0IC0yNzIgMTQ5IC0xNzEgMTM2IC01MjYgNDExIC04MDkgNjI1IC0xMDIgNzggLTIyOA0KMTc1IC0yODAgMjE3IC01MiA0MiAtMTk2IDE1MiAtMzIwIDI0NSAtMjEwIDE1NyAtNTY1IDQzMSAtODQ1IDY1MSAtNjYgNTINCi0yMDMgMTU0IC0zMDUgMjI3IC0xODEgMTMwIC00NjEgMzQ2IC03MTAgNTQ3IC02OSA1NiAtMTYzIDEyOSAtMjEwIDE2MyAtNDcNCjMzIC0yMjggMTY5IC00MDQgMzAyIC0xNzUgMTMyIC0zNTMgMjY2IC0zOTUgMjk4IC00MiAzMSAtMTIxIDkyIC0xNzYgMTM1IC01NQ0KNDMgLTIxNSAxNjUgLTM1NSAyNzAgLTQ0NiAzMzUgLTY1MyA0OTMgLTczMCA1NTcgLTY3IDU1IC01NzMgNDM2IC03NDEgNTU3DQotMzYgMjUgLTEwOCA4MiAtMTYxIDEyNSAtNTMgNDMgLTE2MiAxMjggLTI0MiAxODggLTgxIDYxIC0yMzggMTc5IC0zNDkgMjYzDQotMjIxIDE2NiAtMjU1IDE4NyAtMzQxIDIwMyAtNjUgMTIgLTI0NDggNiAtMjUwNCAtNiBsLTMyIC03IDAgLTM2MzMgMCAtMzYzMw0KODMgLTcgYzQ1IC0zIDM4MSAtNSA3NDcgLTMgNzUwIDMgNzEwIC0xIDc1MyA4MSAxOSAzOCAyMCA2NiAxOCAyODc4IC0xIDIxMjcNCjIgMjg0NiAxMCAyODYyIDM2IDY4IDYwIDU4IDMyMiAtMTQwIDIyNSAtMTcwIDMxMSAtMjM1IDk0NSAtNzEyIDE1MCAtMTEzIDMxMw0KLTIzNSAzNjEgLTI3MSAxNDkgLTEwOSA1MTIgLTM4MyA2ODYgLTUxNyAyNjMgLTIwMyA0NjIgLTM1MyA3MTAgLTUzNiAxNDkNCi0xMTAgMzMzIC0yNTAgNDEwIC0zMTIgNzcgLTYxIDMyMCAtMjQ3IDU0MCAtNDEyIDIyMCAtMTY1IDQ2NSAtMzUxIDU0NSAtNDEzDQo4MCAtNjIgMjU1IC0xOTcgMzkwIC0yOTkgMTM1IC0xMDMgMzI0IC0yNDggNDIwIC0zMjIgOTYgLTc0IDI5NyAtMjI3IDQ0NQ0KLTMzOSAxNDkgLTExMiAzMjAgLTI0MiAzODAgLTI5MCA2MSAtNDcgMTc4IC0xMzcgMjYwIC0yMDAgODMgLTYzIDIzNiAtMTgwDQozNDEgLTI2MCAxMDUgLTgwIDIzOCAtMTc5IDI5NSAtMjIxIDE1OCAtMTE2IDU1NiAtNDE3IDYyOSAtNDc3IDM2IC0yOCA4NSAtNjINCjExMCAtNzUgbDQ1IC0yMiAxMjAwIDAgYzEzMzYgMCAxMjQzIC00IDEyODIgNjggMTcgMzEgMzYgNDAwIDMzIDYzNyAtMSAzNiAtNA0KMTUxMCAtOCAzMjc1IC01IDI1MDggLTEwIDMyMTUgLTE5IDMyMzEgLTIyIDM5IC03MiA3MyAtMTE2IDc5IC02MSA5IC0xNDA3IDExDQotMTQ1OSAzeiBNMTUzNzIgOTY2MCBjLTMzIC0xNSAtNDcgLTI5IC02MiAtNjQgLTIwIC00NCAtMjAgLTg2IC0xOCAtMzU3OSBsMw0KLTM1MzYgMjEgLTI3IGM1NSAtNzUgLTIwIC02OSA4ODcgLTcyIGw4MTIgLTIgNDUgMjIgYzM0IDE3IDUxIDM1IDY4IDcwIGwyMw0KNDcgMiAzNTIzIGMxIDM0ODUgMSAzNTI0IC0xOCAzNTU3IC00OCA4MiAyNyA3NiAtODk4IDc4IC03OTcgMyAtODIzIDIgLTg2NQ0KLTE3eiBNMTk3MDAgOTY1OCBjLTg5IC00NSAtODUgLTE5IC04NSAtNjIzIGwwIC01MzAgMjMgLTM2IGM0NiAtNzUgLTEzNyAtNzANCjIxODAgLTY5IDIwMjUgMSAyMDc2IDEgMjEwMSAtMTggMTQgLTEwIDMyIC0zMCAzOCAtNDMgMTAgLTE5IDEzIC02NDQgMTMNCi0yOTM0IDAgLTI3NTEgMSAtMjkxMiAxOCAtMjk0NCA0MSAtODIgLTI1IC03NiA4NjAgLTc5IDU0NiAtMiA4MDMgMCA4MzggOCA1NA0KMTEgOTUgNDUgMTEyIDkxIDcgMTYgMTEgMTA5MSAxNCAyOTM0IDIgMTkyNiA2IDI5MTUgMTMgMjkyOSA2IDExIDI0IDI4IDQxIDM4DQozMSAxOCAxMTMgMTkgMjEyNCAxOCAxNDc5IDAgMjEwNSAzIDIxMzQgMTEgNTMgMTQgMTAzIDYyIDExOCAxMTQgOCAyNyAxMiAxOTcNCjEyIDU0NSAxIDU3MSAzIDU1MCAtNzkgNTkwIC0zOSAxOSAtMTEwIDE5IC01MjM1IDIwIGwtNTE5NSAwIC00NSAtMjJ6IE00ODY2NQ0KOTY2OSBjLTU1NSAtNjIgLTkxNSAtMTc5IC0xMjYyIC00MDggLTMzNyAtMjIzIC02NzEgLTYyMyAtNzk4IC05NTYgLTEzIC0zMw0KLTMzIC04MSAtNDUgLTEwOCAtMTEgLTI2IC0yOSAtOTEgLTQwIC0xNDUgLTEwIC01NCAtMjkgLTEzMiAtNDIgLTE3MyBsLTIzDQotNzQgMCAtMTc3MCAwIC0xNzcwIDMyIC0xMjUgYzE3IC02OSAzNCAtMTM5IDM4IC0xNTcgMTMgLTY0IDExNyAtMzAwIDE4Mg0KLTQxNSAxNDggLTI1OSAzNDUgLTQ4OCA1NTggLTY1MCAyNDEgLTE4MiA1MzEgLTMzMyA3NzkgLTQwNCA2NSAtMTkgMTIxIC0zNg0KMTI1IC0zOCAxOSAtMTIgMzU2IC02NyA0NTggLTc1IDY4IC01IDEyMjkgLTkgMjc0MCAtOSBsMjYyMyAwIDQ0IC0yMiBjNDUgLTIxDQo1NjYgLTUxNCA3ODUgLTc0MiA1NyAtNTkgMTY3IC0xNjUgMjQ1IC0yMzQgNzcgLTcwIDIzMSAtMjE2IDM0MSAtMzI0IDQxMA0KLTQwNCA2MjAgLTU5NiA2ODEgLTYyNiBsNTkgLTI5IDgwNSAtMSBjNDQzIDAgODQ2IC00IDg5NSAtOCA1MCAtNCAxNzEgLTMgMjc1DQozIDEwMiA2IDIzOSAxNCAzMDUgMTcgMTMzIDYgMTY2IDE1IDE5NSA1MiA0MCA1MSAxMSAxMjUgLTgxIDIwMiAtMjggMjQgLTEwMA0KODkgLTE1OCAxNDQgLTU4IDU2IC0xODggMTc1IC0yODcgMjY2IC05OSA5MSAtMjUyIDIzMyAtMzQwIDMxNSAtMjI2IDIxMyAtNjg3DQo2NDEgLTgzNCA3NzUgLTE0MCAxMjggLTE2MCAxNTIgLTE2MCAxOTYgMCA0OSAyNiA2NCAxMzcgNzkgMTgzIDI0IDYzOSAyMDINCjg0NCAzMzEgMjQ4IDE1NCA1MjUgNDI3IDY5MiA2NzkgOTkgMTUwIDEzNyAyMzQgMjUzIDU1MiA5IDIzIDI5IDU0IDQ1IDY3IGwyOQ0KMjUgMCAxOTQ1IGMwIDE5MDYgMCAxOTQ1IC0xOSAxOTUxIC0zMyAxMCAtNjIgNjggLTE0MyAyOTUgLTI2IDc0IC0xMDAgMjE0DQotMTc0IDMzMiAtMTMxIDIwOCAtNDQ5IDUxOCAtNjc5IDY2MyAtMjMyIDE0NiAtNzE3IDMyMiAtOTU1IDM0NiAtNTggNSAtMTQ4DQoxNyAtMjAwIDI1IC0xMDYgMTYgLTc3ODQgMTkgLTc5MjUgM3ogbTcxMTUgLTEyMTcgYzY5IC0xNyAxNTQgLTM5IDE4OSAtNDcgNjENCi0xNCAxMDkgLTMzIDI0NiAtOTUgMTM4IC02MiAzMjMgLTIxMiA0MDcgLTMzMCAxMDUgLTE0OCAxMzcgLTIyMiAxOTUgLTQ0Ng0KbDM4IC0xNDkgMCAtMTM1MCAwIC0xMzUwIC0yNCAtOTQgYy0xMzEgLTUyMSAtNDc3IC04NDIgLTEwMTEgLTkzNyBsLTE0NSAtMjYNCi0xOTI1IC05IGMtMTA1OSAtNSAtMjQ1NiAtOCAtMzEwNSAtNyBsLTExODAgMyAtMTQ4IDMzIGMtMzAxIDY3IC01MjMgMTc4DQotNjc4IDMzOSAtMTUyIDE1NyAtMjc2IDM3OCAtMzA1IDU0NiAtOCA0NSAtMjUgMTI5IC0zNyAxODcgbC0yMiAxMDUgMSAxMjEwDQpjMiAxMDg2IDMgMTIxNyAxOCAxMjgwIDkgMzggMjMgMTE4IDMyIDE3NyAxNiAxMTkgNzYgMjc3IDE1NiA0MTMgNjYgMTExIDIzOQ0KMjc2IDM2MyAzNDYgMTMzIDc0IDMxNCAxNDYgNDI4IDE2OSA1MCAxMSAxMTUgMjcgMTQyIDM2IDgwIDI4IDQ0NCAzMSAzNDY1IDI5DQpsMjc3NSAtMSAxMjUgLTMyeiBNMzY3NTggOTY2MCBjLTU2IC0xNyAtMTAyIC01NSAtMTkyIC0xNTkgLTUwIC01OSAtMTU3IC0xODINCi0yMzggLTI3NSAtODEgLTkyIC0yMjcgLTI2MyAtMzI1IC0zNzkgLTM1MCAtNDE3IC01MjcgLTYyNCAtNjU3IC03NjcgLTczIC04MA0KLTE4MyAtMjA4IC0yNDYgLTI4NSAtNjMgLTc3IC0xNTIgLTE4MyAtMTk5IC0yMzUgLTQ4IC01MyAtMTQyIC0xNjUgLTIxMSAtMjUwDQotMTUzIC0xOTAgLTI4NCAtMzQ3IC01MDAgLTU5NiAtOTEgLTEwNSAtMjE1IC0yNDkgLTI3NyAtMzIwIC02MSAtNzEgLTE4Nw0KLTIyNSAtMjgwIC0zNDEgLTk0IC0xMTcgLTIzMSAtMjgxIC0zMDUgLTM2NSAtNzQgLTg0IC0yMDYgLTIzOCAtMjkzIC0zNDMgLTg4DQotMTA0IC0yMDIgLTIzOSAtMjU1IC0zMDAgLTUzIC02MCAtMTg4IC0yMjAgLTMwMSAtMzU0IC0xMTIgLTEzNCAtMjkyIC0zNDgNCi0zOTkgLTQ3NiAtMTA3IC0xMjggLTIyOSAtMjcwIC0yNzEgLTMxNiAtNDEgLTQ2IC0xMjkgLTE0OSAtMTk0IC0yMjkgLTY1IC04MA0KLTE2NyAtMTk5IC0yMjUgLTI2NSAtNTggLTY2IC0xMzEgLTE0OSAtMTYxIC0xODUgLTI2NyAtMzIyIC00NjMgLTU1NCAtNTEwDQotNjA1IC05MiAtOTggLTExMCAtMTU1IC02NSAtMjAwIDEzIC0xMyAzOSAtMjYgNTcgLTMwIDE5IC0zIDQ3NSAtNSAxMDE0IC0zDQpsOTgwIDMgNDQgMjUgYzI5IDE3IDgzIDcyIDE1OSAxNjQgNjQgNzcgMTY4IDE5OSAyMzIgMjcwIDE5NSAyMjAgMzI4IDM3MiA0OTUNCjU3MSA4OCAxMDUgMjAwIDIzNyAyNTAgMjk1IDUwIDU4IDEzMCAxNTIgMTc3IDIxMCA0NyA1OSAxNDggMTczIDIyNCAyNTUgNzYNCjgzIDIwMyAyMjcgMjgzIDMyMCAyNTUgMjk3IDQ2MSA1MzUgNjIxIDcxNSA4NSA5NiAxNzggMjAyIDIwNSAyMzUgMjggMzMgMjExDQoyNDQgNDA5IDQ3MCAxOTcgMjI1IDQxNyA0ODIgNDkwIDU3MCAxNDggMTgxIDI5MiAzNDcgNDE5IDQ4MyA0NyA1MCAxODIgMjAxDQoyOTggMzM0IDExNyAxMzQgMjg1IDMyNCAzNzMgNDIzIDg5IDk5IDE4NyAyMTAgMjE5IDI0NyAxMjQgMTQ0IDE3MCAxMjAgNDE1DQotMjEyIDQ3IC02MyAxMTcgLTE1NSAxNTcgLTIwNSAzNTcgLTQ0OCA1MjggLTY2MSA2MjIgLTc3MSA2MCAtNzEgMTY4IC0yMDgNCjI0MCAtMzA0IDcyIC05NiAxNzAgLTIyMiAyMTcgLTI4MCA0NyAtNTggMTc1IC0yMTkgMjgzIC0zNTkgMTA5IC0xNDAgMjQzDQotMzExIDI5OSAtMzgwIDMxNSAtMzk0IDM1MSAtNDU0IDMwMyAtNDk3IC0yMSAtMTkgLTY4IC0xOSAtMTkwNiAtMjEgLTEzOTYgLTENCi0xODk0IC01IC0xOTIwIC0xNCAtNDkgLTE2IC04OSAtNTQgLTIyMiAtMjA5IC02NCAtNzQgLTE3MyAtMTk3IC0yNDQgLTI3Mw0KLTEzMCAtMTQyIC0yNjcgLTI5NCAtNDE2IC00NjYgLTQ1IC01MyAtMTIzIC0xMzYgLTE3MSAtMTg2IC0xMjYgLTEyOSAtMTQwDQotMjAyIC00NyAtMjUyIDQwIC0yMiAzMDYgLTI1IDQ1OSAtNSAxNDkgMTkgNTU2NSAxOCA1NjExIC0xIDU1IC0yNCA5NiAtNjYNCjI1NyAtMjY3IDg1IC0xMDcgMjEyIC0yNjQgMjgwIC0zNDkgNjkgLTg0IDE4MSAtMjI2IDI1MCAtMzE0IDkzIC0xMTkgMTM4DQotMTY5IDE3NCAtMTkyIGw0OSAtMzAgOTkxIC0zIGM1NDUgLTIgMTAwNiAwIDEwMjUgMyA4NSAxNiAxMDggMTAwIDQ2IDE3NyAtMzYNCjQ0IC0xMTEgMTQ1IC0zNjYgNDg3IC04MSAxMDggLTE4OCAyNDggLTIzOCAzMTEgLTUwIDYzIC0xMzUgMTc1IC0xODggMjUwDQotMzA5IDQzMCAtNDMzIDU5NCAtNTg2IDc3NSAtMTAzIDEyMSAtNTY2IDcyNiAtNzQxIDk2OCAtMzMgNDUgLTE2NSAyMTcgLTI5Ng0KMzgyIC0zNzggNDgxIC00NzkgNjEwIC02MDggNzgwIC02NyA4OCAtMTgyIDIzOSAtMjU3IDMzNSAtNzQgOTYgLTE3NyAyMjkNCi0yMjcgMjk1IC01MSA2NiAtMTQzIDE4MSAtMjA0IDI1NSAtNjEgNzQgLTE0NCAxODAgLTE4NCAyMzUgLTEyOCAxNzMgLTI3MA0KMzU1IC0zODAgNDkwIC01OCA3MiAtMTY3IDIwOSAtMjQxIDMwNSAtNzUgOTYgLTIyNSAyOTAgLTMzNCA0MzAgLTEwOSAxNDANCi0yNTMgMzI1IC0zMTkgNDEwIC0yNDEgMzEwIC0yOTYgMzY5IC0zNzEgMzg5IC00OCAxMyAtMjAxNCAxNCAtMjA1NyAxeiIvPjwvZz48L3N2Zz48L3N2Zz4NCg==';
