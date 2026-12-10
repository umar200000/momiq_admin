const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(respond){
  class E{constructor(tag,text){this.tag=tag;this.textContent=text||'';this.children=[];this.value='';this.hidden=false;this.disabled=false;this.classList={toggle(){}};}append(...v){this.children.push(...v);}replaceChildren(...v){this.children=v;}setAttribute(){}}
  const nodes=new Map(),calls=[];const get=id=>{if(!nodes.has(id))nodes.set(id,new E('div'));return nodes.get(id);};
  const context=vm.createContext({AbortController,document:{addEventListener:(_,callback)=>queueMicrotask(callback),querySelector:get,createElement:tag=>new E(tag)},URLSearchParams,structuredClone,console,setInterval(){},setTimeout(){},clearTimeout(){},fetch:async(path,options)=>{
    calls.push({path,method:options.method});return {ok:true,json:()=>path.endsWith('/me')?{username:'TEST operator',role:'administrator',panels:['users','sitters','listings']}:respond(path)};
  }});
  vm.runInContext(fs.readFileSync('app.js','utf8'),context);
  return {context,get,calls};
}
const summary=id=>({id,roles:['customer'],phone:'998000000001',blocked:false,created:'2026-01-01',_summary:true,account:{profile:{first:'TEST '+id,last:'User',photo:null}}});
const full=id=>({...summary(id),_summary:false,account:{_revision:4,profile:{first:'TEST '+id,last:'User',photo:null},favorites:[],addresses:[],pets:[]}});
const text=n=>[n.textContent,...n.children.map(text)].join(' ');

function profileForm(s){
  s.context.u=full('aaa');
  vm.runInContext("state.selected='aaa';state.detailRecord=u;state.tab='profile';renderDetail()",s.context);
  const form=s.get('#detail').children.find(n=>n.tag==='form');
  form.elements=Object.fromEntries(form.children[0].children.map(label=>[label.children[0].name,label.children[0]]));
  form.children[2].children[0].value='TEST reason';
  return form;
}

test('profile upload prevents early save and removing it cancels the pending image',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const form=profileForm(s),file=form.children[1].children[0];
  form.elements.first.value='TEST changed';
  let finish;s.context.readImage=()=>new Promise(resolve=>finish=resolve);
  const writes=[];s.context.fetch=async(path,options)=>{if(options.method==='PUT')writes.push(JSON.parse(options.body));return {ok:false,status:409,json:async()=>({error:'TEST revision changed'})};};
  file.files=['TEST image'];const selecting=file.onchange();
  await form.onsubmit({preventDefault(){}});assert.equal(writes.length,0);
  const remove=form.children[3].children.find(n=>n.textContent==='Rasmni olib tashlash');remove.onclick();
  finish('CANCELLED PRIVATE PHOTO');await selecting;
  await form.onsubmit({preventDefault(){}});
  assert.equal(writes.length,1);assert.equal(writes[0].account.profile.photo,null);
});

test('profile save from previous selection cannot reload or notify another panel',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const form=profileForm(s);let finish;const requests=[];
  form.elements.first.value='TEST changed';
  s.context.fetch=async(path,options)=>{requests.push(path);return {ok:true,json:()=>new Promise(resolve=>finish=resolve)};};
  const saving=form.onsubmit({preventDefault(){}});await tick();
  vm.runInContext("state.panel='support';state.selected='bbb'",s.context);s.get('#notice').textContent='NEW VIEW';
  finish({ok:true});await saving;
  assert.deepEqual(requests,['/api/admin/users/aaa']);assert.equal(s.get('#notice').textContent,'NEW VIEW');
  await form.onsubmit({preventDefault(){}});assert.equal(requests.length,1);
});

test('profile no-op sends nothing and a missing save acknowledgement keeps the edited form',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const form=profileForm(s),writes=[];
  let response={};
  s.context.fetch=async(path,options)=>{
    if(options.method==='PUT')writes.push({path,body:JSON.parse(options.body)});
    return {ok:true,json:async()=>options.method==='PUT'?response:{users:[],sitters:{}}};
  };
  await form.onsubmit({preventDefault(){}});assert.equal(writes.length,0);
  assert.equal(s.get('#notice').textContent,'O‘zgarish yo‘q.');
  form.elements.first.value=' TEST corrected ';
  await form.onsubmit({preventDefault(){}});
  assert.equal(writes.length,1);assert.match(s.get('#notice').textContent,/tasdiqlanmadi/);
  assert.equal(form.elements.first.value,' TEST corrected ');
  assert.equal(writes[0].body.account.profile.first,'TEST corrected');
  assert.equal(writes[0].body._revision,4);assert.equal(writes[0].body.reason,'TEST reason');
  assert.equal('blocked' in writes[0].body,false);
  assert.equal(vm.runInContext('u.account.profile.first',s.context),'TEST aaa');
  response={ok:true};await form.onsubmit({preventDefault(){}});
  assert.deepEqual(writes[1],writes[0]);assert.equal(s.get('#notice').textContent,'Profil saqlandi');
});

