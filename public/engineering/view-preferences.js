// Local display preferences only. The authenticated actor, never the preview role, owns the key.
(() => {
  const fields=[['details','Category'],['building','Building Type'],['location','Location'],['owner','Engineer'],['general','Overall Status']];
  const defaults=()=>({version:1,hidden:[],hiddenGroups:[],order:fields.map(([id])=>id),groups:[],density:'compact'});
  let current=defaults(),actor=null,storageKey=null;
  const unique=value=>Array.isArray(value)?[...new Set(value.filter(item=>typeof item==='string'&&item.length<100))].slice(0,100):[];
  const known=fields.map(([id])=>id);
  function normalize(value){
    const data=value&&typeof value==='object'?value:{};
    return {...defaults(),hidden:unique(data.hidden).filter(id=>known.includes(id)),hiddenGroups:unique(data.hiddenGroups),
      order:[...unique(data.order).filter(id=>known.includes(id)),...known].filter((id,i,a)=>a.indexOf(id)===i),
      groups:unique(data.groups),density:data.density==='comfortable'?'comfortable':'compact'};
  }
  function syncActor(id,project){
    const next=typeof id==='string'?id:null;
    const key=next?'nitaq-engineering-view-v1:'+encodeURIComponent(project)+':'+encodeURIComponent(next):null;
    if(key===storageKey)return;
    actor=next;storageKey=key;current=defaults();
    if(typeof expandedProjectCards!=='undefined')expandedProjectCards.clear();
    if(key)try{current=normalize(JSON.parse(localStorage.getItem(key)||'null'));}catch{}
    if(typeof hiddenColumnGroups!=='undefined')hiddenColumnGroups=new Set(current.hiddenGroups);
    document.documentElement.dataset.workspaceDensity=current.density;
  }
  function save(patch){
    current=normalize({...current,...patch});
    if(storageKey)try{localStorage.setItem(storageKey,JSON.stringify(current));}
    catch{if(typeof toast==='function')toast('إعدادات العرض متاحة للجلسة فقط؛ تعذر حفظها على الجهاز.');}
    document.documentElement.dataset.workspaceDensity=current.density;
  }
  function sortGroups(list){
    const rank=id=>{const i=current.groups.indexOf(id);return i<0?1000:i;};
    return [...list].sort((a,b)=>rank(a[0])-rank(b[0]));
  }
  function decorateTable(){
    const grid=document.getElementById('table');
    if(!grid||typeof view==='undefined'||view!=='projects'||!grid.tHead)return;
    const head=grid.tHead.rows[0];
    if(!head||head.cells.length<7)return;
    const annotate=row=>{
      if(row.cells.length<7||row.querySelector('.empty'))return;
      const cells=Array.from(row.cells).slice(2,7);
      cells.forEach((cell,i)=>{cell.dataset.viewColumn=known[i];cell.hidden=current.hidden.includes(known[i]);});
      const anchor=row.cells[7]||null;
      for(const id of current.order)row.insertBefore(cells[known.indexOf(id)],anchor);
    };
    annotate(head);
    for(const row of grid.tBodies[0]?.rows||[])annotate(row);
  }
  function printColumns(columns){
    const base=new Map(columns.filter(c=>known.includes(c.id)).map(c=>[c.id,c]));
    return [...columns.filter(c=>['id','name'].includes(c.id)),...current.order.filter(id=>!current.hidden.includes(id)&&base.has(id)).map(id=>base.get(id)),...columns.filter(c=>!known.includes(c.id)&&!['id','name'].includes(c.id))];
  }
  function settingsHtml(){
    const escape=window.NitaqView.escape;
    const row=(id,label,index,total,kind)=>'<div class="view-order-row"><label><input type="checkbox" data-personal-column="'+id+'" '+(!current.hidden.includes(id)?'checked':'')+'> '+label+'</label><button type="button" class="btn xs" data-view-move="'+id+'" data-kind="'+kind+'" data-step="-1" aria-label="تقديم '+label+'" '+(index===0?'disabled':'')+'>↑</button><button type="button" class="btn xs" data-view-move="'+id+'" data-kind="'+kind+'" data-step="1" aria-label="تأخير '+label+'" '+(index===total-1?'disabled':'')+'>↓</button></div>';
    const all=typeof columnGroups==='function'?sortGroups(columnGroups()):[];
    return '<fieldset class="view-preferences"><legend>بيانات المشروع وترتيبها</legend><p class="sub">رقم المشروع والمالك ثابتان. إخفاء الأعمدة لا يغيّر البيانات.</p>'+current.order.map((id,i)=>row(id,fields.find(f=>f[0]===id)[1],i,current.order.length,'base')).join('')+
      '</fieldset><fieldset class="view-preferences"><legend>ترتيب مجموعات المراحل</legend>'+all.map(([id,label],i)=>'<div class="view-order-row"><span>'+escape(label)+'</span><button type="button" class="btn xs" data-view-move="'+escape(id)+'" data-kind="group" data-step="-1" aria-label="تقديم '+escape(label)+'" '+(i===0?'disabled':'')+'>↑</button><button type="button" class="btn xs" data-view-move="'+escape(id)+'" data-kind="group" data-step="1" aria-label="تأخير '+escape(label)+'" '+(i===all.length-1?'disabled':'')+'>↓</button></div>').join('')+
      '</fieldset><label for="viewDensity">كثافة الجدول</label><select id="viewDensity"><option value="compact" '+(current.density==='compact'?'selected':'')+'>مختصر</option><option value="comfortable" '+(current.density==='comfortable'?'selected':'')+'>مريح</option></select><p class="sub">الإعدادات محفوظة لحسابك على هذا المتصفح فقط، ولا تغيّر عرض بقية الفريق.</p><button type="button" class="btn" id="resetPersonalView">استعادة العرض الافتراضي</button>';
  }
  function refreshQuickPhases(){
    const filter=document.getElementById('filter');
    for(const button of document.querySelectorAll('[data-quick-phase]'))button.setAttribute('aria-pressed',String(button.dataset.quickPhase===filter?.value));
  }
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.NitaqView={syncActor,save,sortGroups,decorateTable,printColumns,settingsHtml,refreshQuickPhases,escape,get preferences(){return structuredClone(current);}};
  document.addEventListener('change',event=>{
    const id=event.target.dataset?.personalColumn;
    if(id&&known.includes(id)){save({hidden:event.target.checked?current.hidden.filter(x=>x!==id):[...current.hidden,id]});render();}
    if(event.target.id==='viewDensity'){save({density:event.target.value});render();}
  });
  function refreshSettings(button){
    const dialog=document.getElementById('edit'),top=dialog.scrollTop;
    const id=button.id,move=button.dataset.viewMove,kind=button.dataset.kind,step=button.dataset.step;
    render();openColumnVisibility();
    const candidates=move?[...dialog.querySelectorAll('[data-view-move]')].filter(item=>item.dataset.viewMove===move&&item.dataset.kind===kind):[];
    const target=id?document.getElementById(id):candidates.find(item=>item.dataset.step===step&&!item.disabled)||candidates.find(item=>!item.disabled);
    target?.focus({preventScroll:true});dialog.scrollTop=top;
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.id==='resetPersonalView'){
      save(defaults());hiddenColumnGroups=new Set();refreshSettings(button);return;
    }
    const id=button.dataset.viewMove;if(!id)return;
    const group=button.dataset.kind==='group';
    const order=group?sortGroups(columnGroups()).map(([key])=>key):[...current.order];
    const index=order.indexOf(id),next=index+Number(button.dataset.step);
    if(index<0||next<0||next>=order.length)return;
    [order[index],order[next]]=[order[next],order[index]];
    save(group?{groups:order}:{order});refreshSettings(button);
  });
})();
