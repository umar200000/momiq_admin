const $=s=>document.querySelector(s);
let authGeneration=0,accountRenderGeneration=0,messageRenderGeneration=0,authPending=false;
function accountViewScope(){
  const auth=authGeneration,render=accountRenderGeneration,detail=state.detailVersion,selected=state.selected,section=state.section,tab=state.tab;
  return ()=>auth===authGeneration&&render===accountRenderGeneration&&detail===state.detailVersion&&selected===state.selected&&section===state.section&&tab===state.tab&&state.panel==='accounts'&&!$('#app').hidden;
}
const state={operator:null,users:[],listings:[],section:'customer',sitters:{},selected:null,tab:'profile',sitter:'',messages:[],image:null,polling:false,panel:'accounts',indexVersion:0,detailVersion:0,indexNext:null,indexLoading:false,indexError:null,detailRecord:null,chatVersion:0};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function notice(text){$('#notice').textContent=text;$('#notice').hidden=false;clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('#notice').hidden=true,5000)}
function resetAdminView(){
  ++authGeneration;if(typeof resetWalletAdmin==='function')resetWalletAdmin();state.operator=null;state.users=[];state.listings=[];state.messages=[];state.sitters={};state.image=null;state.detailRecord=null;state.selected=null;state.panel='signed-out';
  ++state.indexVersion;++state.detailVersion;++state.chatVersion;state.polling=false;state.indexLoading=false;
  for(const id of ['userList','detail','chatPanel','walletPanel'])$('#'+id).replaceChildren();
  $('#operatorIdentity').textContent='';$('#app').hidden=true;$('#login').hidden=false;
}
async function api(path,method='GET',body){
  let generation=authGeneration,timedOut=false,unauthorized=false;
  const encoded=body?JSON.stringify(body):undefined,submitted=encoded?JSON.parse(encoded):undefined;
  const transport=new AbortController();
  const deadline=setTimeout(()=>{timedOut=true;transport.abort();},60000);
  try{
    const r=await fetch('/api/admin/'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:encoded,credentials:'same-origin',redirect:'error',signal:transport.signal});
    if(generation!==authGeneration)throw Error('Sessiya o‘zgardi; sahifani qayta oching.');
    unauthorized=r.status===401;
    if(unauthorized){resetAdminView();generation=authGeneration;}
    let data,invalidJson=false;
    try{data=await r.json();}catch{invalidJson=true;}
    if(generation!==authGeneration)throw Error('Sessiya o‘zgardi; sahifani qayta oching.');
    if(timedOut)throw Error('Request deadline');
    if(!r.ok){const message=typeof data?.error==='string'&&data.error.trim()?data.error:(unauthorized?'Sessiya tugagan. Qayta kiring.':'Server xatosi');const error=Error(message);error.status=r.status;throw error;}
    if(invalidJson)throw Error('Server javobini o‘qib bo‘lmadi. Qayta urinib ko‘ring.');
    validateWriteReceipt(path,method,submitted,data);
    return data;
  }catch(error){
    if(generation!==authGeneration)throw Error('Sessiya o‘zgardi; sahifani qayta oching.');
    if(timedOut){
      const message=unauthorized?'Sessiya tugagan. Qayta kiring.':method==='GET'?'Javob kutilgan vaqtda kelmadi. Qayta urinib ko‘ring.':'Javob kutilgan vaqtda kelmadi. Amal saqlangan bo‘lishi mumkin; holatni yangilab tekshiring.';
      const failure=Error(message);failure.code='timeout';if(unauthorized)failure.status=401;throw failure;
    }
    throw error;
  }finally{clearTimeout(deadline);}
}
// Validate only documented write responses. A 2xx is not proof that the
// submitted operation was acknowledged. Keep existing form/retry state on error.
function validateWriteReceipt(path,method,body,data){
  if(method==='GET')return;
  const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const integer=v=>Number.isSafeInteger(v)&&v>=0;
  const next=(value,previous)=>integer(value)&&integer(previous)&&value===previous+1;
  const nonempty=v=>typeof v==='string'&&!!v.trim();
  const sameTime=(a,b)=>a===null&&b===null||typeof a==='string'&&typeof b==='string'&&Number.isFinite(Date.parse(a))&&Date.parse(a)===Date.parse(b);
  const reason=typeof body?.reason==='string'?body.reason.trim():undefined;
  let match,valid=true;
  if(method==='PUT'&&/^users\/[^/]+$/.test(path)||method==='DELETE'&&/^messages\/[^/]+$/.test(path)||method==='POST'&&/^reviews\/[^/]+\/moderate$/.test(path)){
    valid=object(data)&&data.ok===true;
  }else if(method==='POST'&&/^users\/[^/]+\/sitter-review$/.test(path)){
    valid=object(data)&&next(data.revision,body?.revision)&&data.profileHash===body?.profileHash&&data.reason===reason&&data.status===({approve:'approved',reject:'rejected'})[body?.decision];
  }else if(method==='POST'&&(match=/^listings\/[^/]+\/([^/]+)\/review$/.exec(path))){
    const service=decodeURIComponent(match[1]),moderation=data?.moderation?.[service];
    valid=object(data)&&next(data._revision,body?._revision)&&Array.isArray(data.listings)&&data.listings.some(item=>item?.type===service)&&object(moderation)&&
      moderation.status===({approve:'approved',reject:'rejected',suspend:'suspended'})[body?.decision]&&nonempty(moderation.status)&&moderation.reason===reason&&moderation.testOnly===(body?.testOnly??false);
  }else if(method==='PUT'&&path==='platform-settings'){
    valid=object(data)&&next(data.version,body?.version)&&integer(data.commissionBps)&&data.commissionBps<=10000&&typeof data.testOnly==='boolean'&&typeof data.qrActive==='boolean'&&
      ['commissionBps','testOnly','qrActive'].every(key=>!(key in body)||data[key]===body[key])&&
      ['recipientName','paymentInstructions'].every(key=>typeof data[key]==='string'&&(!(key in body)||data[key]===body[key].trim()))&&
      (data.qrImage===null||typeof data.qrImage==='string')&&(!('qrImage' in body)||data.qrImage===body.qrImage)&&data.currency==='UZS'&&data.provider==='paynet_xolis';
  }else if(method==='POST'&&(match=/^topups\/([^/]+)\/review$/.exec(path))){
    const row=data?.topup;
    valid=object(row)&&row.id===decodeURIComponent(match[1])&&next(row.revision,body?.revision)&&row.status===({approve:'approved',reject:'rejected',request_info:'needs_info'})[body?.decision]&&nonempty(row.status)&&row.reviewReason===reason;
    if(valid&&body.decision==='approve')valid=row.amountMinor===body.receivedAmountMinor&&row.transferReference===body.transferReference?.trim().toUpperCase();
  }else if(method==='POST'&&(match=/^topups\/([^/]+)\/corrections$/.exec(path))){
    const row=data?.correction;
    valid=object(row)&&row.topupId===decodeURIComponent(match[1])&&row.amountMinor===body?.amountMinor&&row.reason===reason&&nonempty(row.id)&&nonempty(row.entryId)&&nonempty(row.originalEntryId);
  }else if(method==='POST'&&(match=/^chat-reports\/([^/]+)\/review$/.exec(path))){
    valid=object(data)&&data.id===decodeURIComponent(match[1])&&next(data.revision,body?.revision)&&data.status===({dismiss:'dismissed',remove:'removed'})[body?.decision]&&nonempty(data.status)&&data.reviewReason===reason;
  }else if(method==='POST'&&(match=/^disputes\/([^/]+)\/resolve$/.exec(path))){
    const row=data?.case,id=decodeURIComponent(match[1]);
    valid=object(row)&&data.bookingId===id&&row.bookingId===id&&next(row.revision,body?.revision)&&row.status==='resolved'&&row.outcome===body?.outcome&&row.reason===reason&&row.refundMinor===body?.refundMinor;
  }else if(method==='POST'&&(match=/^incidents\/([^/]+)\/([^/]+)\/excuse$/.exec(path))){
    const row=data?.incident;
    valid=object(row)&&row.booking_id===decodeURIComponent(match[1])&&row.user_id===decodeURIComponent(match[2])&&next(row.revision,body?.revision)&&
      row.excused===(body?.excused===true?1:0)&&integer(data.count30Days)&&data.reviewRequired===(data.count30Days>=3);
  }else if(method==='POST'&&(match=/^work-queue\/(support|listing|chat_report)\/[^/]+(\/escalate)?$/.exec(path))){
    const event=data?.event,assignment=data?.assignment;
    // An idempotent retry returns the original event and the CURRENT assignment.
    // A later assignment must not invalidate that original successful receipt.
    valid=object(event)&&object(event.after)&&object(assignment)&&nonempty(event.id)&&next(event.revision,body?.revision)&&event.reason===reason&&
      event.after.assignee===body?.assignee&&sameTime(event.after.dueAt,body?.dueAt)&&integer(assignment.revision)&&assignment.revision>=event.revision&&
      (match[2]?event.after.escalated===true:event.after.escalated!==true);
  }
  if(!valid){const error=Error('Amal tasdiqlanmadi. Saqlangan bo‘lishi mumkin; holatni yangilab tekshiring.');error.code='unconfirmed';throw error;}
}
function requireConfirmation(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||data.ok!==true)throw Error('Amal tasdiqlanmadi. Holatni yangilab tekshiring yoki qayta urinib ko‘ring.');
}
async function startAdmin(expectedUsername){
  resetAdminView();const generation=authGeneration;
  try{
    const operator=await api('me');if(generation!==authGeneration)return;
    const labels={support:'Yordam',moderation:'Moderatsiya',finance:'Moliya',administrator:'Administrator'};
    const panels=['users','sitters','listings','topups','chatReports','bookings','disputes','support','reviews','settings','metrics','workQueue'];
    if(!operator||Array.isArray(operator)||typeof operator.username!=='string'||!operator.username.trim()||operator.username.length>100||typeof operator.role!=='string'||!Object.hasOwn(labels,operator.role)||!Array.isArray(operator.panels)||!operator.panels.length||new Set(operator.panels).size!==operator.panels.length||!operator.panels.every(id=>panels.includes(id)))throw Error('Operator huquqlari aniqlanmadi.');
    if(typeof expectedUsername==='string'&&operator.username!==expectedUsername)throw Error('Kirish tasdig‘i operator hisobiga mos kelmadi. Qayta kiring.');
    state.operator=operator;
    $('#operatorIdentity').textContent=operator.username+' · '+(labels[operator.role]||operator.role);
    for(const id of panels)$('#'+id+'Nav').hidden=!operator.panels.includes(id);
    $('#app').hidden=false;$('#login').hidden=true;
    const first=operator.panels[0];
    if(first==='users')await nav('customer');
    else if(first==='listings')await nav('listings');
    else if(first==='topups')await openWalletAdmin('topups');
    else if(first==='support')await openSupport();
    else throw Error('Operator bo‘limi topilmadi.');
  }catch(e){if(generation===authGeneration){resetAdminView();notice(e.message);}}
}
function source(photo){if(!photo)return '';const kind=photo.startsWith('/9j/')?'jpeg':photo.startsWith('UklGR')?'webp':'png';return 'data:image/'+kind+';base64,'+photo}
function avatar(user){const p=user.account.profile;if(p.photo){const img=el('img',undefined,'avatar');img.src=source(p.photo);img.alt=name(user)+' — profil rasmi';img.loading='lazy';img.onerror=()=>img.replaceWith(el('span',(p.first||'?').slice(0,1),'avatar'));return img}return el('span',(p.first||'?').slice(0,1),'avatar')}
function name(user){return [user.account.profile.first,user.account.profile.last].filter(Boolean).join(' ')||'Yangi foydalanuvchi'}
function skeleton(){const box=$('#userList');box.replaceChildren();for(let i=0;i<3;i++)box.append(el('div',undefined,'skeleton'))}
const titles={customer:'Mijozlar',sitter:'Enagalar',listings:'E’lonlar'};
const services={boarding:'Uyda boqish',homeVisit:'Uyga tashrif',personal:'Shaxsiy parvarish'};
function roles(u){return u.roles||[u.account.sitterProfile?'sitter':'customer']}
function records(){return state.section==='listings'?state.listings:state.users.filter(u=>roles(u).includes(state.section))}
async function load(more=false){
  if(more&&(state.indexLoading||!state.indexNext))return;
  const section=state.section,version=++state.indexVersion;
  const ads=section==='listings',key=ads?'listings':'users';
  const query=new URLSearchParams();
  if(!ads)query.set('role',section);
  const search=$('#search').value.trim();if(search)query.set('q',search);
  const status=$('#accountStatus').value||'all';if(status!=='all')query.set('status',status);
  const service=$('#listingService').value||'all';if(ads&&service!=='all')query.set('service',service);
  if(more)query.set('after',state.indexNext);
  state.indexLoading=true;state.indexError=null;
  if(!more){state.indexNext=null;state.detailRecord=null;++state.detailVersion;skeleton();$('#detail').replaceChildren(el('p','Ro‘yxat yangilanmoqda…'));}
  $('#refresh').disabled=true;
  try{
    const data=await api(key+(query.size?'?'+query.toString():''));
    if(version!==state.indexVersion||section!==state.section||state.panel!=='accounts')return;
    const rows=data[key];if(!Array.isArray(rows))throw Error('Ro‘yxat javobi noto‘g‘ri');if(more&&data.nextCursor===state.indexNext)throw Error('Sahifa takrorlandi; ro‘yxatni yangilang');
    const merged=new Map((more?state[key]:[]).map(row=>[row.id,row]));for(const row of rows)merged.set(row.id,row);
    state[key]=[...merged.values()];state.indexNext=data.nextCursor||null;
    if(data.sitters)state.sitters=data.sitters;
    $('#app').hidden=false;$('#login').hidden=true;
    if(!more&&!records().some(x=>x.id===state.selected))state.selected=null;
    renderList();
    if(!more){if(state.selected)await select(state.selected);else renderDetail();}
  }catch(e){
    if(version!==state.indexVersion||section!==state.section||state.panel!=='accounts')return;
    state.indexError=e.message;if(!more){state[key]=[];$('#detail').replaceChildren(el('p','Ro‘yxatni qayta yuklang.'));}notice(e.message);renderList();
  }finally{
    if(version===state.indexVersion&&section===state.section&&state.panel==='accounts'){
      state.indexLoading=false;$('#refresh').disabled=false;renderList();
    }
  }
}
function configureIndexFilters(){
  const ads=state.section==='listings',select=$('#accountStatus');select.replaceChildren();
  const statuses=ads?{all:'Barchasi',draft:'Qoralama',pending:'Tekshiruvda',approved:'Tasdiqlangan',rejected:'Rad etilgan',suspended:'To‘xtatilgan',archived:'Arxivlangan'}:{all:'Barchasi',active:'Faol',blocked:'Bloklangan'};
  if(state.section==='sitter')Object.assign(statuses,{pending:'Ariza: kutilmoqda',approved:'Ariza: tasdiqlangan',rejected:'Ariza: rad etilgan',draft:'Profil to‘ldirilmagan'});
  for(const [value,label] of Object.entries(statuses)){const option=el('option',label);option.value=value;select.append(option);}
  select.value='all';$('#listingService').value='all';$('#listingServiceLabel').hidden=!ads;
}

