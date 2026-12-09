(() => {
  const $ = (id) => document.getElementById(id);
  const staff = location.pathname.startsWith('/hospital');
  const role = staff ? 'hospital_staff' : 'caregiver';
  const key = 'cc.' + role;
  let session = JSON.parse(sessionStorage.getItem(key) || 'null'),
    busy = false,
    last = '';
  $('title').textContent = staff ? 'Hospital cases' : 'Contact alerts';
  async function api(path, body) {
    const response = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: 'Bearer ' + session.token } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (response.status === 401 && session) logout();
    if (!response.ok) throw Error(data.error || 'Request failed');
    return data;
  }
  let exiting=false;
  async function logout() {
    if(exiting)return;
    exiting=true;
    try{
      const reg=await navigator.serviceWorker?.getRegistration(location.href);
      const sub=await reg?.pushManager?.getSubscription();
      if(sub){
        await Promise.allSettled([api('push/disable',sub.toJSON()),sub.unsubscribe()]);
      }
    }catch{}
    sessionStorage.removeItem(key);
    location.reload();
  }
  $('logout').onclick = logout;
  $('login').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await api('auth/login', {
        email: $('email').value,
        password: $('password').value,
      });
      if (data.user.role !== role) throw Error('Use the sign-in page for your role.');
      sessionStorage.setItem(key, JSON.stringify(data));
      location.reload();
    } catch (err) {
      $('loginError').textContent = err.message;
    }
  };
  if (!session) return;
  $('auth').hidden = true;
  $('logout').hidden = $('desk').hidden = false;
  function line(parent, tag, value) {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
  }
  let audio = null,

    known = new Set(),
    lastLinks = '';
  function beep() {
    if (!audio) return;
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    gain.gain.value = 0.08;
    osc.frequency.value = 740;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.35);
  }
  $('sound').onclick = async () => {
    if (audio) {
      await audio.close();
      audio = null;
      $('sound').textContent = 'Enable alert sound';
      return;
    }
    if (!window.AudioContext) {
      $('error').textContent = 'Sound unavailable in this browser.';
      return;
    }
    audio = new AudioContext();
    await audio.resume();
    beep();
    $('sound').textContent = 'Mute alert sound';
  };
  async function setupPush(){
    const button=$('desktop'), status=$('pushStatus');
    button.disabled=true;
    try{
      if(!isSecureContext || !navigator.serviceWorker || !window.PushManager || !window.Notification)
        throw Error('Use a supported browser over HTTPS or localhost.');
      const config=await api('push');
      if(!config.key)throw Error('Background alerts are disabled on this server.');
      const scope=staff?'/hospital/':'/caregiver/';
      await navigator.serviceWorker.register(scope+'push-worker.js',{scope});
      const reg=await navigator.serviceWorker.ready;
      navigator.serviceWorker.addEventListener('message',e=>{if(e.data==='refresh-alerts')refresh();});
      let sub=await reg.pushManager.getSubscription();
      let on=sub && (await api('push/status',sub.toJSON())).on;
      function paint(){
        button.textContent=on?'Disable background alerts':'Enable background alerts';
        status.textContent=on?'Enabled on this browser. Delivery depends on device settings.':'Sound requires an open tab.';
        button.disabled=false;
      }
      button.onclick=async()=>{
        button.disabled=true;
        try{
          if(on){
            await api('push/disable',sub.toJSON());
            await sub.unsubscribe();
            sub=null;on=false;
          }else{
            if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications in site settings.');
            if(sub)await sub.unsubscribe();
            sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:config.key});
            await api('push/enable',sub.toJSON());
            on=true;
          }
          paint();
        }catch(e){status.textContent=e.message;button.disabled=false;}
      };
      paint();
    }catch(e){status.textContent=e.message;}
  }
  setupPush();
  const stamp = (value) =>
    new Date(value).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  const time = () => new Date().toLocaleTimeString([], { hour12: false });
  let rows = [],
    filter = 0,
    offline = false,
    again = false;
  function node(parent, tag, cls, text = '') {
    const el = line(parent, tag, text);
    el.className = cls;
    return el;
  }
  async function links() {
    const contacts = await api('contacts');
    if (JSON.stringify(contacts) === lastLinks) return;
    $('connected').replaceChildren();
    $('invitations').replaceChildren();
    for (const c of contacts) {
      const pending = c.status === 'pending';
      const row = node($(pending ? 'invitations' : 'connected'), 'div', 'contact between');
      node(row, 'strong', '', c.name + ' · ' + c.relationship + (pending ? ' invited you' : ''));
      const actions = node(row, 'div', 'inline');
      for (const action of pending ? ['accept', 'decline'] : ['decline']) {
        const b = node(
          actions,
          'button',
          action === 'accept' ? '' : 'secondary',
          action === 'accept' ? 'Join updates' : pending ? 'Decline' : 'Unlink',
        );
        b.onclick = async () => {
          if (
            action === 'decline' &&
            !(await askField({
              title: 'Remove connection?',
              message: c.name,
              action: b.textContent,
              danger: true,
            }))
          )
            return;
          try {
            await api('contacts', { action, id: c.id });
            await links();
          } catch (err) {
            $('error').textContent = err.message;
        const warning=document.querySelector('.er [role=alert]');if(warning)warning.textContent=err.message;
          }
        };
      }
    }
    $('people').hidden = !$('connected').children.length;
    $('invitations').hidden = !$('invitations').children.length;
    lastLinks = JSON.stringify(contacts);
  }
  const tabs = ['Open','Resolved'];
  const archived = c => c.status === 'resolved';
  const buttons = tabs.map((name, i) => {
    const b = line($('totals'), 'button', name);
    b.onclick = () => {
      filter = i;
      render();
    };
    return b;
  });
  const notice = node($('desk'), 'p', 'sr');
  notice.setAttribute('role', 'status');
  const safety = {
    claim: [
      'Accept case',
      'Your hospital will take responsibility. Other hospitals will see the assignment.',
    ],
    resolve: [
      'Mark resolved',
      'This closes the hospital case. Trusted contacts can still read the alert.',
    ],
    release: [
      'Release case',
      'Your hospital will give up responsibility. Other selected hospitals can then accept.',
    ],
  };
  function action(parent, c, id) {
    const label = id === 'ack' ? 'Mark as seen' : safety[id][0];
    const b = node(parent, 'button', id === 'release' ? 'secondary' : '', label);
    b.dataset.focus = id + '-' + c.id + '-' + c.hospital_id;
    if (id === 'ack' || id === 'claim') addIcon(b, 'check');
    b.disabled = offline;
    b.onclick = async () => {
      if (
        id !== 'ack' &&
        !(await askField({
          title: label + '?',
          message: c.patient + ' · ' + c.hospital + '. ' + safety[id][1],
          action: label,
          danger: id === 'release',
        }))
      )
        return;
      b.disabled = true;
      $('error').textContent = '';
      try {
        await api('emergencies/' + c.id + '/' + id, {
          version: c.version,
          assignment: c.assignment,
          hospital_id: c.hospital_id,
        });
        notice.textContent = label + ' confirmed for ' + c.patient;
      } catch (err) {
        $('error').textContent = err.message;
        const warning=document.querySelector('.er [role=alert]');if(warning)warning.textContent=err.message;
      } finally {
        b.disabled = offline;
        refresh();
      }
    };
  }
  function card(c) {
    const box = document.createElement('article');
    const own = staff && c.responding_hospital_id === c.hospital_id;
    const state =
      c.status === 'resolved' ? 'resolved' : c.status === 'pending' ? 'pending' : 'accepted';
    box.className = 'record ' + state;
    const info = node(box, 'div', 'identity');
    const type = c.latest_sos ? 'Patient SOS' : c.sos ? 'Flagged reading + SOS' : 'Flagged reading';
    node(info,'div','kicker',c.sos?'SOS':'Reading alert');
    node(info, 'h2', '', c.patient);
    if(!staff)node(info, 'p', 'meta', 'Received ' + stamp(c.created_at));
    if (staff && rows.some(r=>r.hospital!==c.hospital)) node(info, 'p', 'meta', c.hospital);
    const vitals = node(box, 'div', 'measurement');
    if (c.spo2 != null) {
      box.dataset.level=c.level;node(vitals,'div','kicker',({red:'Needs review',yellow:'Caution',green:'In range'})[c.level]);if(c.trigger_spo2!=null&&c.level!=='red')node(info,'strong','red','Earlier alert · '+c.trigger_spo2+'%');
      const v = node(vitals, 'div', 'numbers');
      const oxygen = node(v, 'strong', '', c.spo2 + '%');
      line(oxygen, 'small', ' SpO₂');
      const pulse = node(v, 'strong', '', String(c.pulse));
      line(pulse, 'small', ' bpm');
      node(
        vitals,
        'p',
        'meta',
        'Measured ' +
          stamp(c.measured_at) +
          ' · ' +
          ({ manual: 'Manual', photo: 'Photo', health_connect: 'Health Connect' }[c.source] ||
            c.source),
      );
      if (new Date(c.created_at) - new Date(c.measured_at) > 3600000)
        node(vitals, 'strong', 'yellow', 'Earlier measurement');
    } else node(vitals, 'p', 'meta', 'No flagged reading attached');
    const decision = node(box, 'div', 'decision');
    const status =
      state === 'pending'
        ? !Number(c.hospitals)
          ? 'No hospital linked'
          : c.overdue
            ? 'Unanswered · Over 1 min'
            : 'Awaiting hospital'
        : state === 'resolved'
          ? 'Resolved · ' + c.owner
          : 'Accepted · ' + c.owner;
    if(c.stalled)node(decision,'strong','red','Hospital update overdue');
    if(!c.stalled&&(!staff||state!=='pending'||c.overdue))node(decision, 'strong', 'state', status);
    const actions = node(decision, 'div', 'controls');
    if (staff) {
      if (state === 'pending') action(actions, c, 'claim');
      if (state === 'accepted' && own) {
        action(actions, c, 'resolve');
        action(actions, c, 'release');
      }
    } else if (!c.acknowledged_at && state!=='resolved') action(actions,c,'ack');
    if(!staff || own){
      const b=line(actions,'button',state==='resolved'?'View incident record':'Open emergency room');
      b.className='secondary';
      b.onclick=()=>openRoom(c,api,(parent,current)=>{
        if(staff){
          const select=document.createElement('select');select.style.minHeight='48px';select.setAttribute('aria-label','Hospital update');
          for(const label of ['Choose update','Patient contacted','Assistance arranged','Team arrived'])select.add(new Option(label,label));
          parent.append(select);
          const save=line(parent,'button','Log update');
          save.onclick=async()=>{
            if(!select.selectedIndex)return select.focus();
            save.disabled=true;
            try{await api('emergencies/'+current.id+'/progress',{detail:select.value,version:current.version,assignment:current.assignment,hospital_id:current.hospital_id});save.textContent='Recorded';}
            catch(e){save.textContent='Retry update';save.disabled=false;}
          };
          action(parent,current,'resolve');action(parent,current,'release');}
        else if(!current.acknowledged_at)action(parent,current,'ack');
      });
    }
    return box;
  }
  function render() {
    const focused = document.activeElement?.dataset.focus;
    const groups = [[], []];
    for (const c of rows) groups[Number(archived(c))].push(c);
    if (staff)
      groups[0].sort(
        (a, b) =>
          Number(a.status !== 'pending') - Number(b.status !== 'pending') ||
          Number(b.overdue) - Number(a.overdue),
      );
    buttons.forEach((b, i) => {
      b.textContent = tabs[i] + ' (' + groups[i].length + ')';
      b.setAttribute('aria-pressed', String(filter === i));
      b.classList.toggle('attention', i === 0 && groups[0].some((c) => c.status === 'pending'));
    });
    const list = $('cases');
    list.replaceChildren(...groups[filter].map(card));
    if (!groups[filter].length)
      node(
        list,
        'p',
        'empty',
        staff
          ? filter
            ? 'No resolved cases.'
            : 'No open hospital cases.'
          : filter
            ? 'No alerts marked as seen.'
            : 'No unseen alerts.',
      );
    if (focused)
      document.querySelector('[data-focus="' + focused + '"]')?.focus({ preventScroll: true });
    document.title =
      (groups[0].length ? '(' + groups[0].length + ') ' : '') +
      $('title').textContent +
      ' | CareConnect';
  }
  async function refresh() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      const next = await api('emergencies');
      $('connection').className = 'meta';
      $('connection').textContent = staff ? '' : session.user.name + ' · Updated ' + time();
      const changed = JSON.stringify(next) !== last || offline;
      offline = false;
      if (!changed) return;
      rows = next;
      last = JSON.stringify(rows);
      const nextKeys = rows
        .filter((c) => !staff || c.status !== 'resolved')
        .map((c) => c.id + '-' + c.assignment + '-' + c.overdue);
      const newAlert = nextKeys.some((k) => !known.has(k));
      if (newAlert) {
        notice.textContent = staff ? 'Hospital queue updated.' : 'Contact alerts available.';
        if (
          rows.some((c) => !archived(c) && !known.has(c.id + '-' + c.assignment + '-' + c.overdue))
        )
          filter = 0;
        try {
          beep();
        } catch {
          $('error').textContent = 'Sound unavailable.';
        }
      }
      known = new Set(nextKeys);
      render();
    } catch {
      $('connection').className = 'offline';
      $('connection').textContent =
        'Connection lost. Displayed information may be outdated. Retrying…';
      if (!offline) {
        offline = true;
        render();
      }
    } finally {
      busy = false;
      if (again) {
        again = false;
        refresh();
      }
    }
  }
  if (!staff) {
    const updateLinks = () =>
      links().catch(() => {
        $('error').textContent = 'Unable to refresh contacts.';
      });
    updateLinks();
    setInterval(updateLinks, 5000);
  }
  refresh();
  setInterval(refresh, 3000);
})();
