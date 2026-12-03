// CareConnect patient app: sign in / sign up, home, add reading (photo scan or typing), doctor's advice.
(function () {
  const { esc, icon, chip, initials, timeAgo, timeOnly, dayLabel, dateTime, toast, brand, SOURCE_TEXT } = window.UI;
  const $ = (id) => document.getElementById(id);
  const query = location.search;
  const go = (page) => location.replace(page + query);
  const POLL_MS = 10000;
  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

  if ($('brand-slot')) $('brand-slot').innerHTML = brand('home.html' + query);
  if ($('demo-banner')) $('demo-banner').hidden = !CC.MOCK;
  const validLogin = (l) => l && l.user.role === 'patient' && (l.token === 'mock-token') === CC.MOCK;

  // ================================================================ sign in / sign up
  if ($('login-form')) {
    if (validLogin(CC.getLogin())) go('home.html');

    const show = (signup) => {
      $('login-form').hidden = signup;
      $('signup-form').hidden = !signup;
      $('auth-title').textContent = signup ? 'Create your account' : 'Your oxygen readings, seen by your doctor.';
      $('auth-sub').textContent = signup ? 'Choose your doctor so your readings reach them.' : 'Measure at home, add the reading here, and your doctor gets it straight away.';
      if (signup) loadDoctors();
    };
    $('to-signup').onclick = () => show(true);
    $('to-login').onclick = () => show(false);

    let doctorsLoaded = false;
    async function loadDoctors() {
      if (doctorsLoaded) return;
      try {
        const doctors = CC.MOCK ? [{ id: 1, name: 'Dr. Hasan', specialty: 'Internal Medicine' }] : await CC.api('GET', '/auth/doctors');
        $('su-doctor').innerHTML = '<option value="">Choose your doctor</option>' +
          doctors.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}${d.specialty ? ' · ' + esc(d.specialty) : ''}</option>`).join('');
        doctorsLoaded = true;
      } catch {
        $('su-doctor').innerHTML = '<option value="">Could not load doctors</option>';
      }
    }

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.submitter;
      $('login-error').textContent = '';
      btn.disabled = true;
      try {
        const { token, user } = await CC.api('POST', '/auth/login', {
          email: $('email').value.trim().toLowerCase(), password: $('password').value });
        if (user.role !== 'patient') throw new Error('This app is for patients. Doctors use the doctor dashboard.');
        CC.saveLogin(token, user);
        go('home.html');
      } catch (err) {
        $('login-error').textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    $('signup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.submitter;
      $('signup-error').textContent = '';
      if (CC.MOCK) { $('signup-error').textContent = 'Sign up needs the live server (remove ?mock=1).'; return; }
      if (!$('su-doctor').value) { $('signup-error').textContent = 'Please choose your doctor.'; return; }
      btn.disabled = true;
      try {
        const { token, user } = await CC.api('POST', '/auth/signup', {
          role: 'patient', name: $('su-name').value.trim(), email: $('su-email').value.trim().toLowerCase(),
          password: $('su-password').value, doctor_id: Number($('su-doctor').value),
          date_of_birth: $('su-dob').value || undefined, sex: $('su-sex').value || undefined,
          phone: $('su-phone').value.trim() || undefined, emergency_contact: $('su-emergency').value.trim() || undefined });
        CC.saveLogin(token, user);
        go('home.html');
      } catch (err) {
        $('signup-error').textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
    return;
  }

  // ================================================================ home
  const login = CC.getLogin();
  if (!validLogin(login)) { go('index.html'); return; }

  $('logout').innerHTML = icon('logout');
  $('logout').onclick = () => { CC.logout(); go('index.html'); };
  $('open-scan').innerHTML = `${icon('camera')}Scan oximeter`;
  $('open-type').innerHTML = `${icon('keyboard')}Type it in`;
  $('sheet-close').innerHTML = icon('close');
  $('drop-icon').innerHTML = icon('camera');

  let summary = null;
  let readings = [];
  let notes = [];
  let chart = null;
  let showAll = false;
  const firstName = login.user.name.split(' ')[0];
  const hour = new Date().getHours();
  $('hello').textContent = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${firstName}`;

  const doctorName = () => (summary && summary.doctor ? summary.doctor.name : 'Your doctor');

  function messageFor(level) {
    if (level === 'red') return `Lower than normal. ${doctorName()} has been notified. If you feel breathless, have chest pain or your lips look blue, get help now (call 999).`;
    if (level === 'yellow') return 'A little lower than normal. Sit and rest for 5 minutes, then measure again.';
    return 'Your oxygen level is in the normal range.';
  }

  function handleAuthError(err) {
    if (err && err.status === 401) { CC.logout(); go('index.html'); return true; }
    return false;
  }

  function renderStatus() {
    const r = readings[0];
    if (!r) {
      $('status').className = 'status card';
      $('status').innerHTML = `<div><h2>No readings yet</h2><p class="muted">Measure with your oximeter, then tap <b>Scan oximeter</b> below.</p></div>`;
      return;
    }
    const level = r.flag.level;
    $('status').className = `status card ${level}`;
    const seen = r.reviewed_at
      ? `<span class="seen-by">${icon('check')}Seen by ${esc(r.reviewed_by || doctorName())}</span>`
      : level === 'green' ? '' : `<span class="seen-by waiting">Waiting for ${esc(doctorName())} to review</span>`;
    $('status').innerHTML = `
      <div class="status-top"><span class="small muted">Latest reading · ${esc(timeAgo(r.measured_at))}</span>${chip(level, { red: 'Low', yellow: 'Slightly low', green: 'Normal' }[level])}</div>
      <div class="status-vals">
        <div><span class="vlabel">Oxygen</span><span class="big num">${esc(r.spo2)}<small>%</small></span></div>
        <div><span class="vlabel">Pulse</span><span class="pulse-v num">${esc(r.pulse)}<small>bpm</small></span></div>
      </div>
      <p class="status-msg">${esc(messageFor(level))}</p>
      ${seen}`;
  }

  function renderDoctorLine() {
    $('doctor-line').textContent = summary && summary.doctor
      ? `Your doctor: ${summary.doctor.name}${summary.doctor.specialty ? ' · ' + summary.doctor.specialty : ''}`
      : summary ? 'No doctor assigned yet. Ask your clinic to add you.' : '';
  }

  function renderTrend() {
    const week = readings.filter((r) => Date.now() - new Date(r.measured_at).getTime() < 7 * 86400e3);
    if (chart) chart.destroy();
    chart = UI.spo2Chart($('chart'), week, { compact: true });
    const t = summary && summary.attention && summary.attention.trend;
    $('trend-text').textContent = !t || t.direction === 'unknown' ? '' :
      t.direction === 'falling' ? 'Going down lately' : t.direction === 'rising' ? 'Getting better' : 'Steady';
  }

  function renderHistory() {
    if (!readings.length) { $('history').innerHTML = '<p class="muted small">Your readings will appear here.</p>'; return; }
    let lastDay = '';
    const SHORT = { manual: 'Typed', photo: 'Photo', voice: 'Voice', bluetooth: 'Bluetooth', health_connect: 'Watch' };
    const list = showAll ? readings : readings.slice(0, 10);
    $('history').innerHTML = list.map((r) => {
      const day = dayLabel(r.measured_at);
      const head = day !== lastDay ? `<div class="day">${esc(day)}</div>` : '';
      lastDay = day;
      return `${head}<div class="h-row">
        <span class="h-time">${esc(timeOnly(r.measured_at))}</span>
        <span class="h-val ${esc(r.flag.level)}">${esc(r.spo2)}%</span>
        <span class="h-meta">pulse ${esc(r.pulse)} · ${esc(SHORT[r.source] || r.source)}</span>
        <span class="h-end">${r.reviewed_at ? `<span class="tick" title="Seen by ${esc(r.reviewed_by || 'doctor')}">${icon('check')}</span>` : ''}<span class="dot ${esc(r.flag.level)}"></span></span>
      </div>`;
    }).join('') + (readings.length > 10
      ? `<button class="btn ghost block" id="more" style="margin-top:12px">${showAll ? 'Show fewer' : `Show all ${readings.length} readings`}</button>` : '');
    if ($('more')) $('more').onclick = () => { showAll = !showAll; renderHistory(); };
  }

  let markReadTimer = null;
  function renderAdvice() {
    if (!notes.length) { $('advice').hidden = true; return; }
    const [latest, ...older] = notes;
    const unread = !latest.read_at;
    $('advice').hidden = false;
    $('advice').classList.toggle('unread', unread);
    $('advice').innerHTML = `
      <div class="advice-head"><span class="avatar">${esc(initials(latest.doctor))}</span>
        <div><b>Message from ${esc(latest.doctor)}</b><div class="small muted">${esc(timeAgo(latest.created_at))}</div></div>
        ${unread ? '<span class="new-badge">New</span>' : ''}</div>
      <p class="advice-msg">${esc(latest.message)}</p>
      ${older.length ? `<details class="older"><summary>Earlier messages (${older.length})</summary>
        ${older.map((n) => `<p>${esc(n.message)}<br><span class="small muted">${esc(n.doctor)} · ${esc(dateTime(n.created_at))}</span></p>`).join('')}</details>` : ''}`;
    if (notes.some((n) => !n.read_at) && !CC.MOCK && !markReadTimer) {
      markReadTimer = setTimeout(async () => {
        markReadTimer = null;
        try { await CC.api('POST', '/patient/notes/read'); notes.forEach((n) => { n.read_at = n.read_at || new Date().toISOString(); }); } catch { /* try again next time */ }
      }, 2500);
    }
  }

  async function loadAll() {
    try {
      const [s, r, n] = await Promise.all([
        CC.MOCK ? Promise.resolve(null) : CC.api('GET', '/patient/summary').catch((e) => { if (handleAuthError(e)) throw e; return null; }),
        CC.api('GET', '/readings/mine?days=30'),
        CC.MOCK ? Promise.resolve([]) : CC.api('GET', '/patient/notes').catch(() => []),
      ]);
      const knownNotes = new Set(notes.map((x) => x.id));
      const freshNote = notes.length && n.find((x) => !knownNotes.has(x.id));
      summary = s;
      readings = r;
      notes = n;
      renderDoctorLine();
      renderStatus();
      renderAdvice();
      renderTrend();
      renderHistory();
      if (freshNote) toast(`New message from ${freshNote.doctor}`, freshNote.message.slice(0, 90), 'green');
    } catch (err) {
      if (handleAuthError(err)) return;
      $('status').innerHTML = `<p class="error">Could not load your readings: ${esc(err.message)}</p>`;
    }
  }

  // ---------------------------------------------------------------- add reading sheet
  const sheet = $('sheet');
  let mode = 'photo';
  let scanId = 0;

  function showStep(name) {
    ['photo', 'scan', 'values', 'done'].forEach((s) => { $('step-' + s).hidden = s !== name; });
  }

  function localNow() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }

  function openSheet(m) {
    mode = m;
    scanId++;
    $('values-error').textContent = '';
    $('photo').value = '';
    $('measured-at').value = localNow();
    $('measured-at').max = localNow();
    if (m === 'photo') {
      $('sheet-title').textContent = 'Scan oximeter';
      showStep('photo');
    } else {
      $('sheet-title').textContent = 'Type your reading';
      $('spo2').value = '';
      $('pulse').value = '';
      $('values-hint').textContent = 'Copy the two numbers from your oximeter screen.';
      $('values-hint').className = 'small muted';
      $('rescan').hidden = true;
      showStep('values');
    }
    sheet.showModal();
    if (m !== 'photo') setTimeout(() => $('spo2').focus(), 50);
  }

  $('open-scan').onclick = () => openSheet('photo');
  $('open-type').onclick = () => openSheet('manual');
  $('sheet-close').onclick = () => sheet.close();
  $('rescan').onclick = () => openSheet('photo');
  sheet.addEventListener('close', () => { scanId++; });

  document.querySelectorAll('[data-step]').forEach((b) => {
    b.onclick = () => {
      const [id, d] = b.dataset.step.split(':');
      const el = $(id);
      const v = Number(el.value || (id === 'spo2' ? 97 : 75)) + Number(d);
      el.value = Math.min(Number(el.max), Math.max(Number(el.min), v));
    };
  });

  let tesseractLoad = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (!tesseractLoad) {
      tesseractLoad = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = TESSERACT_URL;
        s.onload = resolve;
        s.onerror = () => { tesseractLoad = null; reject(new Error('Photo scanning needs an internet connection.')); };
        document.head.append(s);
      });
    }
    return tesseractLoad;
  }

  function toCanvas(img, invert) {
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.filter = `grayscale(1) contrast(180%)${invert ? ' invert(1)' : ''}`;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // Pick SpO2 (70–100) and pulse (30–200) from the numbers OCR found, in reading order.
  function pickValues(text) {
    const nums = (text.match(/\d{2,3}/g) || []).map(Number);
    const si = nums.findIndex((n) => n >= 70 && n <= 100);
    if (si < 0) return null;
    const pulse = nums.find((n, i) => i !== si && n >= 30 && n <= 200);
    return pulse === undefined ? null : { spo2: nums[si], pulse };
  }

  $('photo').addEventListener('change', async () => {
    const file = $('photo').files[0];
    if (!file) return;
    const id = ++scanId;
    const url = URL.createObjectURL(file);
    const loaded = new Promise((res, rej) => { $('preview').onload = res; $('preview').onerror = () => rej(new Error('Could not open that photo.')); });
    $('preview').src = url;
    $('bar').style.width = '5%';
    $('scan-status').textContent = 'Reading the numbers… this takes a few seconds.';
    showStep('scan');
    let found = null;
    let worker;
    try {
      await loaded;
      await loadTesseract();
      if (id !== scanId) return;
      $('bar').style.width = '20%';
      worker = await Tesseract.createWorker('eng', 1, {
        logger: (m) => { if (m.status === 'recognizing text' && id === scanId) $('bar').style.width = `${20 + m.progress * 75}%`; },
      });
      await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '11' });
      for (const invert of [false, true]) {
        const { data } = await worker.recognize(toCanvas($('preview'), invert));
        if (id !== scanId) return;
        found = pickValues(data.text);
        if (found) break;
      }
    } catch (err) {
      if (id !== scanId) return;
      $('values-hint').textContent = err.message + ' You can type the numbers instead.';
    } finally {
      if (worker) worker.terminate();
    }
    if (id !== scanId) return;
    $('bar').style.width = '100%';
    $('rescan').hidden = false;
    if (found) {
      $('spo2').value = found.spo2;
      $('pulse').value = found.pulse;
      $('values-hint').innerHTML = `${icon('check')} We read <b>SpO₂ ${esc(found.spo2)}%</b> and <b>pulse ${esc(found.pulse)}</b>. Please check them against your oximeter and fix them if needed.`;
      $('values-hint').className = 'small hint-ok';
    } else {
      $('spo2').value = '';
      $('pulse').value = '';
      if (!$('values-hint').textContent.includes('internet')) {
        $('values-hint').textContent = "We couldn't read both numbers. Type them in, or take a closer photo without glare.";
      }
      $('values-hint').className = 'small error';
    }
    $('sheet-title').textContent = 'Check your reading';
    showStep('values');
  });

  $('step-values').addEventListener('submit', async (e) => {
    e.preventDefault();
    const spo2 = Number($('spo2').value);
    const pulse = Number($('pulse').value);
    $('values-error').textContent = '';
    if (!Number.isInteger(spo2) || spo2 < 50 || spo2 > 100) { $('values-error').textContent = 'Oxygen must be a whole number between 50 and 100.'; return; }
    if (!Number.isInteger(pulse) || pulse < 20 || pulse > 250) { $('values-error').textContent = 'Pulse must be a whole number between 20 and 250.'; return; }
    const when = $('measured-at').value ? new Date($('measured-at').value) : new Date();
    if (when.getTime() > Date.now() + 60e3) { $('values-error').textContent = 'The time cannot be in the future.'; return; }
    $('save').disabled = true;
    try {
      const saved = await CC.api('POST', '/readings', {
        type: 'spo2', spo2, pulse, source: mode === 'photo' ? 'photo' : 'manual', measured_at: when.toISOString() });
      const level = saved.flag.level;
      $('sheet-title').textContent = 'Saved';
      $('step-done').innerHTML = `
        <span class="done-icon ${esc(level)}">${icon(level === 'green' ? 'check' : 'down')}</span>
        <span class="big num lvl-${esc(level)}">${esc(saved.spo2)}<small>%</small></span>
        ${chip(level, { red: 'Low', yellow: 'Slightly low', green: 'Normal' }[level])}
        <p>${esc(messageFor(level))}</p>
        <button class="btn block lg" id="done-btn">Done</button>`;
      showStep('done');
      $('done-btn').onclick = () => sheet.close();
      await loadAll();
    } catch (err) {
      if (handleAuthError(err)) return;
      $('values-error').textContent = err.message;
    } finally {
      $('save').disabled = false;
    }
  });

  loadAll();
  setInterval(() => { if (!sheet.open) loadAll(); }, POLL_MS);
})();
