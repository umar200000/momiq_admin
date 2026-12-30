const $=s=>document.querySelector(s);
const state={users:[],listings:[],bookings:[],section:'customer',orderTab:'pending',order:null,support:{telegram:''},sitters:{},selected:null,tab:'profile',sitter:'',messages:[],polling:false};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function notice(text){$('#notice').textContent=text;$('#notice').hidden=false;clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('#notice').hidden=true,5000)}
async function api(path,method='GET',body){const r=await fetch('/api/admin/'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});const data=await r.json();if(!r.ok){if(r.status===401){$('#app').hidden=true;$('#login').hidden=false}throw Error(data.error||'Server xatosi')}return data}
function source(photo){if(!photo)return '';const kind=photo.startsWith('/9j/')?'jpeg':photo.startsWith('UklGR')?'webp':'png';return 'data:image/'+kind+';base64,'+photo}
function avatar(user){const p=user.account.profile;if(p.photo){const img=el('img',undefined,'avatar');img.src=source(p.photo);img.alt=name(user)+' — profil rasmi';img.loading='lazy';img.onerror=()=>img.replaceWith(el('span',(p.first||'?').slice(0,1),'avatar'));return img}return el('span',(p.first||'?').slice(0,1),'avatar')}
function name(user){return [user.account.profile.first,user.account.profile.last].filter(Boolean).join(' ')||'Yangi foydalanuvchi'}
function skeleton(){const box=$('#userList');box.replaceChildren();for(let i=0;i<3;i++)box.append(el('div',undefined,'skeleton'))}
const titles={customer:'Mijozlar',sitter:'Enagalar',listings:'E’lonlar',bookings:'Buyurtmalar',support:'Support'};
// An unanswered request the server cancelled reads as such, not as a plain cancel.
const statusOf=b=>b.cancelledBy==='expired'?'Enaga javob bermadi':b.cancelledBy==='full'?'Enaga band bo‘ldi':statuses[b.status]||b.status;
const statuses={pending:'Kutilmoqda',accepted:'Qabul qilingan',active:'Parvarishda',completed:'Tugatilgan',cancelled:'Bekor qilingan'};
// The three order tabs: waiting for the sitter, in progress, and finished or cancelled.
const orderTabs={pending:['Kutilmoqda',['pending']],active:['Faol',['accepted','active']],history:['Tarix',['completed','cancelled']]};
const services={boarding:'Uyda boqish',homeVisit:'Uyga tashrif',personal:'Shaxsiy parvarish'};
function roles(u){return u.roles||[u.account.sitterProfile?'sitter':'customer']}
function records(){return state.section==='support'?[]:state.section==='bookings'?state.bookings:state.section==='listings'?state.listings:state.users.filter(u=>roles(u).includes(state.section))}
async function load(){skeleton();$('#refresh').disabled=true;try{const [data,ads,orders,help]=await Promise.all([api('users'),api('listings'),api('bookings'),api('support')]);state.support=help.telegram===undefined?state.support:help;state.users=data.users;state.listings=ads.listings;state.bookings=orders.bookings||[];state.sitters=data.sitters;if(!state.sitters[state.sitter])state.sitter=Object.keys(state.sitters)[0]||'';$('#app').hidden=false;$('#login').hidden=true;if(!records().some(x=>x.id===state.selected))state.selected=null;renderList();renderDetail()}catch(e){notice(e.message)}finally{$('#refresh').disabled=false}}
function listingName(x){return [x.profile.first,x.profile.last].filter(Boolean).join(' ')||'Enaga'}
function person(p){return [p?.first,p?.last].filter(Boolean).join(' ')||'Mijoz'}
function petNames(b){return b.pets.map(p=>p.name||p.type).join(', ')||'Hayvon'}
function careDays(b){return Math.round((Date.parse(b.to)-Date.parse(b.from))/864e5)+1}
function day(value){return new Date(value).toLocaleDateString('uz-UZ')}
function money(value){return (value||0).toLocaleString('uz-UZ')+' so‘m'}
// Orders are read-only here: the customer and the sitter change their status in the app.
function stamp(value){return value?new Date(value).toLocaleString('uz-UZ'):'—'}
function inTab(b,tab){return orderTabs[tab][1].includes(b.status)}
function renderBookings(){
  const q=$('#search').value.toLowerCase(), all=state.bookings;
  const count=tab=>all.filter(b=>inTab(b,tab)).length;
  // A search looks through every tab, so support finds an order by its ID at once.
  const rows=all.filter(b=>(q||inTab(b,state.orderTab))&&[b.id,person(b.customer),b.customer.phone,b.sitterName,b.sitterPhone,petNames(b)].join(' ').toLowerCase().includes(q));
  $('#total').textContent=count('pending');$('#activeCount').textContent=count('active');$('#blockedCount').textContent=count('history');
  $('#totalLabel').textContent='Kutilmoqda';$('#activeLabel').textContent='Faol';$('#blockedLabel').textContent='Tarix';
  $('#listTitle').textContent=titles.bookings;$('#count').textContent=rows.length;
  const list=$('#userList');list.replaceChildren();
  const tabs=el('div',undefined,'tabs orderTabs');
  for(const [key,[title]] of Object.entries(orderTabs)){
    const tab=el('button',title+' '+count(key),state.orderTab===key?'active':'');
    tab.onclick=()=>{state.orderTab=key;state.selected=null;state.order=null;renderList();renderDetail()};tabs.append(tab);
  }
  list.append(tabs);
  if(!rows.length)list.append(el('p',q?'Qidiruv bo‘yicha natija yo‘q.':'Bu bo‘limda buyurtma yo‘q.'));
  for(const b of rows){
    const row=el('button',undefined,'user'+(state.selected===b.id?' selected':''));
    const label=el('div');
    label.append(el('b',petNames(b)+' · '+statusOf(b)),el('small',person(b.customer)+' → '+(b.sitterName||'Enaga')),el('small',day(b.from)+' — '+day(b.to)));
    row.append(el('span','▦','avatar'),label);row.onclick=()=>select(b.id);list.append(row);
  }
}
// The list is light; the photos of both steps and the chat come with the single order.
async function loadOrder(id){
  if(state.order?.id===id)return;
  state.order=null;
  try{
    const data=await api('bookings/'+id);
    if(state.section!=='bookings'||state.selected!==id)return;
    state.order=data.booking;renderDetail();
  }catch(e){notice(e.message)}
}
function picture(photo,alt,cls){
  const img=el('img',undefined,cls);img.src=source(photo);img.alt=alt;img.loading='lazy';
  // A click enlarges the photo; another click puts it back.
  img.onclick=()=>img.classList.toggle('zoom');return img;
}
function gallery(box,title,step){
  box.append(el('h3',title));
  if(!step){box.append(el('p','Hali tasdiqlanmagan.','meta'));return}
  box.append(el('p',stamp(step.time),'meta'));
  const shots=el('div',undefined,'shots');
  for(const [i,photo] of (step.photos||[]).entries())shots.append(picture(photo,title+' — '+(i+1)+'-rasm'));
  box.append(shots);
}
function party(title,name,phone,photo,section,id){
  const card=el('div',undefined,'party');
  card.append(photo?picture(photo,name+' — profil rasmi','avatar'):el('span',(name||'?').slice(0,1),'avatar'));
  const text=el('div');text.append(el('small',title),el('b',name),el('small','+'+(phone||'—')));
  const open=el('button','Profilni ochish','secondary');open.onclick=()=>{nav(section);select(id)};
  card.append(text,open);return card;
}
// Once the sitter has the pet, only the operator can end an order, always with a note.
function closeForm(b){
  const form=el('form',undefined,'closeOrder');
  const note=el('textarea');note.rows=3;note.maxLength=1000;note.required=true;
  note.placeholder='Izoh (majburiy): nima uchun yakunlanyapti, kim murojaat qildi';
  const send=el('button',b.status==='active'?'Buyurtmani yakunlash':'Buyurtmani bekor qilish');
  form.append(el('h3',b.status==='active'?'Muddatidan oldin yakunlash':'Admin tomonidan bekor qilish'),
    el('p',b.status==='active'?'Hayvon enagada. Yakunlangach buyurtma “Tugatilgan” bo‘ladi, chat yopiladi va izoh ikkala tomonga ko‘rinadi.'
      :'Buyurtma “Bekor qilingan” bo‘ladi va izoh ikkala tomonga ko‘rinadi.','meta'),note,send);
  form.onsubmit=async event=>{
    event.preventDefault();
    const text=note.value.trim();
    if(!text){notice('Izoh yozing.');return}
    send.disabled=true;
    try{
      const data=await api('bookings/'+b.id+'/close','POST',{note:text});
      state.order=data.booking;
      state.bookings=(await api('bookings')).bookings||[];
      notice('Buyurtma yopildi');renderList();renderDetail();
    }catch(e){notice(e.message);send.disabled=false}
  };
  return form;
}
function renderSupport(){
  $('#total').textContent=state.support.telegram?'@'+state.support.telegram:'—';$('#activeCount').textContent=state.support.telegram?'Yoqilgan':'O‘chirilgan';$('#blockedCount').textContent='Telegram';
  $('#totalLabel').textContent='Support kontakti';$('#activeLabel').textContent='Ilovadagi tugma';$('#blockedLabel').textContent='Aloqa turi';
  $('#listTitle').textContent=titles.support;$('#count').textContent='';
  $('#userList').replaceChildren(el('p','Mijoz va enaga ilovadagi “Support bilan bog‘lanish” tugmasini bosganda shu Telegram hisobi ochiladi.'));
  const box=$('#detail');box.replaceChildren();
  const form=el('form');
  const label=el('label','Telegram username');const input=el('input');input.name='telegram';input.value=state.support.telegram?'@'+state.support.telegram:'';
  input.placeholder='@username';input.maxLength=64;label.append(input);
  const save=el('button','Saqlash');
  form.append(el('h2','Support kontakti'),el('p','Bu yerda saqlangan username ilovada ham darhol o‘zgaradi. Bo‘sh qoldirilsa, ilovada support tugmasi ko‘rinmaydi.','meta'),label,
    el('p',state.support.telegram?'Ilova ochadigan manzil: https://t.me/'+state.support.telegram:'Hozir support tugmasi o‘chirilgan.','meta'),save);
  form.onsubmit=async event=>{
    event.preventDefault();save.disabled=true;
    try{state.support=await api('support','PUT',{telegram:input.value});notice('Support kontakti saqlandi');renderSupport()}
    catch(e){notice(e.message);save.disabled=false}
  };
  box.append(form);
}
function renderBooking(){
  const box=$('#detail');box.replaceChildren();
  const b=state.bookings.find(x=>x.id===state.selected);
  if(!b){box.append(el('h2','Buyurtmani tanlang'),el('p','Tafsilotlarini ko‘rish uchun chapdagi ro‘yxatdan tanlang.'));return}
  const full=state.order?.id===b.id?state.order:null;
  if(!full)loadOrder(b.id);
  box.append(el('h2',petNames(b)),el('p',b.id+' · '+(services[b.service]||b.service),'meta'),el('span',statusOf(b),b.status==='cancelled'?'badge blocked':'badge'));
  const people=el('div',undefined,'parties');
  people.append(party('Mijoz',person(b.customer),b.customer.phone,full?.customer.photo,'customer',b.customerId),
                party('Enaga',b.sitterName||'Enaga',b.sitterPhone,full?.sitterPhoto,'sitter',b.sitterId));
  box.append(people);
  const fields=[['Hayvonlar',b.pets.map(p=>(p.name||'—')+' ('+p.type+')').join(', ')],['Sanalar',day(b.from)+' — '+day(b.to)+' · '+careDays(b)+' kun'],
    ['Narx',money(b.price)+' × '+b.pets.length+' hayvon / kun'],['Jami',money((b.price||0)*b.pets.length*careDays(b))],
    ['Manzil',b.address||'Ko‘rsatilmagan'],['So‘rov yuborilgan',stamp(b.created)],['Enaga so‘rovni qabul qilgan',stamp(b.accepted)],
    ['Enaga hayvonni qabul qilgan',stamp(b.received)],['Enaga hayvonni topshirgan',stamp(b.returned)]];
  if(b.status==='cancelled')fields.push(['Bekor qilish',({sitter:'Enaga',admin:'Admin',expired:'Avtomatik (enaga javob bermadi)',full:'Avtomatik (enaga band bo‘ldi)'}[b.cancelledBy]||'Mijoz')+': '+(b.cancelReason||'sabab ko‘rsatilmagan')]);
  if(b.adminClosed)fields.push(['Admin yakunlagan',stamp(b.adminClosed.time)+' · '+b.adminClosed.note]);
  if(b.review)fields.push(['Mijoz bahosi','★'.repeat(b.review.stars)+'☆'.repeat(5-b.review.stars)+(b.review.text?' · '+b.review.text:'')]);
  const dl=el('dl',undefined,'listingFacts');for(const [label,value] of fields)dl.append(el('dt',label),el('dd',value));box.append(dl);
  if(['pending','accepted','active'].includes(b.status))box.append(closeForm(b));
  if(!full){box.append(el('p','Rasmlar va yozishmalar yuklanmoqda…','meta'));return}
  box.append(el('h3','Hayvonlar'));
  const pets=el('div',undefined,'shots');
  for(const p of full.pets||[])if(p.photo)pets.append(picture(p.photo,(p.name||p.type)+' — hayvon rasmi'));
  box.append(pets);
  gallery(box,'Enaga hayvonni qabul qilgandagi rasmlar',full.received);
  gallery(box,'Enaga hayvonni topshirgandagi rasmlar',full.returned);
  box.append(el('h3','Mijoz va enaga yozishmasi'));
  const chat=el('div',undefined,'messages');
  if(!full.messages.length)chat.append(el('p',b.status==='pending'?'Chat enaga so‘rovni qabul qilgach ochiladi.':'Bu buyurtmada xabar yozilmagan.'));
  for(const m of full.messages){
    const bubble=el('div',undefined,m.fromCustomer?'bubble':'bubble reply');
    bubble.append(el('small',m.fromCustomer?'Mijoz':'Enaga'));
    if(m.image)bubble.append(picture(m.image,'Yuborilgan rasm'));
    bubble.append(el('div',m.deleted?'Xabar o‘chirilgan':m.text),el('small',stamp(m.time)));
    chat.append(bubble);
  }
  box.append(chat,el('p',(['accepted','active'].includes(b.status)?'Chat ochiq.':b.status==='pending'?'Chat hali ochilmagan.':'Chat yopilgan: buyurtma tugagan.')+' Yozishma faqat o‘qish uchun; holatni mijoz va enaga ilovada o‘zgartiradi.','meta'));
}
function renderList(){if(state.section==='support')return renderSupport();if(state.section==='bookings')return renderBookings();const q=$('#search').value.toLowerCase();const all=records();const ads=state.section==='listings';const rows=all.filter(x=>((ads?listingName(x)+' '+services[x.type]:name(x))+' '+x.phone).toLowerCase().includes(q));$('#total').textContent=all.length;$('#activeCount').textContent=all.filter(x=>!x.blocked&&(!ads||x.active)).length;$('#blockedCount').textContent=all.filter(x=>ads?(!x.active||x.blocked):x.blocked).length;$('#totalLabel').textContent='Jami '+titles[state.section].toLowerCase();$('#activeLabel').textContent=ads?'Faol e’lonlar':'Faol hisoblar';$('#blockedLabel').textContent=ads?'Nofaol / bloklangan':'Bloklangan';$('#listTitle').textContent=titles[state.section];$('#count').textContent=rows.length;const list=$('#userList');list.replaceChildren();if(!rows.length)list.append(el('p',q?'Qidiruv bo‘yicha natija yo‘q.':ads?'Hozircha serverda saqlangan e’lon yo‘q.':'Bu rolda hali foydalanuvchi yo‘q.'));for(const u of rows){const b=el('button',undefined,'user'+(state.selected===u.id?' selected':''));b.append(ads?el('span','♧','avatar'):avatar(u));const label=el('div');label.append(el('b',ads?services[u.type]:name(u)),el('small',ads?listingName(u)+' · '+u.price.toLocaleString('uz-UZ')+' so‘m':'+'+u.phone));if(!ads)label.append(el('small',roles(u).map(r=>r==='sitter'?'Enaga':'Mijoz').join(' · ')));b.append(label);b.onclick=()=>select(u.id);list.append(b)}}
function renderListing(){const box=$('#detail');box.replaceChildren();const x=state.listings.find(x=>x.id===state.selected);if(!x){box.append(el('h2','E’lonni tanlang'),el('p','Tafsilotlarini ko‘rish uchun chapdagi ro‘yxatdan tanlang.'));return;}box.append(el('h2',services[x.type]),el('p',listingName(x)+' · +'+x.phone,'meta'),el('span',x.blocked?'Egasi bloklangan':x.active?'Faol':'Nofaol',x.active&&!x.blocked?'badge':'badge blocked'));const fields=[['Narx',x.price.toLocaleString('uz-UZ')+' so‘m / kun'],['Hayvon turi',x.pets.map(p=>p==='dog'?'It':'Mushuk').join(', ')],['Uy turi',x.housing==='house'?'Hovli':'Kvartira'],['Sig‘im',x.capacity==null?'—':x.capacity+' ta'],['Manzil',x.location?.address||'Ko‘rsatilmagan'],['Yangilangan',new Date(x.updated).toLocaleString('uz-UZ')]];const dl=el('dl',undefined,'listingFacts');for(const [label,value] of fields){dl.append(el('dt',label),el('dd',value))}box.append(dl);const owner=el('button','Enaga profilini ochish','secondary');owner.onclick=()=>{nav('sitter');select(x.userId)};box.append(owner)}
function select(id){state.selected=id;renderList();renderDetail()}
async function saveProfileFields(user, first, last, photo) {
  const before = {}, after = {};
  for (const [key, value] of Object.entries({first, last, photo})) {
    const previous = user.account.profile[key] ?? (key === 'photo' ? null : '');
    if (value !== previous) {
      before[key] = previous;
      after[key] = value;
    }
  }
  if (!Object.keys(after).length) return false;
  const result = await api('users/' + user.id + '/profile', 'PUT', {before, after});
  if (result.ok !== true) throw Error('Profil saqlangani tasdiqlanmadi.');
  return true;
}
function renderDetail(){if(state.section==='support')return renderSupport();if(state.section==='bookings')return renderBooking();if(state.section==='listings')return renderListing();const u=state.users.find(x=>x.id===state.selected);if(!u){$('#detail').replaceChildren(el('h2','Foydalanuvchini tanlang'),el('p','Profilni ko‘rish uchun chapdagi ro‘yxatdan tanlang.'));return;}const box=$('#detail');box.replaceChildren();const head=el('div',undefined,'profileHead');head.append(avatar(u));const info=el('div');info.append(el('h2',name(u)),el('p','+'+u.phone),el('span',u.blocked?'Bloklangan':'Faol',u.blocked?'badge blocked':'badge'));info.append(el('p',roles(u).map(r=>r==='sitter'?'Enaga':'Mijoz').join(' · ')));head.append(info);box.append(head);if(u.account.sitterProfile){const p=u.account.sitterProfile;box.append(el('p','Tajriba: '+(p.years??'—')+' yil · '+(p.housing==='house'?'Hovli':'Kvartira'),'meta'));if(p.about)box.append(el('p',p.about,'meta'));}const tabs=el('div',undefined,'tabs');for(const [key,label]of [['profile','Profil'],['chat','Suhbat']]){const b=el('button',label,state.tab===key?'active':'');b.onclick=()=>{state.tab=key;renderDetail()};tabs.append(b)}box.append(tabs);if(state.tab==='chat')return renderChat(box,u);const form=el('form');const fields=el('div',undefined,'fields');for(const [key,label]of [['first','Ism'],['last','Familiya']]){const l=el('label',label);const input=el('input');input.name=key;input.value=u.account.profile[key];input.required=true;input.maxLength=100;l.append(input);fields.append(l)}form.append(fields);const upload=el('label','Profil rasmi (PNG/JPEG/WebP, 3 MB gacha)');const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';upload.append(file);form.append(upload);let newPhoto=u.account.profile.photo, photoSelection=0;
file.onchange=async()=>{
  const selection=++photoSelection;
  if(!file.files[0]){save.disabled=false;return}
  save.disabled=true;
  try{
    const photo=await readImage(file.files[0]);
    if(selection===photoSelection){newPhoto=photo;notice('Rasm tanlandi. Saqlashni bosing.')}
  }catch(e){if(selection===photoSelection)notice(e.message)}
  finally{if(selection===photoSelection)save.disabled=false}
};
const actions=el('div',undefined,'actions');const save=el('button','Saqlash');const block=el('button',u.blocked?'Blokdan chiqarish':'Hisobni bloklash','danger');block.type='button';block.onclick=async()=>{if(!confirm(u.blocked?'Hisobni faollashtirasizmi?':'Foydalanuvchi hisobini bloklaysizmi?'))return;block.disabled=true;try{await api('users/'+u.id,'PUT',{blocked:!u.blocked});await load();notice('Holat yangilandi')}catch(e){notice(e.message)}finally{block.disabled=false}};const remove=el('button','Rasmni olib tashlash','secondary');remove.type='button';remove.onclick=()=>{photoSelection++;save.disabled=false;newPhoto=null;file.value='';notice('Rasmni olib tashlash uchun Saqlashni bosing.')};actions.append(save,remove,block);form.append(actions);form.onsubmit=async e=>{
  e.preventDefault();
  if(save.disabled)return;
  save.disabled=file.disabled=remove.disabled=true;
  try {
    const changed=await saveProfileFields(u,form.elements.first.value.trim(),form.elements.last.value.trim(),newPhoto ?? null);
    if(changed){await load();notice('Profil saqlandi')}
    else notice('Profil o‘zgarmagan.');
  } catch(e){notice(e.message)} finally{save.disabled=file.disabled=remove.disabled=false}
};box.append(form);box.append(el('p','Ro‘yxatdan o‘tgan: '+new Date(u.created).toLocaleString('uz-UZ'), 'meta'));box.append(el('p','Saqlangan enagalar: '+u.account.favorites.length+' · Manzillar: '+u.account.addresses.length,'meta'));for(const a of u.account.addresses)box.append(el('p',(a.label||'Manzil')+': '+a.address,'meta'));for(const p of (u.account.pets||[]))box.append(el('p','Hayvon: '+(p.name||p.type)+' · '+p.type,'meta'));if((u.account.support||[]).length)box.append(el('h2','Murojaatlar'));for(const m of (u.account.support||[]))box.append(el('p',m.text,'meta'))}
async function readImage(file){if(!file)return null;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>3*1024*1024)throw Error('PNG/JPEG/WebP, 3 MB gacha rasm tanlang');return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('Rasm o‘qilmadi'));r.readAsDataURL(file)})}
function renderChat(box,u){if(!Object.keys(state.sitters).length){box.append(el('p','Hozircha enagalar bilan suhbat yo‘q.'));return;}const top=el('div',undefined,'chatTop');const label=el('label','Enaga nomidan javob');const select=el('select');for(const [id,n]of Object.entries(state.sitters)){const option=el('option',n);option.value=id;select.append(option)}select.value=state.sitter;select.onchange=()=>{state.sitter=select.value;drawMessages()};label.append(select);top.append(label);box.append(top);const messages=el('div',undefined,'messages');messages.id='messages';box.append(messages);const form=el('form',undefined,'composer');const input=el('textarea');input.placeholder='Mijozga javob yozing…';input.rows=2;input.maxLength=4000;input.name='text';const attachment=el('input');attachment.type='file';attachment.accept='image/png,image/jpeg,image/webp';attachment.setAttribute('aria-label','Rasm biriktirish');const send=el('button','Javob yuborish →');
let image=null, previous=null, sending=false, reading=false, selection=0;
function updateControls(){
  send.disabled=u.blocked||sending||reading;
  input.disabled=attachment.disabled=select.disabled=sending;
}
attachment.onchange=async()=>{
  const version=++selection;
  image=null;
  reading=Boolean(attachment.files[0]);
  updateControls();
  if(!reading)return;
  try{
    const bytes=await readImage(attachment.files[0]);
    if(version===selection)image=bytes;
  }catch(e){
    if(version===selection&&form.isConnected){attachment.value='';notice(e.message)}
  }finally{
    if(version===selection){reading=false;updateControls()}
  }
};
updateControls();
form.append(input,attachment,send);
form.onsubmit=async e=>{
  e.preventDefault();
  const text=input.value.trim(), sitter=state.sitter;
  if(!form.isConnected||sending||reading||u.blocked||(!text&&!image))return;
  if(!previous||previous.sitter!==sitter||previous.text!==text||previous.image!==image){
    previous={sitter,text,image,requestId:crypto.randomUUID()};
  }
  sending=true;updateControls();
  try{
    const data=await api('users/'+u.id+'/messages','POST',previous);
    if(!Array.isArray(data.messages))throw Error('Server javobini tekshirib bo‘lmadi');
    if(!form.isConnected||$('#app').hidden)return;
    previous=null;image=null;input.value='';attachment.value='';
    state.messages=data.messages;
    drawMessages(true);
  }catch(e){if(form.isConnected&&!$('#app').hidden)notice(e.message)}
  finally{sending=false;updateControls()}
};box.append(form);box.append(el('p','Javob enaga nomidan yuboriladi. Admin amallari audit jurnalida saqlanadi.','meta'));refreshChat(true)}
async function refreshChat(scroll=false){if(state.section==='listings'||state.section==='bookings'||!state.selected||state.tab!=='chat'||state.polling||$('#app').hidden)return;state.polling=true;const uid=state.selected;try{const data=await api('users/'+uid+'/messages');if(uid===state.selected){state.messages=data.messages;drawMessages(scroll)}}catch(e){notice(e.message)}finally{state.polling=false}}
function drawMessages(scroll=false){const box=$('#messages');if(!box)return;const wasBottom=box.scrollHeight-box.scrollTop-box.clientHeight<50;const previous=box.scrollTop;box.replaceChildren();const messages=state.messages.filter(x=>x.sitter===state.sitter);if(!messages.length)box.append(el('p','Hali xabar yo‘q. Suhbatni boshlang.'));for(const m of messages){const bubble=el('div',undefined,m.mine?'bubble':'bubble reply');if(m.image){const img=el('img');img.src=source(m.image);img.alt='Yuborilgan rasm';bubble.append(img)}if(m.text)bubble.append(el('div',m.text));bubble.append(el('small',(m.mine?'Mijoz':'Enaga')+' · '+new Date(m.time).toLocaleString('uz-UZ')));const del=el('button','O‘chirish');del.onclick=async()=>{if(!confirm('Xabarni o‘chirasizmi?'))return;try{await api('messages/'+m.id,'DELETE');await refreshChat()}catch(e){notice(e.message)}};bubble.append(del);box.append(bubble)}box.scrollTop=scroll||wasBottom?box.scrollHeight:previous}
$('#loginForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await api('login','POST',{username:e.target.username.value,password:e.target.password.value});e.target.password.value='';await load()}catch(e){notice(e.message)}finally{b.disabled=false}};
$('#logout').onclick=async()=>{try{await api('logout','POST',{});state.selected=null;$('#app').hidden=true;$('#login').hidden=false}catch(e){notice(e.message)}};
$('#refresh').onclick=()=>load();$('#search').oninput=renderList;
function nav(section){state.section=section;state.tab='profile';state.selected=null;state.messages=[];$('#search').value='';$('#heading').textContent=titles[section];for(const [id,key]of [['usersNav','customer'],['sittersNav','sitter'],['listingsNav','listings'],['bookingsNav','bookings'],['supportNav','support']])$('#'+id).classList.toggle('active',section===key);renderList();renderDetail()}
$('#usersNav').onclick=()=>nav('customer');$('#sittersNav').onclick=()=>nav('sitter');$('#listingsNav').onclick=()=>nav('listings');$('#bookingsNav').onclick=()=>nav('bookings');$('#supportNav').onclick=()=>nav('support');
setInterval(()=>{if(!document.hidden)refreshChat()},3000);load();
