const byId = (id) => document.getElementById(id);
const go = (page) => location.replace(page + location.search);
const formatTime = (value) =>
  new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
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
  return { green: 'In range', yellow: 'Watch', red: 'Needs attention' }[flag?.level] || 'Unclassified';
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
  byId('time').textContent = latest ? formatTime(latest.measured_at) : 'No readings in the last 30 days';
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
    row.append(values, badge(reading.flag));
    list.append(row);
  }
  drawChart();
}

// Position readings by measurement time, including gaps between measurements.
function drawChart() {
  const end = Date.now();
  const week = 7 * 86400000;
  const start = end - week;
  const samples = readings
    .filter((r) => Date.parse(r.measured_at) >= start && Date.parse(r.measured_at) <= end)
    .reverse();
  const canvas = byId('chart');
  canvas.hidden = !samples.length;
  byId('emptyTrend').hidden = !!samples.length;
  if (!samples.length) return;
  const width = canvas.clientWidth;
  const scale = devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = 195 * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.font = '18px system-ui';
  ctx.fillStyle = '#486164';
  const low = Math.min(90, Math.floor(Math.min(...samples.map((r) => r.spo2)) / 10) * 10);
  const y = (value) => 14 + ((100 - value) * 136) / (100 - low);
  for (const tick of [100, (100 + low) / 2, low]) {
    ctx.fillText(tick, 0, y(tick) + 6);
    ctx.strokeStyle = '#d5e4e3';
    ctx.beginPath();
    ctx.moveTo(40, y(tick));
    ctx.lineTo(width - 6, y(tick));
    ctx.stroke();
  }
  const date = (time) => new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' });
  ctx.fillText(date(start), 40, 186);
  ctx.textAlign = 'right';
  ctx.fillText(date(end), width - 5, 186);
  const points = samples.map((r) => [
    40 + ((Date.parse(r.measured_at) - start) / week) * (width - 47),
    y(r.spo2),
  ]);
  ctx.strokeStyle = ctx.fillStyle = '#08746d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const point of points) ctx.lineTo(...point);
  ctx.stroke();
  for (const point of points) {
    ctx.beginPath();
    ctx.arc(...point, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  canvas.setAttribute(
    'aria-label',
    'Seven-day oxygen readings, oldest first, in percent: ' + samples.map((r) => r.spo2).join(', '),
  );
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
  byId('progress').textContent = 'Choose a clear photo showing both numbers. Scanning requires internet access.';
  showReadingFields(!photo);
  byId('save').textContent = photo ? 'Confirm and save' : 'Save reading';
  if (!dialog.open) dialog.showModal();
  byId(photo ? 'photo' : 'spo2').focus();
}

let saving = false;
async function save(event) {
  event.preventDefault();
  if (saving || byId('save').disabled) return;
  const selected = new Date(byId('measured').value);
  // Preserve milliseconds when the default time is unchanged.
  const time = selected.getTime() === Math.floor(openedAt.getTime() / 1000) * 1000 ? openedAt : selected;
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
    const old = time.getTime() < cutoff ? ' Outside the 30-day history.' : '';
    byId('message').textContent =
      (CC.MOCK ? 'Demo reading added' : 'Reading saved') +
      ' · ' +
      flagLabel(saved.flag) +
      '. ' +
      (saved.flag?.reason || '') +
      old;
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
  if (login?.user?.role !== 'patient' || (login.token === 'mock-token') !== CC.MOCK) return go('./');
  byId('logout').onclick = () => {
    CC.logout();
    go('./');
  };
  byId('manual').disabled = byId('scan').disabled = true;
  try {
    const user = CC.MOCK ? login.user : await CC.api('GET', '/auth/me');
    if (user.role !== 'patient' || user.id !== login.user.id) return go('./');
    byId('name').textContent = 'Hello, ' + user.name;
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