test('latest legacy attachment wins while older picker failure remains silent',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();s.context.crypto=require('node:crypto').webcrypto;s.context.u=full('aaa');
  const picks=[],posts=[];s.context.readImage=()=>new Promise((resolve,reject)=>picks.push({resolve,reject}));
  s.context.fetch=async(path,options)=>{if(options.method==='POST')posts.push(JSON.parse(options.body));return {ok:true,json:async()=>({messages:[]})};};
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='TEST';state.sitters={TEST:'TEST'};renderChat($('#detail'),u)",s.context);await tick();
  const form=s.get('#detail').children.find(n=>n.tag==='form'),file=form.children[1];
  file.files=['old'];const old=file.onchange();file.files=['new'];const latest=file.onchange();
  picks[0].reject(Error('STALE'));await old;assert.equal(form.children[2].disabled,true);
  picks[1].resolve('LATEST');await latest;form.children[0].value='TEST reply';
  await form.onsubmit({preventDefault(){}});assert.equal(posts[0].image,'LATEST');
  assert.notEqual(s.get('#notice').textContent,'STALE');
});

test('legacy removal requires an explicit reason and sends only that reason',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const writes=[];
  s.context.fetch=async(path,options)=>{writes.push({path,body:JSON.parse(options.body)});return {ok:true,json:async()=>({ok:true})};};
  vm.runInContext("state.sitter='TEST sitter';state.messages=[{id:'abc',sitter:'TEST sitter',mine:false,text:'TEST message',time:'2026-10-29'}];drawMessages()",s.context);
  const button=s.get('#messages').children[0].children.find(n=>n.tag==='button');
  s.context.prompt=()=>null;await button.onclick();s.context.prompt=()=> '  ';await button.onclick();assert.equal(writes.length,0);
  s.context.prompt=()=> ' TEST reason ';await button.onclick();assert.deepEqual(writes,[{path:'/api/admin/messages/abc',body:{reason:'TEST reason'}}]);assert.equal(button.disabled,false);
});

test('delayed legacy reply and image selection stay with the originating customer view',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();s.context.crypto=require('node:crypto').webcrypto;s.context.u=full('aaa');
  let reply,image;
  s.context.fetch=async(path,options)=>({ok:true,json:()=>options.method==='POST'?new Promise(resolve=>reply=resolve):{messages:[]}});
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='TEST sitter';state.sitters={'TEST sitter':'TEST'};renderChat($('#detail'),u)",s.context);await tick();
  let form=s.get('#detail').children.find(n=>n.tag==='form');form.children[0].value='TEST private reply';const sending=form.onsubmit({preventDefault(){}});await tick();
  vm.runInContext("state.selected='bbb';state.messages=[{text:'NEW customer'}]",s.context);reply({messages:[{text:'OLD private reply'}]});await sending;
  assert.equal(vm.runInContext('state.messages[0].text',s.context),'NEW customer');
  s.get('#detail').replaceChildren();vm.runInContext("state.selected='aaa';renderChat($('#detail'),u)",s.context);await tick();
  s.context.readImage=()=>new Promise(resolve=>image=resolve);form=s.get('#detail').children.find(n=>n.tag==='form');form.children[1].files=[{name:'TEST'}];const picking=form.children[1].onchange();
  assert.equal(form.children[2].disabled,true);vm.runInContext("state.selected='bbb';state.image='NEW attachment'",s.context);image('OLD private attachment');await picking;
  assert.equal(vm.runInContext('state.image',s.context),'NEW attachment');
});

test('legacy reply uncertainty freezes content and request ID; stale polling cannot restore an old transcript',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();s.context.crypto=require('node:crypto').webcrypto;s.context.u=full('aaa');const posts=[];
  s.context.fetch=async(path,options)=>{if(options.method==='POST'){posts.push(JSON.parse(options.body));throw Error('TEST response lost');}return {ok:true,json:async()=>({messages:[]})};};
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='TEST sitter';state.sitters={'TEST sitter':'TEST'};renderChat($('#detail'),u)",s.context);await tick();
  const form=s.get('#detail').children.find(n=>n.tag==='form');form.children[0].value='TEST original';await form.onsubmit({preventDefault(){}});form.children[0].value='TEST altered';await form.onsubmit({preventDefault(){}});
  assert.equal(posts.length,2);assert.deepEqual(posts[0],posts[1]);assert.equal(posts[0].text,'TEST original');assert.equal(form.children[0].disabled,true);
  let finish;s.context.fetch=async()=>({ok:true,json:()=>new Promise(resolve=>finish=resolve)});const poll=vm.runInContext('refreshChat()',s.context);await tick();vm.runInContext("state.panel='workQueue';state.messages=[]",s.context);finish({messages:[{text:'PRIVATE old transcript'}]});await poll;assert.equal(vm.runInContext('state.messages.length',s.context),0);
});