function sitterApplicationLabel(status){return ({draft:'Profil to‘ldirilmagan',pending:'Admin tasdig‘i kutilmoqda',approved:'Enaga tasdiqlangan',rejected:'Enaga arizasi rad etilgan'})[status]||'Ariza holati yuklanmagan';}
function renderSitterApplication(box,u,current=accountViewScope()){
  const application=u.account.sitterApplication,p=u.account.sitterProfile;
  const section=el('section',undefined,'sitterApplication');
  section.append(el('h2','Enaga bo‘lish arizasi'),el('p',sitterApplicationLabel(application?.status),'badge'));
  section.append(el('p','Bu adminning profil bo‘yicha qarori. MyID orqali shaxs tekshiruvi emas.'));
  if(application?.reason)section.append(el('p','Qaror sababi: '+application.reason));
  if(p){
    section.append(el('p','Ism: '+name(u)),el('p','Telefon: +'+u.phone),el('p','Tajriba: '+(p.years??'Ko‘rsatilmagan')+' yil'),el('p','Tavsif: '+(p.about||'Ko‘rsatilmagan')),el('p','Uy turi: '+(p.housing==='house'?'Hovli':'Kvartira')));
    const photos=el('div',undefined,'applicationPhotos');
    for(const [index,value] of [u.account.profile.photo,...(p.homePhotos||[])].entries()){
      if(!value)continue;
      const figure=el('figure'),caption=index===0?'Profil rasmi':'Uy rasmi '+index,img=el('img');
      img.src='data:image/jpeg;base64,'+value;img.alt=caption;img.loading='lazy';
      figure.append(img,el('figcaption',caption));photos.append(figure);
    }
    section.append(photos);
    if(!(p.homePhotos||[]).length)section.append(el('p','Uy rasmlari kiritilmagan. Uyda parvarish e’loniga alohida talab qilinadi.'));
  }
  if(application&&application.status!=='draft'&&state.operator?.role==='administrator'){
    const form=el('form'),label=el('label','Ariza bo‘yicha qaror sababi'),reason=el('textarea');
    reason.required=true;reason.maxLength=1000;label.append(reason);form.append(label);
    const checked=el('input');checked.type='checkbox';
    const confirmation=el('label');confirmation.append(checked,el('span','Enaganing ma’lumotlari va barcha yuklangan rasmlarini ko‘rib chiqdim.'));form.append(confirmation);
    const buttons=[];
    for(const [decision,title] of [['approve','Enagani tasdiqlash'],['reject','Arizani rad etish']]){
      const button=el('button',title);button.type='submit';button.value=decision;buttons.push(button);form.append(button);
    }
    form.onsubmit=async event=>{
      event.preventDefault();if(!current()||buttons.some(b=>b.disabled))return;
      const decision=event.submitter?.value;if(!['approve','reject'].includes(decision))return;
      if(!reason.value.trim())return notice('Qaror sababini kiriting.');
      if(!checked.checked)return notice('Ma’lumotlar va rasmlarni ko‘rib chiqqaningizni belgilang.');
      buttons.forEach(b=>b.disabled=true);
      try{
        await api('users/'+u.id+'/sitter-review','POST',{decision,reason:reason.value.trim(),revision:application.revision,profileHash:application.profileHash});
        if(!current())return;notice('Enaga arizasi bo‘yicha qaror saqlandi');await load();
      }catch(error){if(current())notice(error.message)}finally{if(current())buttons.forEach(b=>b.disabled=false);}
    };section.append(form);
  }
  box.append(section);
}
function listingName(x){return [x.profile.first,x.profile.last].filter(Boolean).join(' ')||'Enaga'}
function renderList(){const q=$('#search').value.toLowerCase();const all=records();const ads=state.section==='listings';const rows=all;$('#total').textContent=all.length;$('#activeCount').textContent=all.filter(x=>!x.blocked&&(!ads||x.active)).length;$('#blockedCount').textContent=all.filter(x=>ads?(!x.active||x.blocked):x.blocked).length;$('#totalLabel').textContent='Yuklangan '+titles[state.section].toLowerCase();$('#activeLabel').textContent=ads?'Yuklangan faol e’lonlar':'Yuklangan faol hisoblar';$('#blockedLabel').textContent=ads?'Yuklangan nofaol / bloklangan':'Yuklangan bloklangan';$('#listTitle').textContent=titles[state.section];$('#count').textContent=rows.length;const list=$('#userList');list.replaceChildren();if(!rows.length&&!state.indexError&&!state.indexLoading)list.append(el('p',(q||($('#accountStatus').value&&$('#accountStatus').value!=='all')||(ads&&$('#listingService').value&&$('#listingService').value!=='all'))?'Qidiruv va filtrlarga mos natija yo‘q.':ads?'Hozircha serverda saqlangan e’lon yo‘q.':'Bu rolda hali foydalanuvchi yo‘q.'));for(const u of rows){const b=el('button',undefined,'user'+(state.selected===u.id?' selected':''));b.append(ads?el('span','♧','avatar'):avatar(u));const label=el('div');label.append(el('b',ads?services[u.type]:name(u)),el('small',ads?listingName(u)+' · '+u.price.toLocaleString('uz-UZ')+' so‘m':'+'+u.phone));if(!ads)label.append(el('small',roles(u).map(r=>r==='sitter'?'Enaga':'Mijoz').join(' · ')));if(!ads&&state.section==='sitter')label.append(el('small',sitterApplicationLabel(u.sitterApplication?.status)));b.append(label);b.onclick=()=>select(u.id);list.append(b)}
  if(state.indexError){list.append(el('p',state.indexError));const retry=el('button','Qayta urinish');retry.onclick=()=>load(!!state.indexNext);list.append(retry);}
  else if(state.indexLoading)list.append(el('p','Yuklanmoqda…'));
  if(state.indexNext){const more=el('button','Yana yuklash','secondary');more.disabled=state.indexLoading;more.onclick=()=>load(true);list.append(more);}
}
function renderListing(){++accountRenderGeneration;const current=accountViewScope();const box=$('#detail');box.replaceChildren();const x=state.detailRecord||state.listings.find(x=>x.id===state.selected);if(!x){box.append(el('h2','E’lonni tanlang'),el('p','Tafsilotlarini ko‘rish uchun chapdagi ro‘yxatdan tanlang.'));return;}if(x._summary){box.append(el('p','Tafsilot yuklanmoqda…'));return;}box.append(el('h2',services[x.type]),el('p',listingName(x)+' · +'+x.phone,'meta'),el('span',x.blocked?'Egasi bloklangan':x.active?'Faol':'Nofaol',x.active&&!x.blocked?'badge':'badge blocked'));const fields=[['Narx',x.price.toLocaleString('uz-UZ')+' so‘m / hayvon / kun'],['Hayvon turi',x.pets.map(p=>p==='dog'?'It':'Mushuk').join(', ')],['Uy turi',x.housing==='house'?'Hovli':'Kvartira'],['Sig‘im',x.capacity==null?'—':x.capacity+' ta'],['Manzil',x.location?.address||'Ko‘rsatilmagan'],['Yangilangan',new Date(x.updated).toLocaleString('uz-UZ')]];const dl=el('dl',undefined,'listingFacts');for(const [label,value] of fields){dl.append(el('dt',label),el('dd',value))}box.append(dl);const owner=el('button','Enaga profilini ochish','secondary');owner.onclick=async()=>{await nav('sitter');await select(x.userId)};if(state.operator?.panels.includes('sitters'))box.append(owner);renderListingReview(box,x)}
function renderListingReview(box,x,current=accountViewScope()){
  const labels={draft:'Qoralama',pending:'Tekshiruvda',approved:'Tasdiqlangan',rejected:'Rad etilgan',suspended:'To‘xtatilgan',archived:'Arxivlangan'};
  const status=x.moderation||{status:'pending'};
  const administratorRequired=status.requiresAdminApproval??['rejected','suspended'].includes(status.status);
  box.append(el('h3','Moderatsiya: '+(labels[status.status]||status.status)));
  if(status.reason)box.append(el('p',status.reason));
  if(administratorRequired)box.append(el('p','Avvalgi rad etish yoki to‘xtatish qarori saqlangan. Qayta ko‘rsatishni faqat administrator tasdiqlaydi.','meta'));
  if(status.testOnly)box.append(el('p','TEST e’lon. MyID tekshiruvidan o‘tmagan.','meta'));
  if(x.missing?.length)box.append(el('p','Yetishmayapti: '+x.missing.join(', '),'meta'));
  box.append(el('p','Katalogda ko‘rinish uchun tasdiq, faol holat va kamida 15 000 so‘m balans kerak. Profil yoki narx o‘zgarsa qayta tekshiruv talab qilinadi.','meta'));
  const form=el('form');const reasonLabel=el('label','Qaror sababi');const reason=el('textarea');reason.required=true;reason.maxLength=1000;reason.rows=3;reasonLabel.append(reason);form.append(reasonLabel);
  const testLabel=el('label');const testOnly=el('input');testOnly.type='checkbox';testOnly.checked=false;testLabel.append(testOnly,el('span','Faqat test muhitidagi test e’lonni tasdiqlayapman (MyID o‘rnini bosmaydi).'));form.append(testLabel);
  const actions=el('div',undefined,'actions');const buttons=[];
  for(const [decision,label] of [['approve','Tasdiqlash'],['reject','Rad etish'],['suspend','To‘xtatish']]){
    if(decision==='approve'&&administratorRequired&&state.operator?.role!=='administrator')continue;
    const button=el('button',label,decision==='approve'?'':'secondary');button.type='submit';button.value=decision;buttons.push(button);actions.append(button);
  }
  form.append(actions);form.onsubmit=async event=>{
    event.preventDefault();if(!current()||buttons.some(b=>b.disabled))return;const decision=event.submitter?.value;
    if(!decision||!reason.value.trim())return notice('Qaror sababini kiriting.');
    if(decision==='approve'&&administratorRequired&&state.operator?.role!=='administrator')return notice('Qayta ko‘rsatishni faqat administrator tasdiqlaydi.');
    if(decision==='approve'&&!testOnly.checked)return notice('Hozir faqat belgilangan test e’lon tasdiqlanadi.');
    buttons.forEach(b=>b.disabled=true);
    try{await api('listings/'+x.userId+'/'+x.type+'/review','POST',{decision,reason:reason.value.trim(),testOnly:testOnly.checked,_revision:x._revision});if(!current())return;notice('Moderatsiya qarori saqlandi');await load()}
    catch(error){if(current())notice(error.message)}finally{if(current())buttons.forEach(b=>b.disabled=false)}
  };box.append(form);
}
async function select(id){
  const version=++state.detailVersion,section=state.section;
  state.selected=id;state.image=null;state.detailRecord=null;renderList();
  const row=records().find(x=>x.id===id);
  if(row&&!row._summary){state.detailRecord=row;renderDetail();return;}
  $('#detail').replaceChildren(el('p','Tafsilot yuklanmoqda…'));
  try{
    const ads=section==='listings';
    const path=ads?'listings/'+id.replace(':','/'):'users/'+id;
    const data=await api(path);
    if(version!==state.detailVersion||section!==state.section||state.panel!=='accounts')return;
    state.detailRecord=ads?data.listing:data.user;
    if(!state.detailRecord)throw Error('Tafsilot javobi noto‘g‘ri');
    if(data.sitters)state.sitters=data.sitters;
    if(!state.sitters[state.sitter])state.sitter=Object.keys(state.sitters)[0]||'';
    renderDetail();
  }catch(e){
    if(version!==state.detailVersion||section!==state.section||state.panel!=='accounts')return;
    const retry=el('button','Tafsilotni qayta yuklash');retry.onclick=()=>select(id);
    $('#detail').replaceChildren(el('p',e.message),retry);
  }
}

