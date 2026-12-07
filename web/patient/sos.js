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
  async function refresh() {
    const current = ++seq;
    try {
      const rows = await CC.api('GET', '/emergencies');
      if (current < displayed) return;
      displayed = current;
      const c = rows[0];
      showLocation(c);
      const family = c?.family || [];
      const summary = !c
        ? ''
        : family.length
          ? 'Contacts · ' + c.seen + '/' + family.length + ' marked as seen'
          : 'No linked contacts for this alert.';
      const lines = !c
        ? []
        : [
            summary,
            ...family.map(
              (f) =>
                f.relationship +
                ' · ' +
                (f.seen ? 'Seen ' + new Date(f.seen).toLocaleString() : 'Unseen'),
            ),
          ];
      const target = $('familyStatus');
      if (target.dataset.value !== JSON.stringify(lines)) {
        target.dataset.value = JSON.stringify(lines);
        target.replaceChildren(
          ...lines.map((text) => {
            const p = document.createElement('p');
            p.textContent = text;
            return p;
          }),
        );
      }
      $('historyPanel').hidden = !c;
      $('caseEvents').replaceChildren(
        ...(c?.timeline || []).map((event) => {
          const li = document.createElement('li');
          li.textContent = new Date(event.at).toLocaleString() + ' · ' + event.detail;
          return li;
        }),
      );
      const state = c?.status || 'idle';
      const missing = c && state !== 'resolved' && !Number(c.hospitals);
      const label = c ? 'Case #' + c.id : 'Hospital response';
      const status = missing
        ? 'No hospital linked'
        : state === 'pending'
          ? c.overdue
            ? 'Awaiting hospital response'
            : 'Awaiting hospital response'
          : state === 'accepted'
            ? c.owner + ' accepted'
            : '';
      const title = status || (c ? 'Resolved by ' + c.owner : '');
      const detail = !c
        ? ''
        : missing
          ? 'Select a hospital in Emergency contacts.'
          : state === 'pending'
            ? c.hospitals + (Number(c.hospitals) === 1 ? ' hospital inbox' : ' hospital inboxes')
            : state === 'accepted'
              ? 'Dispatch unconfirmed'
              : '';
      $('emergency').dataset.state = missing ? 'offline' : state;
      for (const [id, text] of Object.entries({
        incidentLabel: label,
        caseStatus: title,
        caseInfo: detail,
      }))
        if ($(id).textContent !== text) $(id).textContent = text;
    } catch {
      if (current < displayed) return;
      displayed = current;
      $('emergency').dataset.state = 'offline';
      $('incidentLabel').textContent = 'Connection unavailable';
      $('caseStatus').textContent = 'Hospital status unknown';
      $('caseInfo').textContent = 'Retrying…';
      $('familyStatus').textContent = 'Contact updates unavailable.';
      delete $('familyStatus').dataset.value;
      $('historyPanel').hidden = true;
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
