(()=>{
 const modal=document.createElement('dialog')
 modal.id='projectBids';modal.setAttribute('aria-label','مقارنة العروض');document.body.append(modal)
 const money=v=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
 const num=(v,places)=>{
  if(!new RegExp('^[0-9]{1,8}([.][0-9]{1,'+places+'})?$').test(v))throw Error('راجع القيم الرقمية. الكمية حتى ٣ منازل والسعر حتى منزلتين.')
  return Number(v)
 }
 const cents=(qty,price)=>{const v=Math.round(qty*1000)*Math.round(price*100);if(!Number.isSafeInteger(v+500))throw Error('قيمة البند تجاوزت الحد المسموح');return Math.floor((v+500)/1000)}
 let versions=[],dirty=false
 const warn=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
 const discard=()=>!dirty||confirm('لم تنزّل نسخة من آخر التعديلات. تجاهلها؟')
 modal.oncancel=e=>{if(!discard())e.preventDefault()}
 modal.onclose=()=>{versions=[];dirty=false;modal.replaceChildren();window.removeEventListener('beforeunload',warn)}
 window.projectBids=p=>{
 if(!managerPreview()||stopped(p)||!projects.includes(p)||modal.open)return
 window.addEventListener('beforeunload',warn)
 show(p)
 }
 function show(p,index=versions.length-1){
 const valid=()=>managerPreview()&&projects.includes(p)&&!stopped(p)
 if(!valid())return
 const rev=versions[index]
 const input=(key,label,required=true)=>'<label>'+label+'<input name="'+key+'" '+(required?'required':'')+' maxlength="180"></label>'
 const head='<div class="arHead"><h2>مقارنة عروض المقاولين · '+esc(p.id)+'</h2><button class="btn" id="endOffers">إغلاق</button></div><p>القيم بالدرهم قبل الضريبة. الإصدار المحفوظ ثابت. لا يتم اعتماد ترسية أو إنشاء فاتورة.</p>'
 const save=fn=>{
 if(!valid())throw Error('راجع صلاحياتك وأعد فتح المشروع')
 const count=versions.length
 fn()
 if(new Blob([JSON.stringify(versions)]).size>4999000){if(count===versions.length)rev.offers.pop();else versions.pop();throw Error('تجاوزت حد الملف. أعد فتح الملف وابدأ ملفًا جديدًا.')}
 dirty=true
 }
 function draw(){
 const offers=rev?.offers||[]
 const table=rev?'<div class="bidGrid"><table><thead><tr><th>البند</th><th>الكمية</th>'+offers.map(o=>'<th>'+esc(o.name)+'<small>'+esc(o.date)+'</small>'+'</th>').join('')+'</tr></thead><tbody>'+rev.lines.map((l,j)=>'<tr><td>'+esc(l.code+' · '+l.title)+'</td><td>'+esc(l.qty+' '+l.unit)+'</td>'+offers.map(o=>'<td>'+(o.prices[j]==null?'<b class="arLate">غير مسعّر</b>':money(cents(l.qty,o.prices[j])/100)+'<small>سعر الوحدة '+money(o.prices[j])+'</small>')+'</td>').join('')+'</tr>').join('')+['إجمالي المسعّر','المدة','الدفع','الاستثناءات'].map((label,i)=>'<tr><th colspan="2">'+label+'</th>'+offers.map(o=>'<td>'+esc([money(o.prices.reduce((a,v,j)=>v==null?a:a+cents(rev.lines[j].qty,v),0)/100)+(o.prices.includes(null)?' · جزئي':''),o.duration,o.payment,o.exclusions][i])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':''
 modal.innerHTML=head+'<p>ملف محلي فقط · نزّل الملف بعد التعديل واحتفظ به في مكان آمن. الأسعار غير مشفّرة ولا تتزامن مع الفريق.</p><label>فتح ملف المشروع<input id="readBids" type="file" accept=".json"></label><button class="btn" id="writeBids" '+(versions.length?'':'disabled')+'>تنزيل ملف العروض'+(dirty?' • تعديلات جديدة':'')+'</button><p role="alert" id="bidError"></p>'+(rev?'<label>إصدار جدول الكميات<select id="bidRevision">'+versions.map((v,j)=>'<option value="'+j+'" '+(j===index?'selected':'')+'>R'+(j+1)+' · '+esc(v.date)+'</option>').join('')+'</select></label>'+table+'<button class="btn primary" id="addQuote">إضافة عرض لهذا الإصدار</button> ':'')+'<button class="btn" id="addRevision">إصدار كميات جديد</button><div id="bidBody"></div>'
 $('#endOffers').onclick=()=>{if(discard())modal.close()}
 const project=String(p.id)
 $('#writeBids').onclick=()=>{
 if(!valid())return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'nitaq-bids-1',project,versions})],{type:'application/json'}))
 a.download='BOQ-'+project+'-'+Date.now()+'.json'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 dirty=false;$('#writeBids').textContent='تنزيل ملف العروض'
 }
 $('#readBids').onchange=async e=>{
 const el=e.target,file=el.files[0]
 if(!file)return
 try{
 if(file.size>5000000)throw Error()
 const data=JSON.parse(await file.text())
 const str=t=>typeof t==='string'&&t.trim().length
 const arr=v=>Array.isArray(v)&&v.length
 const date=d=>str(d)&&/^\d{4}-\d{2}-\d{2}$/.test(d)
 const number=(v,n)=>typeof v==='number'&&num(String(v),n)===v
 if(data.format!=='nitaq-bids-1'||data.project!==project||!arr(data.versions))throw Error()
 for(const r of data.versions){
 if(!date(r.date)||!arr(r.lines)||!Array.isArray(r.offers)||new Set(r.lines.map(l=>l.code.trim().toUpperCase())).size!==r.lines.length)throw Error()
 for(const l of r.lines)if(![l.code,l.title,l.unit].every(str)||!number(l.qty,3)||!l.qty)throw Error()
 for(const o of r.offers){
 if(!date(o.date)||![o.name,o.duration,o.payment,o.exclusions].every(str)||!arr(o.prices)||o.prices.length!==r.lines.length||o.prices.every(x=>x===null)||!o.prices.every(x=>x===null||number(x,2)))throw Error()
 if(!Number.isSafeInteger(o.prices.reduce((a,x,j)=>x===null?a:a+cents(r.lines[j].qty,x),0)))throw Error()
 }
 }
 if(el.isConnected&&valid()&&discard()){versions=data.versions;dirty=false;show(p)}
 }catch{if(el.isConnected)$('#bidError').textContent='ملف غير صالح أو أكبر من ٥ ميجابايت أو يخص مشروعًا آخر.'}
 el.value=''
 }
 const form=(html,submit)=>{
 $('#bidBody').innerHTML='<form>'+html+'<p class="arLate" role="alert"></p><button class="btn primary">حفظ</button></form>'
 const f=$('#bidBody form')
 f.onsubmit=e=>{e.preventDefault();try{submit(new FormData(f))}catch(err){f.querySelector('p').textContent=err.message}}
 f.querySelector('input,textarea').focus()
 }
 $('#addRevision').onclick=()=>form('<label>كل سطر كود | وصف | وحدة | كمية. يمكن لصق ٤ أعمدة من Excel<textarea required name="lines" rows="6">'+esc((rev?.lines||[]).map(l=>[l.code,l.title,l.unit,l.qty].join(' | ')).join('\n'))+'</textarea></label>',f=>{
 const seen=new Set()
 const lines=f.get('lines').trim().split(/\r?\n/).map((s,j)=>{
 const fields=s.split(/[|\t]/).map(v=>v.trim()),[code,title,unit,q]=fields
 if(fields.length!==4||fields.some(x=>!x)||seen.has(code.toUpperCase()))throw Error('سطر ناقص أو كود مكرر عند '+(j+1))
 seen.add(code.toUpperCase());const qty=num(q,3);if(!qty)throw Error('الكمية يجب أن تكون موجبة')
 return {code,title,unit,qty}
 })
 save(()=>{versions.push({date:new Date(Date.now()+14400000).toISOString().slice(0,10),lines,offers:[]})})
 show(p)
 })
 if(rev){
 $('#bidRevision').onchange=e=>show(p,+e.target.value)
 $('#addQuote').onclick=()=>form(input('name','المقاول')+'<button type="button" class="btn xs" data-crm-pick="one">اختيار من السجل</button>'+input('duration','مدة التنفيذ')+input('payment','شروط الدفع')+input('exclusions','الاستثناءات أو اكتب لا يوجد')+'<p>سعر الوحدة لكل بند. اترك الخانة فارغة للبند غير المسعّر.</p>'+rev.lines.map((l,j)=>input('v'+j,esc(l.code+' · '+l.title+' / '+l.unit),false)).join(''),f=>{
 const offer={date:new Date(Date.now()+14400000).toISOString().slice(0,10)}
 for(const k of ['name','duration','payment','exclusions']){offer[k]=f.get(k).trim();if(!offer[k])throw Error('أكمل بيانات العرض')}
 if(offers.some(o=>o.name.toLowerCase()===offer.name.toLowerCase()))throw Error('اسم العرض مكرر. حدّد رقم المراجعة مع الاسم.')
 offer.prices=rev.lines.map((l,j)=>{const s=f.get('v'+j).trim();return s?num(s,2):null})
 if(offer.prices.every(v=>v===null))throw Error('سعّر بندًا واحدًا على الأقل')
 const sum=offer.prices.reduce((a,v,j)=>v==null?a:a+cents(rev.lines[j].qty,v),0)
 if(!Number.isSafeInteger(sum))throw Error('الإجمالي خارج النطاق')
 save(()=>{rev.offers.push(offer)})
 show(p,index)
 })
 }
 }
 draw();if(!modal.open)modal.showModal()
 }
})()
