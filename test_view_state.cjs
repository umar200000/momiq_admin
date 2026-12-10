const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Tashkent display crosses date boundary and handles invalid time',()=>{
  const c=vm.createContext({});vm.runInContext(fs.readFileSync('view_state.js','utf8'),c);
  assert.equal(vm.runInContext("adminTime('2026-11-18T22:30:00Z')",c),'19/11/2026, 03:30 (Toshkent)');
  assert.equal(vm.runInContext("adminTime('bad')",c),'—');
  assert.equal(vm.runInContext("adminState('pending')",c),'Javob kutilmoqda');
});
test('update notice leaves existing draft untouched and ignores departed views',async()=>{
  class E{constructor(tag,text){this.tag=tag;this.textContent=text;this.children=[];}append(...items){this.children.push(...items);}}
  const tasks=[],panel=new E('div'),draft=new E('textarea');draft.value='unsent';panel.append(draft);
  let live=true,reads=0;
  const c=vm.createContext({document:{hidden:false},el:(tag,text)=>new E(tag,text),setTimeout:f=>tasks.push(f),panel,current:()=>live,read:async()=>{reads++;return {revision:2}},reload(){}});
  vm.runInContext(fs.readFileSync('view_state.js','utf8'),c);
  vm.runInContext('watchAdminChanges(panel,current,read,{revision:1},reload)',c);
  await tasks.shift()();assert.equal(draft.value,'unsent');assert.equal(panel.children[1].children[1].hidden,false);
  vm.runInContext('watchAdminChanges(panel,current,read,{revision:2},reload)',c);
  live=false;await tasks.shift()();assert.equal(reads,1);
});