function renderDetail(){++accountRenderGeneration;const current=accountViewScope();if(state.section==='listings')return renderListing();const u=state.detailRecord||state.users.find(x=>x.id===state.selected);if(!u){$('#detail').replaceChildren(el('h2','Foydalanuvchini tanlang'),el('p','Profilni ko‘rish uchun chapdagi ro‘yxatdan tanlang.'));return;}const box=$('#detail');box.replaceChildren();if(u._summary){box.append(el('p','Tafsilot yuklanmoqda…'));return;}const head=el('div',undefined,'profileHead');head.append(avatar(u));const info=el('div');info.append(el('h2',name(u)),el('p','+'+u.phone),el('span',u.blocked?'Bloklangan':'Faol',u.blocked?'badge blocked':'badge'));info.append(el('p',roles(u).map(r=>r==='sitter'?'Enaga':'Mijoz').join(' · ')));head.append(info);box.append(head);if(u.account.sitterProfile){const p=u.account.sitterProfile;box.append(el('p','Tajriba: '+(p.years??'—')+' yil · '+(p.housing==='house'?'Hovli':'Kvartira'),'meta'));if(p.about)box.append(el('p',p.about,'meta'));}const tabs=el('div',undefined,'tabs');for(const [key,label]of [['profile','Profil'],['chat','Suhbat']]){const b=el('button',label,state.tab===key?'active':'');b.onclick=()=>{state.tab=key;renderDetail()};tabs.append(b)}box.append(tabs);if(state.tab==='chat')return renderChat(box,u);if(roles(u).includes('sitter'))renderSitterApplication(box,u,current);const form=el('form');const fields=el('div',undefined,'fields');for(const [key,label]of [['first','Ism'],['last','Familiya']]){const l=el('label',label);const input=el('input');input.name=key;input.value=u.account.profile[key];input.required=true;input.maxLength=100;l.append(input);fields.append(l)}form.append(fields);const upload=el('label','Profil rasmi (PNG/JPEG/WebP, 3 MB gacha)');const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';upload.append(file);form.append(upload);const reasonLabel=el('label','Profil o‘zgarishi yoki bloklash sababi (ichki audit)'),reason=el('textarea');reason.required=true;reason.maxLength=1000;reasonLabel.append(reason);form.append(reasonLabel);let newPhoto=u.account.profile.photo,picking=false,pickGeneration=0;
file.onchange=async()=>{if(!current()||save.disabled&&!picking)return;const generation=++pickGeneration,selected=file.files[0];const active=()=>current()&&generation===pickGeneration;picking=true;save.disabled=block.disabled=true;try{const photo=await readImage(selected);if(active()){newPhoto=photo;notice('Rasm tanlandi. Saqlashni bosing.')}}catch(e){if(active())notice(e.message)}finally{if(active()){picking=false;save.disabled=block.disabled=false;}}};const actions=el('div',undefined,'actions');const save=el('button','Saqlash');const block=el('button',u.blocked?'Blokdan chiqarish':'Hisobni bloklash','danger');block.type='button';block.onclick=async()=>{if(!current()||picking)return;if(block.disabled||!reason.value.trim()){notice('Sababni kiriting.');return;}if(!confirm(u.blocked?'Hisobni faollashtirasizmi?':'Foydalanuvchi hisobini bloklaysizmi?'))return;block.disabled=true;try{await api('users/'+u.id,'PUT',{blocked:!u.blocked,_revision:u.account._revision,reason:reason.value.trim()});if(!current())return;notice('Holat yangilandi');await load()}catch(e){if(current())notice(e.message)}finally{if(current())block.disabled=false}};const remove=el('button','Rasmni olib tashlash','secondary');remove.type='button';remove.onclick=()=>{if(!current()||save.disabled&&!picking)return;++pickGeneration;picking=false;save.disabled=block.disabled=false;newPhoto=null;file.value='';notice('Rasmni olib tashlash uchun Saqlashni bosing.')};actions.append(save,remove,block);form.append(actions);form.onsubmit=async e=>{e.preventDefault();if(!current()||picking)return;if(save.disabled||!reason.value.trim()){notice('Sababni kiriting.');return;}const profile={first:form.elements.first.value.trim(),last:form.elements.last.value.trim(),photo:newPhoto};if(Object.keys(profile).every(key=>profile[key]===(u.account.profile[key]??(key==='photo'?null:'')))){notice('O‘zgarish yo‘q.');return;}save.disabled=true;try{const account=structuredClone(u.account);account.profile=profile;requireConfirmation(await api('users/'+u.id,'PUT',{account,_revision:u.account._revision,reason:reason.value.trim()}));if(!current())return;notice('Profil saqlandi');await load()}catch(e){if(current())notice(e.message)}finally{if(current())save.disabled=false}};box.append(form);box.append(el('p','Ro‘yxatdan o‘tgan: '+new Date(u.created).toLocaleString('uz-UZ'), 'meta'));box.append(el('p','Saqlangan enagalar: '+u.account.favorites.length+' · Manzillar: '+u.account.addresses.length,'meta'));for(const a of u.account.addresses)box.append(el('p',(a.label||'Manzil')+': '+a.address,'meta'));for(const p of (u.account.pets||[]))box.append(el('p','Hayvon: '+(p.name||p.type)+' · '+p.type,'meta'));if((u.account.support||[]).length)box.append(el('h2','Murojaatlar'));for(const m of (u.account.support||[]))box.append(el('p',m.text,'meta'))}
async function readImage(file){if(!file)return null;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>3*1024*1024)throw Error('PNG/JPEG/WebP, 3 MB gacha rasm tanlang');return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('Rasm o‘qilmadi'));r.readAsDataURL(file)})}
function renderChat(box,u){
  if(!Object.keys(state.sitters).length){box.append(el('p','Hozircha enagalar bilan suhbat yo‘q.'));return;}
  const version=++state.chatVersion,detailVersion=state.detailVersion;
  const current=()=>version===state.chatVersion&&detailVersion===state.detailVersion&&state.panel==='accounts'&&state.selected===u.id&&state.tab==='chat'&&!$('#app').hidden;
  const top=el('div',undefined,'chatTop'),label=el('label','Suhbatdagi enaga'),select=el('select');
  for(const [id,n] of Object.entries(state.sitters)){const option=el('option',n);option.value=id;select.append(option);}
  select.value=state.sitter;select.onchange=()=>{if(current()){state.sitter=select.value;drawMessages();}};label.append(select);top.append(label);box.append(top);
  const messages=el('div',undefined,'messages');messages.id='messages';box.append(messages);
  const form=el('form',undefined,'composer'),input=el('textarea'),attachment=el('input'),send=el('button','Javob yuborish →');
  input.placeholder='Momiq yordam xizmati sifatida javob yozing…';input.rows=2;input.maxLength=4000;input.name='text';
  attachment.type='file';attachment.accept='image/png,image/jpeg,image/webp';attachment.setAttribute('aria-label','Rasm biriktirish');send.disabled=u.blocked;
  let image=null,pending=null,picking=false,pickGeneration=0,sending=false;
  attachment.onchange=async()=>{
    if(!current()||pending||sending)return;
    const generation=++pickGeneration,file=attachment.files[0];const active=()=>current()&&generation===pickGeneration;
    picking=true;send.disabled=true;
    try{const result=file?await readImage(file):null;if(active())image=result;}
    catch(e){if(active()){attachment.value='';image=null;notice(e.message);}}
    finally{if(active()){picking=false;send.disabled=u.blocked;}}
  };
  form.append(input,attachment,send);
  form.onsubmit=async event=>{
    event.preventDefault();if(!current()||send.disabled||picking||(!pending&&!input.value.trim()&&!image))return;
    pending??={sitter:select.value,text:input.value.trim(),image,requestId:crypto.randomUUID()};
    sending=true;send.disabled=true;input.disabled=attachment.disabled=select.disabled=true;
    try{
      const data=await api('users/'+u.id+'/messages','POST',pending);if(!current())return;
      pending=null;state.messages=data.messages;input.value='';attachment.value='';image=null;drawMessages(true);
      input.disabled=attachment.disabled=select.disabled=false;send.textContent='Javob yuborish →';
    }catch(e){if(current()){notice(e.message);send.textContent='Ayni javobni qayta yuborish';}}
    finally{if(current()){sending=false;send.disabled=u.blocked;}}
  };
  box.append(form,el('p','Javob Momiq yordam xizmati nomidan yuboriladi. Mijoz muallifni ko‘radi; admin amali audit jurnalida saqlanadi.','meta'));refreshChat(true);
}
async function refreshChat(scroll=false){
  if(state.panel!=='accounts'||state.section==='listings'||!state.selected||state.tab!=='chat'||$('#app').hidden)return;
  // Only the current view owns its poll; an obsolete request must not stall it.
  if(state.polling&&state.polling.current())return;
  const view=accountViewScope(),uid=state.selected,version=state.chatVersion,sitter=state.sitter;
  const current=()=>view()&&version===state.chatVersion&&sitter===state.sitter&&state.polling===pending;
  const pending={current};state.polling=pending;
  try{const data=await api('users/'+uid+'/messages');if(current()){state.messages=data.messages;drawMessages(scroll);}}
  catch(e){if(current())notice(e.message);}
  finally{if(state.polling===pending)state.polling=false;}
}
function drawMessages(scroll=false){
  const box=$('#messages');if(!box)return;
  const view=accountViewScope(),version=state.chatVersion,sitter=state.sitter,render=++messageRenderGeneration;
  const current=()=>view()&&version===state.chatVersion&&sitter===state.sitter&&render===messageRenderGeneration;
  const wasBottom=box.scrollHeight-box.scrollTop-box.clientHeight<50,previous=box.scrollTop;
  box.replaceChildren();const messages=state.messages.filter(x=>x.sitter===sitter);
  if(!messages.length)box.append(el('p','Hali xabar yo‘q. Suhbatni boshlang.'));
  for(const m of messages){
    const bubble=el('div',undefined,m.mine?'bubble':'bubble reply');
    if(m.image){const img=el('img');img.src=source(m.image);img.alt='Yuborilgan rasm';bubble.append(img);}
    if(m.text)bubble.append(el('div',m.text));
    bubble.append(el('small',(m.mine?'Mijoz':'Momiq yordam xizmati')+' · '+new Date(m.time).toLocaleString('uz-UZ')));
    const del=el('button','O‘chirish');let pendingDelete=null;
    del.onclick=async()=>{
      if(!current()||del.disabled)return;
      if(!pendingDelete){
        const reason=prompt('Xabarni o‘chirish sababi (matn va rasm qayta tiklanmaydi):');
        if(reason===null)return;
        if(!reason.trim()){notice('Sababni kiriting.');return;}
        pendingDelete={reason:reason.trim()};
      }
      del.disabled=true;
      try{await api('messages/'+m.id,'DELETE',pendingDelete);if(current())await refreshChat();}
      catch(e){if(current()){notice(e.message);del.textContent='Ayni o‘chirishni qayta yuborish';}}
      finally{if(current())del.disabled=false;}
    };
    bubble.append(del);box.append(bubble);
  }
  box.scrollTop=scroll||wasBottom?box.scrollHeight:previous;
}
function authFailureIsCurrent(generation,error){
  return generation===authGeneration||(error.status===401&&generation+1===authGeneration&&state.panel==='signed-out');
}
$('#loginForm').onsubmit=async e=>{
  e.preventDefault();if(authPending)return;
  authPending=true;resetAdminView();const generation=authGeneration;
  const form=e.target,b=form.querySelector('button'),logout=$('#logout');
  const credentials={username:form.username.value,password:form.password.value};
  form.password.value='';b.disabled=logout.disabled=true;
  try{requireConfirmation(await api('login','POST',credentials));if(generation===authGeneration)await startAdmin(credentials.username.trim());}
  catch(error){if(authFailureIsCurrent(generation,error))notice(error.message);}
  finally{authPending=false;b.disabled=logout.disabled=false;}
};
$('#logout').onclick=async()=>{
  if(authPending)return;authPending=true;
  const generation=authGeneration,button=$('#logout');button.disabled=true;
  try{requireConfirmation(await api('logout','POST',{}));if(generation===authGeneration)resetAdminView();}
  catch(error){if(authFailureIsCurrent(generation,error))notice(error.message);}
  finally{authPending=false;button.disabled=false;}
};
let indexSearchTimer;$('#refresh').onclick=()=>load();$('#search').oninput=()=>{renderList();clearTimeout(indexSearchTimer);indexSearchTimer=setTimeout(()=>load(),300);};$('#accountStatus').onchange=()=>load();$('#listingService').onchange=()=>load();
function nav(section){$('#workQueueNav').classList.toggle('active',false);$('#bookingsNav').classList.toggle('active',false);$('#disputesNav').classList.toggle('active',false);state.panel='accounts';state.detailRecord=null;++state.detailVersion;$('#supportNav').classList.toggle('active',false);$('#reviewsNav').classList.toggle('active',false);$('#chatPanel').hidden=true;$('#chatReportsNav').classList.toggle('active',false);$('#walletPanel').hidden=true;$('#accountWorkspace').hidden=false;$('#accountStats').hidden=false;$('#metricsNav').classList.toggle('active',false);$('#topupsNav').classList.toggle('active',false);$('#settingsNav').classList.toggle('active',false);$('#refresh').onclick=()=>load();state.section=section;state.tab='profile';state.selected=null;state.messages=[];$('#search').value='';$('#heading').textContent=titles[section];for(const [id,key]of [['usersNav','customer'],['sittersNav','sitter'],['listingsNav','listings']])$('#'+id).classList.toggle('active',section===key);configureIndexFilters();renderList();renderDetail();return load()}
$('#usersNav').onclick=()=>nav('customer');$('#sittersNav').onclick=()=>nav('sitter');$('#listingsNav').onclick=()=>nav('listings');
setInterval(()=>{if(!document.hidden)refreshChat()},3000);configureIndexFilters();document.addEventListener('DOMContentLoaded',startAdmin,{once:true});
