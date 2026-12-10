/* Shared operator presentation; never alters a draft or applies a decision. */
function adminTime(value){
  if(!value)return '—';
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '—';
  return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)+' (Toshkent)';
}
function adminState(value){return ({pending:'Javob kutilmoqda',accepted:'Qabul qilingan',active:'Parvarishda',disputed:'Nizo ko‘rilmoqda',completed:'Yakunlangan',cancelled:'Bekor qilingan',rejected:'Rad etilgan',expired:'Muddati tugagan',open:'Ko‘rib chiqilmoqda',waiting_user:'Javob kutilmoqda',resolved:'Yopilgan'})[value]||value;}
function watchAdminChanges(panel,current,read,initial,reload){
  const row=el('p',undefined,'meta'),label=el('span','Yangilangan: '+adminTime(new Date().toISOString())),button=el('button','Yangi ma’lumot bor — ko‘rish','secondary');
  button.hidden=true;button.onclick=reload;row.append(label,button);panel.append(row);
  const fingerprint=JSON.stringify(initial);
  const poll=async()=>{
    if(!current())return;
    try{
      if(!document.hidden){
        const next=await read();if(!current())return;
        if(JSON.stringify(next)!==fingerprint){label.textContent='Yangi ma’lumot bor. Yozayotgan matningiz saqlanib turibdi.';button.hidden=false;return;}
        label.textContent='Tekshirilgan: '+adminTime(new Date().toISOString());
      }
    }catch(_){if(current())label.textContent='Yangilanishni tekshirib bo‘lmadi. Yangilash tugmasidan qayta urinishingiz mumkin.';}
    if(current())setTimeout(poll,15000);
  };
  if(typeof setTimeout==='function')setTimeout(poll,15000);
}

if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('DOMContentLoaded',()=>{
  const output=document.querySelector('#connectionStatus'),check=document.querySelector('#checkConnection');
  const loaded=document.querySelector('meta[name="momiq-admin-build"]')?.content;
  if(!output||!check||!loaded)return;
  const inspect=async()=>{
    check.disabled=true;
    try{
      const response=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('health');const health=await response.json();
      output.textContent='API: '+location.origin+'/api · '+health.mode+' · instance '+health.instanceId+' · admin '+loaded;
      if(health.adminAssetVersion!==loaded)output.textContent+=' · Yangi admin versiyasi bor. Matningizni saqlab, sahifani qayta oching.';
    }catch(_){output.textContent='Backendga ulanib bo‘lmadi. Server ishga tushganini tekshiring. Admin: '+loaded;}
    finally{check.disabled=false;}
  };
  check.onclick=inspect;inspect();
  setInterval(()=>{if(!document.hidden)inspect();},60000);
},{once:true});
