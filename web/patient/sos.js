(() => {
  if (CC.MOCK || CC.getLogin()?.user?.role !== 'patient') return;
  const $ = (id) => document.getElementById(id);
  $('support').hidden = $('emergency').hidden = false;
  const storage = 'pendingSOS.' + CC.getLogin().user.id;
  let seq = 0,
    displayed = 0;
  const trackingKey=storage+'.locationCase';
  const patient=String(CC.getLogin().user.id);
  const note=document.createElement('small');
  note.setAttribute('role','status');
  $('sosFeedback').after(note);
  let active=null, epoch=0, nextFix=0, busy=false;
  function stop(){
    epoch++;
    active=null;
    busy=false;
    nextFix=0;
    note.textContent='';
    sessionStorage.removeItem(trackingKey);
  }
  function showLocation(c){
    const id=c?.sos && c.status!=='resolved'?String(c.id):null;
    if(!id || id!==sessionStorage.getItem(trackingKey) || String(CC.getLogin()?.user?.id)!==patient){
      if(active || sessionStorage.getItem(trackingKey))stop();
      return;
    }
    active=id;
    if(!busy && Date.now()>=nextFix && document.visibilityState!=='hidden')void locate(id,epoch);
  }
  async function locate(id,token){
    busy=true;
    const current=()=>token===epoch && active===id && String(CC.getLogin()?.user?.id)===patient;
    const save=body=>CC.api('POST','/emergencies/'+id+'/location',body);
    if(!note.textContent)note.textContent='Finding location…';
    try{
      if(!navigator.geolocation)throw {code:1};
      const p=await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,
        {enableHighAccuracy:true,timeout:12000,maximumAge:0}));
      if(!current())return;
      await save({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,at:p.timestamp});
      if(current())note.textContent='Location shared · '+new Date(p.timestamp).toLocaleTimeString()+' · ±'+Math.ceil(p.coords.accuracy)+' m';
    }catch(e){
      if(!current())return;
      if(e?.code===1){
        try{
          await save({remove:true});
          if(current())note.textContent='SOS recorded without location.';
        }catch{
          if(current())note.textContent='Location unavailable. An earlier location may remain visible.';
        }
        if(current())nextFix=Infinity;
      }else note.textContent='Location update unavailable. Retrying automatically.';
    }finally{
      if(current()){
        busy=false;
        if(nextFix!==Infinity)nextFix=Date.now()+30000;
      }
    }
  }
  const rooms=document.createElement('div');
  note.after(rooms);
  let roomKey='';
  function renderRooms(rows){
    const key=JSON.stringify(rows.map(c=>[c.id,c.status,c.owner,c.stalled,c.hospitals]));
    if(key===roomKey)return;
    roomKey=key;rooms.replaceChildren();
    const history=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Past incidents';history.append(summary);
    for(const c of rows){
      const closed=c.status==='resolved',b=document.createElement('button');
      b.className='secondary';b.style.cssText='width:100%;min-height:52px;margin:6px 0';
      b.textContent=closed?new Date(c.created_at).toLocaleString()+' · '+(c.owner||'Resolved'):'Open emergency room';
      b.onclick=()=>openRoom(c,(path,body)=>CC.api(body?'POST':'GET','/'+path,body));
      if(!closed){
        const state=document.createElement('strong');
        state.textContent=c.stalled?'Hospital update overdue · '+c.owner:c.owner?'Accepted by '+c.owner:Number(c.hospitals)?'Awaiting hospital acceptance':'No linked hospital';
        rooms.append(state,b);
      }else history.append(b);
    }
    if(history.children.length>1)rooms.append(history);
  }
  async function refresh() {
    const current = ++seq;
    try {
      const rows = await CC.api('GET', '/emergencies');
      if (current < displayed) return;
      displayed = current;
      renderRooms(rows);const c = rows[0];
      showLocation(c);
      $("emergency").dataset.state=c?.status||"idle";
    } catch {
      if (current < displayed) return;
      displayed = current;
      $('emergency').dataset.state = 'offline';
      roomKey="";rooms.textContent="Connection lost. Retrying…";
    }
  }
  $('sos').onclick = async () => {
    if (!(await askField({
      title: 'Send SOS?',
      message: 'Alert linked hospitals and trusted contacts. If permitted, your location updates while this page is open and the SOS is active. No emergency service will be called.',
      action: 'Send SOS',
      danger: true
    }))) return;
    $('sos').disabled = true;
    $('sosFeedback').textContent = 'Sending…';
    try {
      const key =
        sessionStorage.getItem(storage) ||
        Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      sessionStorage.setItem(storage, key);
      const result=await CC.api('POST', '/emergencies/sos', { key });
      sessionStorage.removeItem(storage);
      // Ignore older polls. Use the server-confirmed case even before the next refresh.
      displayed=++seq;
      const id=String(result.id);
      stop();
      sessionStorage.setItem(trackingKey,id);
      showLocation({id,sos:true,status:'pending'});
      const text = 'SOS recorded';
      $('sosFeedback').textContent = text;
      setTimeout(() => {
        if ($('sosFeedback').textContent === text) $('sosFeedback').textContent = '';
      }, 6000);
    } catch {
      $('sosFeedback').textContent = 'SOS unconfirmed. Retry to check this request.';
    } finally {
      $('sos').disabled = false;
      refresh();
    }
  };
  window.addEventListener('reading-saved', () => {
    $('sosFeedback').textContent = '';
    refresh();
  });
  refresh();
  setInterval(refresh, 3000);
})();
