// CareConnect patient app: sign in / sign up, home, add reading (photo scan or typing), doctor's advice.
(function () {
  const {
    esc, icon, chip, alert, pagination, bindPagination,
    initials, timeAgo, timeOnly, dayLabel, dateTime, toast, brand, SOURCE_TEXT,
  } = window.UI;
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
  const HISTORY_PAGE = 12;
  let historyPage = 1;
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
    const levelText = { red: 'Low', yellow: 'Slightly low', green: 'Normal' }[level];
    const spo2Class = level;
    const seen = r.reviewed_at
      ? `<p class="seen-by muted small">${icon('check')}Reviewed by ${esc(r.reviewed_by || doctorName())}</p>`
      : level === 'green' ? '' : `<p class="seen-by muted small">Awaiting review by ${esc(doctorName())}</p>`;
    const warnLine = level !== 'green'
      ? `<p class="status-line-warn ${esc(level)}">${esc(messageFor(level))}</p>`
      : `<p class="metric-note">${esc(messageFor(level))}</p>`;
    $('status').innerHTML = `
      <div class="status-top"><span class="small muted">Latest · ${esc(timeAgo(r.measured_at))}</span>${chip(level, levelText)}</div>
      <div class="status-body status-body-clinical">
        <div class="metric-primary">
          <span class="spo2-num ${spo2Class} num">${esc(r.spo2)}</span><span class="spo2-unit">% SpO₂</span>
        </div>
        <div class="status-side">
          <div><span class="vlabel">Pulse</span><span class="pulse-v num">${esc(r.pulse)}<small>bpm</small></span></div>
          <div><span class="vlabel">Source</span><b>${esc(SOURCE_TEXT[r.source] || r.source)}</b></div>
        </div>
      </div>
      ${warnLine}
      ${seen}`;
  }

  function renderDoctorLine() {
    $('doctor-line').textContent = summary && summary.doctor
      ? `Your doctor: ${summary.doctor.name}${summary.doctor.specialty ? ' · ' + summary.doctor.specialty : ''}`
      : summary ? 'No doctor assigned yet. Ask your clinic to add you.' : '';
  }

  const dayKey = (v) => { const d = new Date(v); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  let dayFilter = null; // a dayKey, or null for "all readings"

  // Seven tappable days; the dot shows how that day's lowest reading was rated.
  function renderWeek() {
    const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86400e3));
    $('week').innerHTML = days.map((d) => {
      const key = dayKey(d);
      const rs = readings.filter((r) => dayKey(r.measured_at) === key);
      const low = rs.reduce((m, r) => (!m || r.spo2 < m.spo2 ? r : m), null);
      const cls = [low ? low.flag.level : '', key === dayKey(new Date()) ? 'today' : '', key === dayFilter ? 'selected' : ''].filter(Boolean).join(' ');
      return `<button type="button" class="cal-day ${cls}" data-day="${esc(key)}" ${rs.length ? '' : 'disabled'} aria-pressed="${key === dayFilter}"
        title="${rs.length ? `${rs.length} reading${rs.length > 1 ? 's' : ''}, lowest ${low.spo2}%` : 'No readings'}">
        <span class="cal-wd">${esc(d.toLocaleDateString([], { weekday: 'short' }))}</span><span class="cal-d">${d.getDate()}</span><span class="cal-dot"></span></button>`;
    }).join('');
  }
  $('week').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b || b.disabled) return;
    dayFilter = dayFilter === b.dataset.day ? null : b.dataset.day;
    renderWeek();
    renderHistory();
  });

  function renderTrend() {
    const week = readings.filter((r) => Date.now() - new Date(r.measured_at).getTime() < 7 * 86400e3);
    if (chart) chart.destroy();
    chart = UI.spo2Chart($('chart'), week, { compact: window.matchMedia('(max-width: 899px)').matches });
    renderWeek();
    const t = summary && summary.attention && summary.attention.trend;
    $('trend-text').textContent = !t || t.direction === 'unknown' ? '' :
      t.direction === 'falling' ? 'Going down lately' : t.direction === 'rising' ? 'Getting better' : 'Steady';
  }

  function renderHistory() {
    if (!readings.length) { $('history').innerHTML = '<p class="muted small">Your readings will appear here.</p>'; return; }
    let lastDay = '';
    const SHORT = { manual: 'Typed', photo: 'Photo', voice: 'Voice', bluetooth: 'Bluetooth', health_connect: 'Watch' };
    const pool = dayFilter ? readings.filter((r) => dayKey(r.measured_at) === dayFilter) : readings;
    $('history-note').textContent = dayFilter ? '' : 'last 30 days';
    const flatRows = [];
    pool.forEach((r) => {
      const day = dayLabel(r.measured_at);
      if (day !== lastDay) { flatRows.push({ type: 'day', day }); lastDay = day; }
      flatRows.push({ type: 'row', r });
    });
    const totalPages = dayFilter ? 1 : Math.max(1, Math.ceil(flatRows.length / HISTORY_PAGE));
    if (historyPage > totalPages) historyPage = totalPages;
    const slice = dayFilter ? flatRows : flatRows.slice((historyPage - 1) * HISTORY_PAGE, historyPage * HISTORY_PAGE);
    const filterHtml = dayFilter
      ? `<div class="filter-note"><span>Showing ${esc(pool[0] ? dayLabel(pool[0].measured_at) : 'this day')} only</span><button type="button" id="clear-day">Show all</button></div>`
      : '';
    const pagerHtml = !dayFilter && flatRows.length > HISTORY_PAGE
      ? `<div id="history-pager">${pagination({
        page: historyPage, totalPages, totalItems: flatRows.length, pageSize: HISTORY_PAGE, id: 'history',
      })}</div>`
      : '';
    $('history').innerHTML = filterHtml + slice.map((item) => {
      if (item.type === 'day') return `<div class="day">${esc(item.day)}</div>`;
      const r = item.r;
      return `<div class="h-row">
        <span class="h-time">${esc(timeOnly(r.measured_at))}</span>
        <span class="h-val ${esc(r.flag.level)}">${esc(r.spo2)}%</span>
        <span class="h-meta">pulse ${esc(r.pulse)} · ${esc(SHORT[r.source] || r.source)}</span>
        <span class="h-end">${r.reviewed_at ? `<span class="tick" title="Seen by ${esc(r.reviewed_by || 'doctor')}">${icon('check')}</span>` : ''}<span class="dot ${esc(r.flag.level)}"></span></span>
      </div>`;
    }).join('') + pagerHtml;
    if (dayFilter && $('clear-day')) {
      $('clear-day').onclick = () => { dayFilter = null; historyPage = 1; renderWeek(); renderHistory(); };
    }
  }

  bindPagination(document, {
    getPage: () => historyPage,
    setPage: (p) => { historyPage = p; renderHistory(); },
    getTotalPages: () => Math.max(1, Math.ceil((dayFilter ? 0 : readings.length) / HISTORY_PAGE)),
  });

  let markReadTimer = null;
  function renderAdvice() {
    if (!notes.length) { $('advice').hidden = true; return; }
    const [latest, ...older] = notes;
    const unread = !latest.read_at;
    $('advice').hidden = false;
    $('advice').className = `receive-card advice-card${unread ? ' is-new' : ''}`;
    $('advice').innerHTML = `
      <div class="receive-head"><span class="receive-pulse" aria-hidden="true"></span>
        <span class="avatar">${esc(initials(latest.doctor))}</span>
        <div style="flex:1"><b>Message from ${esc(latest.doctor)}</b><div class="small muted">${esc(timeAgo(latest.created_at))}</div></div>
        ${unread ? '<span class="badge badge-success">New</span>' : ''}</div>
      <p class="advice-msg" style="margin:0">${esc(latest.message)}</p>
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

  function toCanvas(img, invert, rotationDeg = 0) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const scale = Math.max(1, Math.min(2.5, 1800 / Math.max(w, h)));
    const rw = w * scale;
    const rh = h * scale;
    const rot = ((rotationDeg % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const c = document.createElement('canvas');
    c.width = Math.round(swap ? rh : rw);
    c.height = Math.round(swap ? rw : rh);
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.filter = `grayscale(1) contrast(220%) brightness(1.08)${invert ? ' invert(1)' : ''}`;
    ctx.drawImage(img, -rw / 2, -rh / 2, rw, rh);
    return c;
  }

  function numsFromText(text) {
    const nums = [];
    for (const m of String(text || '').matchAll(/\d{1,3}/g)) {
      const n = Number(m[0]);
      if (Number.isFinite(n) && n <= 250) nums.push(n);
    }
    return nums;
  }

  // One OCR pass found both values in reading order.
  function pickValues(text) {
    const nums = numsFromText(text);
    if (!nums.length) return null;
    const spo2Idx = nums.findIndex((n) => n >= 70 && n <= 100);
    if (spo2Idx < 0) return null;
    const spo2 = nums[spo2Idx];
    const pulseCandidates = nums
      .map((n, i) => ({ n, i }))
      .filter(({ n, i }) => i !== spo2Idx && n >= 30 && n <= 200);
    const strong = pulseCandidates.filter(({ n }) => n >= 45 && n <= 160);
    const pick = strong[0] || pulseCandidates.find(({ n }) => n >= 30);
    if (!pick) return null;
    return { spo2, pulse: pick.n };
  }

  // LED digits rarely OCR cleanly; combine many passes (SpO₂ usually the higher 85–100, pulse 45–130).
  function votePick(allNums) {
    if (!allNums.length) return null;
    const freq = new Map();
    for (const n of allNums) freq.set(n, (freq.get(n) || 0) + 1);
    const keys = [...freq.keys()];
    const spo2Band = keys.filter((n) => n >= 85 && n <= 100);
    if (!spo2Band.length) return null;
    const spo2 = Math.max(...spo2Band);
    const pulse = keys
      .filter((n) => n >= 45 && n <= 130 && n !== spo2)
      .sort((a, b) => freq.get(b) - freq.get(a) || Math.abs(70 - a) - Math.abs(70 - b))[0];
    if (pulse === undefined) return null;
    return { spo2, pulse };
  }

  function ledBinaryCanvas(sourceCanvas, thresh = 140) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0);
    const id = ctx.getImageData(0, 0, w, h);
    const d = id.data;
    const t = thresh * 0.72;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const led = b > t && b > r + 12 && b > g - 12;
      const v = led ? 255 : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }

  async function recognizeOximeter(worker, img) {
    const collected = [];
    const rotations = [90, 0, 180, 270];
    const thresholds = [100, 140, 180, 210];
    for (const rot of rotations) {
      for (const invert of [false, true]) {
        const base = toCanvas(img, invert, rot);
        const variants = [base];
        for (const t of thresholds) variants.push(ledBinaryCanvas(base, t));
        for (const canvas of variants) {
          for (const psm of ['6', '11']) {
            await worker.setParameters({
              tessedit_char_whitelist: '0123456789',
              tessedit_pageseg_mode: psm,
            });
            const { data } = await worker.recognize(canvas);
            const direct = pickValues(data.text);
            if (direct) return direct;
            collected.push(...numsFromText(data.text));
          }
        }
      }
    }
    return votePick(collected);
  }

  $('photo').addEventListener('change', async () => {
    const file = $('photo').files[0];
    if (!file) return;
    const id = ++scanId;
    const url = URL.createObjectURL(file);
    const loaded = new Promise((res, rej) => { $('preview').onload = res; $('preview').onerror = () => rej(new Error('Could not open that photo.')); });
    $('preview').src = url;
    $('bar').style.width = '5%';
    $('scan-status').textContent = 'Reading the numbers… LED screens take up to 20 seconds.';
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
      if (id !== scanId) return;
      found = await recognizeOximeter(worker, $('preview'));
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
        $('values-hint').textContent = "We couldn't read both numbers from the photo (LED screens are tricky). Type SpO₂ and pulse, or try a straighter, closer shot with less glare.";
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
        <button class="btn-run block lg" type="button" id="done-btn">Done</button>`;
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