test('summary is not editable until private detail loads and late detail cannot replace selected user',async()=>{
  let resolveFirst;
  const s=setup(path=>path.includes('/users?')?{users:[summary('aaa'),summary('bbb')],nextCursor:null,sitters:{}}:path.endsWith('/aaa')?new Promise(resolve=>resolveFirst=resolve):{user:full('bbb'),sitters:{}});
  await tick();
  assert.equal(s.get('#userList').children.length,2);
  const first=vm.runInContext("select('aaa')",s.context);await tick();
  assert.equal(s.get('#detail').children.some(n=>n.tag==='form'),false);
  await vm.runInContext("select('bbb')",s.context);
  resolveFirst({user:full('aaa'),sitters:{}});await first;
  assert.match(text(s.get('#detail')),/TEST bbb/);assert.doesNotMatch(text(s.get('#detail')),/TEST aaa/);
  assert.equal(s.get('#detail').children.some(n=>n.tag==='form'),true);
  assert.equal(s.calls.filter(c=>c.method!=='GET').length,0);
});

test('page failure retains rows and retry uses same cursor with deduplication',async()=>{
  let failed=true;
  const s=setup(path=>{
    if(!path.includes('after='))return {users:[summary('aaa')],nextCursor:'cursor',sitters:{}};
    if(failed)throw Error('TEST page unavailable');
    return {users:[summary('aaa'),summary('bbb')],nextCursor:null,sitters:{}};
  });
  await tick();await vm.runInContext('load(true)',s.context);
  assert.match(text(s.get('#userList')),/TEST aaa/);assert.match(text(s.get('#userList')),/Server javobini o‘qib bo‘lmadi/);
  assert.doesNotMatch(text(s.get('#userList')),/TEST page unavailable/);
  failed=false;await vm.runInContext('load(true)',s.context);
  assert.equal(vm.runInContext('state.users.length',s.context),2);
  const pages=s.calls.filter(c=>c.path.includes('after='));assert.equal(pages.length,2);assert.equal(pages[0].path,pages[1].path);
  assert.equal(vm.runInContext('state.indexNext',s.context),null);
});

test('late old index cannot replace a new role filter and detail errors can retry',async()=>{
  let finishOld,failDetail=true;
  const s=setup(path=>{
    if(path.includes('role=customer'))return new Promise(resolve=>finishOld=resolve);
    if(path.includes('role=sitter'))return {users:[{...summary('bbb'),roles:['sitter']}],nextCursor:null,sitters:{}};
    if(failDetail)throw Error('TEST detail unavailable');
    return {user:full('bbb'),sitters:{}};
  });
  await tick();await vm.runInContext("nav('sitter')",s.context);
  finishOld({users:[summary('aaa')],nextCursor:'old',sitters:{}});await tick();
  assert.equal(vm.runInContext('state.users[0].id',s.context),'bbb');
  await vm.runInContext("select('bbb')",s.context);
  assert.match(text(s.get('#detail')),/Tafsilotni qayta yuklash/);
  failDetail=false;await s.get('#detail').children[1].onclick();
  assert.match(text(s.get('#detail')),/TEST bbb/);
});

test('new legacy chat polls immediately and stale finalizer cannot unlock its poll',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const pending=[];
  s.context.fetch=async(path)=>({ok:true,json:()=>new Promise((resolve,reject)=>pending.push({path,resolve,reject}))});
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='TEST'",s.context);
  const old=vm.runInContext('refreshChat()',s.context);await tick();
  vm.runInContext("state.selected='bbb';++state.chatVersion",s.context);
  const latest=vm.runInContext('refreshChat()',s.context);await tick();
  assert.deepEqual(pending.map(x=>x.path),['/api/admin/users/aaa/messages','/api/admin/users/bbb/messages']);
  s.get('#notice').textContent='NEW VIEW';pending[0].reject(Error('OLD ERROR'));await old;
  await vm.runInContext('refreshChat()',s.context);assert.equal(pending.length,2);
  assert.equal(s.get('#notice').textContent,'NEW VIEW');
  pending[1].resolve({messages:[{text:'NEW DATA',sitter:'OTHER'}]});await latest;
  assert.equal(vm.runInContext('state.messages[0].text',s.context),'NEW DATA');
  assert.equal(vm.runInContext('state.polling',s.context),false);
});

