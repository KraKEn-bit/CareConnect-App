(async()=>{
 const b=document.getElementById('roomPush'),note=document.getElementById('pushNote');
 b.disabled=true;
 try{
  const cfg=await CC.api('GET','/push');
  if(!cfg.key||!navigator.serviceWorker||!window.PushManager)throw Error('Background alerts unavailable here.');
  await navigator.serviceWorker.register('/patient/push-worker.js');
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  const post=action=>CC.api('POST','/push/'+action,sub.toJSON());
  let on=sub&&(await post('status')).on;
  const paint=()=>{b.textContent=on?'Disable message alerts':'Enable message alerts';b.disabled=false;};
  paint();
  b.onclick=async()=>{
   b.disabled=true;
   try{
    if(on){await post('disable');await sub.unsubscribe();sub=null;on=false;}
    else{
     if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications in browser settings.');
     if(sub)await sub.unsubscribe();
     sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:cfg.key});
     await post('enable');on=true;
    }
    note.textContent='';
   }catch(e){note.textContent=e.message;}
   paint();
  };
 }catch(e){note.textContent=e.message;}
})();
