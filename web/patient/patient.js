const byId = (id) => document.getElementById(id);
const go = (page) => location.replace(page + location.search);
const formatTime = (value) =>
  new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
  });
byId('mock').hidden = !CC.MOCK;

async function signIn(event) {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  byId('error').textContent = '';
  try {
    const login = await CC.api('POST', '/auth/login', {
      email: byId('email').value.trim().toLowerCase(),
      password: byId('password').value,
    });
    if (login.user.role !== 'patient') throw new Error('Please use a patient account.');
    CC.saveLogin(login.token, login.user);
    go('home.html');
  } catch (error) {
    byId('error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function signUp(event) {
  event.preventDefault();
  const button = event.submitter;
  const errEl = byId('su-error');
  errEl.textContent = '';
  if (CC.MOCK) {
    errEl.textContent = 'Sign up requires the live server (remove ?mock=1).';
    return;
  }
  button.disabled = true;
  try {
    const payload = {
      name: byId('su-name').value.trim(),
      email: byId('su-email').value.trim().toLowerCase(),
      password: byId('su-password').value,
      role: 'patient',
      date_of_birth: byId('su-dob').value || undefined,
      sex: byId('su-sex').value || undefined,
      phone: byId('su-phone').value.trim() || undefined,
      emergency_contact: byId('su-emergency').value.trim() || undefined,
    };
    const created = await CC.api('POST', '/auth/signup', payload);
    CC.saveLogin(created.token, created.user);
    go('home.html');
  } catch (error) {
    errEl.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function flagLabel(flag) {
  return (
    { green: 'In range', yellow: 'Caution', red: 'Needs review' }[flag?.level] || 'Unclassified'
  );
}

function badge(flag) {
  const label = document.createElement('span');
  label.className = 'flag ' + (flag?.level || '');
  label.textContent = flagLabel(flag);
  return label;
}

let readings = [];
function render() {
  const latest = readings[0];
  document.querySelector('.latest').dataset.level = latest?.flag?.level || '';
  byId('time').textContent = latest
    ? formatTime(latest.measured_at)
    : 'No readings in the last 30 days';
  byId('oxygen').textContent = latest ? latest.spo2 + '%' : '—';
  byId('rate').textContent = latest ? latest.pulse + ' ' : '—';
  byId('status').replaceChildren();
  if (latest) {
    const unit = document.createElement('small');
    unit.textContent = 'bpm';
    byId('rate').append(unit);
    byId('status').append(badge(latest.flag));
  }
  const list = byId('history');
  list.replaceChildren();
  for (const reading of readings.slice(0, 10)) {
    const row = document.createElement('li');
    const values = document.createElement('strong');
    values.textContent = reading.spo2 + '% SpO₂ · ' + reading.pulse + ' bpm';
    const details = document.createElement('small');
    const sourceLabel = reading.source === 'health_connect' ? 'Health Connect' : reading.source;
    details.textContent = formatTime(reading.measured_at) + ' · ' + sourceLabel;
    values.append(details);
    row.dataset.level=reading.flag?.level||'';row.append(values, badge(reading.flag));
    list.append(row);
  }
  drawChart();
}

function drawChart() {
  byId('emptyTrend').hidden = plotOxygen(byId('chart'), readings, 7);
}
function localTime(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

const dialog = document.querySelector('dialog');
let openedAt;
function openEntry(photo) {
  clearScan();
  byId('entry').reset();
  byId('camera').hidden = !photo;
  byId('title').textContent = photo ? 'Scan oximeter' : 'Enter manually';
  openedAt = new Date();
  byId('measured').value = localTime(openedAt);
  byId('problem').textContent = '';
  byId('progress').textContent =
    'Use a clear Jumper display photo without flash.';
  showReadingFields(!photo);
  byId('save').textContent = photo ? 'Confirm and save' : 'Save reading';
  if (!dialog.open) dialog.showModal();
  byId(photo ? 'photo' : 'spo2').focus();
}

let savedTimer;
let saving = false;
async function save(event) {
  event.preventDefault();
  if (saving || byId('save').disabled) return;
  const selected = new Date(byId('measured').value);
  // Preserve milliseconds when the default time is unchanged.
  const time =
    selected.getTime() === Math.floor(openedAt.getTime() / 1000) * 1000 ? openedAt : selected;
  const problem = byId('problem');
  if (!Number.isFinite(time.getTime()) || time > new Date()) {
    problem.textContent = 'Choose a valid measurement time up to now.';
    return;
  }
  const body = {
    type: 'spo2',
    spo2: byId('spo2').valueAsNumber,
    pulse: byId('pulse').valueAsNumber,
    source: byId('camera').hidden ? 'manual' : 'photo',
    measured_at: time.toISOString(),
  };
  saving = true;
  problem.textContent = '';
  const controls = [...event.currentTarget.elements].filter((el) => !el.disabled);
  controls.forEach((el) => (el.disabled = true));
  try {
    const saved = await CC.api('POST', '/readings', body);
    if (saved.spo2 !== body.spo2 || saved.pulse !== body.pulse || saved.source !== body.source) {
      problem.textContent =
        'A different reading already exists at this time. Check the measurement time.';
      return;
    }
    const cutoff = Date.now() - 30 * 86400000;
    readings = [saved, ...readings.filter((r) => r.id !== saved.id)]
      .filter((r) => Date.parse(r.measured_at) >= cutoff)
      .sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at));
    render();
    dialog.close();
    window.dispatchEvent(new Event('reading-saved'));
    const old = time.getTime() < cutoff ? ' Outside the 30-day history.' : '';
    const historical = String(readings[0]?.id) !== String(saved.id);
    byId('message').textContent = historical
      ? 'Earlier reading saved · ' + formatTime(saved.measured_at) + '.' + old
      : '';
    byId('saved').textContent = historical ? '' : ' · Saved';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      byId('saved').textContent = '';
    }, 6000);
  } catch (error) {
    if (error.status === 401) return go('./');
    problem.textContent = error.message;
  } finally {
    saving = false;
    controls.forEach((el) => (el.disabled = false));
  }
}

async function home() {
  const login = CC.getLogin();
  if (login?.user?.role !== 'patient' || (login.token === 'mock-token') !== CC.MOCK)
    return go('./');
  byId('logout').onclick = async () => {
    try {const reg=await navigator.serviceWorker?.getRegistration(location.href);const sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();} catch {}
    CC.logout();
    go('./');
  };
  byId('manual').disabled = byId('scan').disabled = true;
  try {
    const user = CC.MOCK ? login.user : await CC.api('GET', '/auth/me');
    if (user.role !== 'patient' || user.id !== login.user.id) return go('./');
    byId('name').textContent = user.name;
    readings = [...(await CC.api('GET', '/readings/mine?days=30'))];
    byId('message').textContent = '';
    render();
  } catch (error) {
    if ([401, 403].includes(error.status)) return go('./');
    byId('message').textContent = 'Could not load readings. Refresh to retry. ' + error.message;
    return;
  }
  window.addEventListener('resize', drawChart);
  window.addEventListener('storage', (event) => {
    if (event.key === 'careconnect.login' || event.key === null) go('./');
  });
  byId('manual').disabled = byId('scan').disabled = false;
  byId('manual').onclick = () => openEntry(false);
  byId('scan').onclick = () => openEntry(true);
  byId('cancel').onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (saving) event.preventDefault();
  };
  dialog.onclose = clearScan;
  byId('retry').onclick = () => byId('photo').click();
  byId('fallback').onclick = () => openEntry(false);
  byId('photo').onchange = scanPhoto;
  byId('entry').onsubmit = save;
}

if (byId('login')) {
  byId('login').onsubmit = signIn;
  byId('signup').onsubmit = signUp;
  byId('show-signup').onclick = () => {
    byId('login-section').hidden = true;
    byId('signup-section').hidden = false;
    byId('su-name').focus();
  };
  byId('show-login').onclick = () => {
    byId('signup-section').hidden = true;
    byId('login-section').hidden = false;
    byId('email').focus();
  };
} else home();