test('superseded legacy poll cannot become current again after switching back',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();const pending=[];
  s.context.fetch=async()=>({ok:true,json:()=>new Promise(resolve=>pending.push(resolve))});
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='A'",s.context);
  const first=vm.runInContext('refreshChat()',s.context);await tick();
  vm.runInContext("state.sitter='B'",s.context);const second=vm.runInContext('refreshChat()',s.context);await tick();
  vm.runInContext("state.sitter='A'",s.context);const third=vm.runInContext('refreshChat()',s.context);await tick();
  pending[2]({messages:[{text:'LATEST',sitter:'OTHER'}]});await third;
  pending[0]({messages:[{text:'STALE A',sitter:'OTHER'}]});await first;
  pending[1]({messages:[{text:'STALE B',sitter:'OTHER'}]});await second;
  assert.equal(vm.runInContext('state.messages[0].text',s.context),'LATEST');
});

test('obsolete legacy remove button and delayed failure cannot affect a new view',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();let fail;const calls=[];
  s.context.fetch=async(path)=>{calls.push(path);return {ok:true,json:()=>new Promise((_,reject)=>fail=reject)};};
  s.context.prompt=()=> 'TEST reason';
  vm.runInContext("state.selected='aaa';state.tab='chat';state.sitter='TEST';state.messages=[{id:'abc',sitter:'TEST',mine:false,text:'TEST',time:'2026-10-29'}];drawMessages()",s.context);
  const button=s.get('#messages').children[0].children.find(n=>n.tag==='button');
  const removing=button.onclick();await tick();vm.runInContext("state.sitter='OTHER';drawMessages();state.sitter='TEST';drawMessages()",s.context);
  s.get('#notice').textContent='NEW VIEW';fail(Error('OLD REMOVE ERROR'));await removing;
  assert.equal(s.get('#notice').textContent,'NEW VIEW');
  await button.onclick();assert.deepEqual(calls,['/api/admin/messages/abc']);
});


function applicationForm(s,status='pending'){
  const u=full('abc');u.roles=['sitter'];u.account.sitterProfile={years:3,about:'TEST full description',housing:'house',homePhotos:['HOME ONE','HOME TWO','HOME THREE']};
  u.account.profile.photo='PROFILE';u.account.sitterApplication={status,reason:status==='rejected'?'TEST rejection':'',revision:2,profileHash:'TEST profile hash'};
  s.context.u=u;
  vm.runInContext("state.panel='accounts';state.section='sitter';state.selected='abc';state.detailRecord=u;state.tab='profile';$('#app').hidden=false;renderDetail()",s.context);
  const section=s.get('#detail').children.find(n=>n.className==='sitterApplication');
  return {section,form:section.children.find(n=>n.tag==='form')};
}

test('sitter application renders profile and all home photos with separate decision controls',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();
  const {section,form}=applicationForm(s);
  assert.match(text(section),/TEST full description/);
  assert.match(text(section),/Admin tasdig‘i kutilmoqda/);
  const photos=section.children.find(n=>n.className==='applicationPhotos');
  assert.equal(photos.children.length,4);
  assert.deepEqual(photos.children.map(n=>n.children[0].src),['PROFILE','HOME ONE','HOME TWO','HOME THREE'].map(v=>'data:image/jpeg;base64,'+v));
  assert.equal(form.children.filter(n=>n.tag==='button').length,2);
});

test('sitter decision requires reason and review acknowledgement, keeps form on stale response',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();
  const {form}=applicationForm(s);const buttons=form.children.filter(n=>n.tag==='button');
  const event={preventDefault(){},submitter:buttons[0]};const writes=[];
  s.context.fetch=async(path,options)=>{writes.push({path,body:JSON.parse(options.body)});return {ok:false,status:409,json:async()=>({error:'TEST stale application'})};};
  await form.onsubmit(event);assert.equal(writes.length,0);
  form.children[0].children[0].value='TEST reviewed all photos';
  await form.onsubmit(event);assert.equal(writes.length,0);
  form.children[1].children[0].checked=true;
  await form.onsubmit(event);
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0],{path:'/api/admin/users/abc/sitter-review',body:{decision:'approve',reason:'TEST reviewed all photos',revision:2,profileHash:'TEST profile hash'}});
  assert.match(text(s.get('#notice')),/TEST stale application/);
  assert.ok(buttons.every(b=>!b.disabled));
});

test('sitter decision rejects a success without matching profile, status and revision receipt',async()=>{
  const s=setup(()=>({users:[],sitters:{}}));await tick();
  s.context.fetch=async()=>({ok:true,json:async()=>({status:'approved',revision:3,profileHash:'OTHER',reason:'TEST'})});
  await assert.rejects(vm.runInContext("api('users/abc/sitter-review','POST',{decision:'approve',reason:'TEST',revision:2,profileHash:'TEST hash'})",s.context),/tasdiqlanmadi/);
});
