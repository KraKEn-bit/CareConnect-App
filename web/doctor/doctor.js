// CareConnect doctor dashboard: sign in, patient inbox, patient detail with review and advice.
(function () {
  const { esc, icon, chip, initials, timeAgo, dateTime, trendIcon, toast, brand, LEVEL_TEXT, SOURCE_TEXT } = window.UI;
  const $ = (id) => document.getElementById(id);
  const query = location.search;
  const POLL_MS = 10000;
  const ORDER = { red: 0, yellow: 1, green: 2 };

  const TEMPLATES = [
    ['Measure again', 'Please sit and rest for 5 minutes, then measure again and send me the new reading.'],
    ['Looks good', 'Your readings look good. Keep measuring every morning and evening.'],
    ['Call the clinic', 'Please call the clinic today so we can talk about your readings.'],
    ['Warning signs', 'If you feel breathless, have chest pain, or your lips turn blue, go to the nearest hospital straight away.'],
  ];

  const go = (page) => location.assign(page + query);
  const brandSlot = $('brand-slot');
  if (brandSlot) brandSlot.innerHTML = brand('patients.html' + query);
  if ($('demo-banner')) $('demo-banner').hidden = !CC.MOCK;

  function attentionOf(p) {
    // Works with the mock data, which has no `attention` field.
    return p.attention || { level: p.flag ? p.flag.level : 'yellow', reasons: p.flag && p.flag.level !== 'green' ? [p.flag.reason] : [],
      needs_action: !!p.flag && p.flag.level !== 'green', unreviewed: 0, trend: { direction: 'unknown' }, baseline: {} };
  }

  function trendHtml(t) {
    const dir = (t && t.direction) || 'unknown';
    const text = { falling: 'Falling', rising: 'Improving', stable: 'Steady', unknown: '—' }[dir];
    return `<span class="trend ${dir}">${dir === 'unknown' ? '' : trendIcon(dir)}${text}</span>`;
  }

  function valueClass(spo2) {
    return spo2 < 92 ? 'v-red' : spo2 < 95 ? 'v-yellow' : '';
  }

  // ---------------------------------------------------------------- sign in
  if ($('login-form')) {
    const login = CC.getLogin();
    if (login && login.user.role === 'doctor' && (login.token === 'mock-token') === CC.MOCK) go('patients.html');

    $('to-signup').onclick = () => { $('login-form').hidden = true; $('signup-form').hidden = false; $('su-name').focus(); };
    $('to-login').onclick = () => { $('signup-form').hidden = true; $('login-form').hidden = false; $('email').focus(); };

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.submitter;
      $('login-error').textContent = '';
      btn.disabled = true;
      try {
        const { token, user } = await CC.api('POST', '/auth/login', {
          email: $('email').value.trim().toLowerCase(), password: $('password').value });
        if (user.role !== 'doctor') throw new Error('This page is for doctors. Patients use the patient app.');
        CC.saveLogin(token, user);
        go('patients.html');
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
      btn.disabled = true;
      try {
        const { token, user } = await CC.api('POST', '/auth/signup', {
          role: 'doctor', name: $('su-name').value.trim(), email: $('su-email').value.trim().toLowerCase(),
          password: $('su-password').value, specialty: $('su-specialty').value.trim() || undefined,
          phone: $('su-phone').value.trim() || undefined });
        CC.saveLogin(token, user);
        go('patients.html');
      } catch (err) {
        $('signup-error').textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
    return;
  }

  // ---------------------------------------------------------------- shared shell
  const login = CC.getLogin();
  if (!login || login.user.role !== 'doctor' || (login.token === 'mock-token') !== CC.MOCK) {
    location.replace('index.html' + query);
    return;
  }
  $('me-name').textContent = login.user.name;
  $('me-avatar').textContent = initials(login.user.name);
  $('logout').innerHTML = icon('logout');
  $('logout').onclick = () => { CC.logout(); location.replace('index.html' + query); };
  $('bell-icon').outerHTML = icon('bell');
  document.querySelectorAll('[data-keep-query]').forEach((a) => { a.href += query; });

  function handleAuthError(err) {
    if (err.status === 401) { CC.logout(); location.replace('index.html' + query); return true; }
    return false;
  }

  // Alerts: bell count, dropdown, and a toast when a new low reading arrives.
  const SEEN_KEY = 'careconnect.seenAlerts';
  let seen = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SEEN_KEY) || 'null');
    seen = Array.isArray(saved) ? new Set(saved) : null;
  } catch { seen = null; }
  const onNewAlert = [];

  $('bell').onclick = (e) => {
    e.stopPropagation();
    const open = $('bell-panel').hidden;
    $('bell-panel').hidden = !open;
    $('bell').setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', (e) => { if (!e.target.closest('.bell-wrap')) $('bell-panel').hidden = true; });

  async function pollAlerts() {
    let alerts = [];
    try { alerts = await CC.api('GET', '/doctor/alerts'); } catch (err) { if (handleAuthError(err)) return; alerts = []; }
    $('bell-count').hidden = alerts.length === 0;
    $('bell-count').textContent = alerts.length > 9 ? '9+' : String(alerts.length);
    $('bell-list').innerHTML = alerts.length
      ? alerts.slice(0, 12).map((a) => `
        <a class="bell-item" href="patient.html?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), id: a.patient.id })}">
          <span class="dot ${esc(a.flag.level)}"></span>
          <span><b>${esc(a.patient.name)}</b><br><span class="small muted">${esc(timeAgo(a.received_at))} · ${esc(SOURCE_TEXT[a.source] || a.source)}</span></span>
          <span class="v num ${valueClass(a.spo2)}">${esc(a.spo2)}%</span>
        </a>`).join('')
      : '<div class="empty small">Nothing waiting. All low readings are reviewed.</div>';

    const ids = alerts.map((a) => a.id);
    if (seen === null) {
      seen = new Set(ids); // first load: don't toast old alerts
    } else {
      const fresh = alerts.filter((a) => !seen.has(a.id));
      fresh.slice(0, 3).forEach((a) =>
        toast(`${a.patient.name}: SpO₂ ${a.spo2}%`, `${a.flag.level === 'red' ? 'Below 92%' : 'Slightly low'} · just received`, a.flag.level));
      fresh.forEach((a) => seen.add(a.id));
      if (fresh.length) onNewAlert.forEach((fn) => fn(fresh));
    }
    try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch { /* ignore */ }
  }
  pollAlerts();
  setInterval(pollAlerts, POLL_MS);

  // ---------------------------------------------------------------- patients page
  if ($('patients-body')) {
    const hour = new Date().getHours();
    $('greeting').textContent = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${login.user.name}`;
    $('today').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    $('search-icon').outerHTML = icon('search');

    let patients = [];
    let lastSeenReading = new Map();

    const link = (id) => 'patient.html?' + new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), id });

    function renderInbox() {
      const items = patients
        .map((p) => ({ p, a: attentionOf(p) }))
        .filter(({ a }) => a.needs_action)
        .sort((x, y) => ORDER[x.a.level] - ORDER[y.a.level] || y.a.unreviewed - x.a.unreviewed);
      $('inbox-note').textContent = items.length ? `${items.length} patient${items.length > 1 ? 's' : ''} waiting for review` : '';
      if (!items.length) {
        $('inbox').innerHTML = `<div class="card all-clear"><span class="ok">${icon('check')}</span>
          <div><h3>All caught up</h3><p class="muted">No patient needs your attention right now. New low readings will appear here and on the bell.</p></div></div>`;
        return;
      }
      $('inbox').innerHTML = items.map(({ p, a }) => `
        <article class="card inbox-card ${esc(a.level)}">
          <div class="ic-top">
            <span class="avatar">${esc(initials(p.name))}</span>
            <div class="who"><b>${esc(p.name)}</b><span class="small muted">${p.age ? esc(p.age) + ' years · ' : ''}${p.latest ? esc(timeAgo(p.latest.measured_at)) : 'no readings'}${a.unreviewed ? ` · ${esc(a.unreviewed)} to review` : ''}</span></div>
            ${p.latest ? `<div class="ic-value"><span class="v num">${esc(p.latest.spo2)}<span class="u">%</span></span><div class="small muted">pulse ${esc(p.latest.pulse)}</div></div>` : ''}
          </div>
          <ul class="reasons">${a.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
          <div class="ic-actions">
            <span class="meta">${chip(a.level)}</span>
            <button class="btn sm ghost" data-review="${esc(p.id)}">Mark reviewed</button>
            <a class="btn sm" href="${esc(link(p.id))}">Open</a>
          </div>
        </article>`).join('');
    }

    function renderTable() {
      const q = $('search').value.trim().toLowerCase();
      const rows = patients
        .filter((p) => !q || p.name.toLowerCase().includes(q))
        .sort((x, y) => ORDER[attentionOf(x).level] - ORDER[attentionOf(y).level] || x.name.localeCompare(y.name));
      if (!rows.length) {
        $('patients-body').innerHTML = `<tr><td colspan="7" class="empty">${q ? 'No patient matches that name.' : 'No patients assigned to you yet.'}</td></tr>`;
        return;
      }
      $('patients-body').innerHTML = rows.map((p) => {
        const a = attentionOf(p);
        const changed = p.latest && lastSeenReading.has(p.id) && lastSeenReading.get(p.id) !== p.latest.measured_at;
        return `<tr class="click ${changed ? 'new-row' : ''}" data-id="${esc(p.id)}">
          <td><div class="pt"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><span class="small muted">${p.age ? esc(p.age) + ' years' : ''}</span></div></div></td>
          <td>${chip(a.level)}</td>
          <td class="r ${p.latest ? valueClass(p.latest.spo2) : ''}">${p.latest ? esc(p.latest.spo2) + '%' : '—'}</td>
          <td class="r">${p.latest ? esc(p.latest.pulse) : '—'}</td>
          <td>${trendHtml(a.trend)}</td>
          <td>${p.latest ? `${esc(timeAgo(p.latest.measured_at))} <span class="small muted">· ${esc(SOURCE_TEXT[p.latest.source] || p.latest.source)}</span>` : '<span class="muted">No readings</span>'}</td>
          <td class="r">${a.unreviewed ? `<span class="count">${esc(a.unreviewed)}</span>` : `<span class="reviewed">${icon('check')}</span>`}</td>
        </tr>`;
      }).join('');
    }

    function renderStats() {
      const levels = patients.map((p) => attentionOf(p).level);
      $('stat-red').textContent = levels.filter((l) => l === 'red').length;
      $('stat-yellow').textContent = levels.filter((l) => l === 'yellow').length;
      $('stat-green').textContent = levels.filter((l) => l === 'green').length;
      $('stat-unreviewed').textContent = patients.reduce((n, p) => n + (attentionOf(p).unreviewed || 0), 0);
    }

    async function load() {
      try {
        patients = await CC.api('GET', '/doctor/patients');
        $('patients-error').hidden = true;
        renderStats();
        renderInbox();
        renderTable();
        lastSeenReading = new Map(patients.filter((p) => p.latest).map((p) => [p.id, p.latest.measured_at]));
      } catch (err) {
        if (handleAuthError(err)) return;
        $('patients-error').hidden = false;
        $('patients-error').textContent = 'Could not load patients: ' + err.message;
      }
    }

    $('search').addEventListener('input', renderTable);
    $('patients-body').addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-id]');
      if (row) location.assign(link(row.dataset.id));
    });
    $('inbox').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-review]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await CC.api('POST', `/doctor/patients/${btn.dataset.review}/review`);
        toast('Marked as reviewed', 'The patient stays on your list but leaves the inbox.', 'green', 4000);
        await load();
        pollAlerts();
      } catch (err) {
        btn.disabled = false;
        toast('Could not mark as reviewed', err.message, 'red');
      }
    });
    onNewAlert.push(load);

    load();
    setInterval(load, POLL_MS);
    return;
  }

  // ---------------------------------------------------------------- patient detail page
  if ($('readings-body')) {
    const params = new URLSearchParams(query);
    const patientId = Number(params.get('id'));
    params.delete('id');
    const backHref = 'patients.html' + (params.toString() ? '?' + params : '');
    $('back-link').href = backHref;
    $('back-icon').outerHTML = icon('back');
    $('note-send').innerHTML = `${icon('send')}Send advice`;
    if (!patientId) { location.replace(backHref); return; }

    let days = 7;
    let chart = null;
    let data = null;
    let lastKey = '';

    $('templates').innerHTML = TEMPLATES.map(([label, text], i) =>
      `<button type="button" class="tpl" data-i="${i}" title="${esc(text)}">${esc(label)}</button>`).join('');
    $('templates').onclick = (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      $('note-text').value = TEMPLATES[b.dataset.i][1];
      $('note-text').focus();
    };

    function renderBanner(d) {
      const p = d.patient;
      const a = d.attention || attentionOf({ flag: d.readings[0] && d.readings[0].flag });
      const pr = d.profile || {};
      const latest = d.readings[0];
      document.title = `CareConnect · ${p.name}`;
      $('banner').innerHTML = `
        <span class="avatar lg">${esc(initials(p.name))}</span>
        <div class="pb-who">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h1>${esc(p.name)}</h1>${chip(a.level)}</div>
          <div class="pb-meta">
            ${p.age ? `<span>${esc(p.age)} years${pr.sex ? ' · ' + esc(pr.sex) : ''}</span>` : ''}
            ${pr.phone ? `<span>${icon('phone')}${esc(pr.phone)}</span>` : ''}
            ${pr.emergency_contact ? `<span>Emergency: ${esc(pr.emergency_contact)}</span>` : ''}
          </div>
        </div>
        <div class="pb-stats">
          <div class="pb-stat"><span class="l">Latest SpO₂</span><span class="v num ${latest ? valueClass(latest.spo2) : ''}">${latest ? esc(latest.spo2) + '%' : '—'}</span></div>
          <div class="pb-stat"><span class="l">Usual level</span><span class="v num">${a.baseline && a.baseline.usual ? esc(a.baseline.usual) + '%' : '—'}</span></div>
          <div class="pb-stat"><span class="l">Pulse</span><span class="v num">${latest ? esc(latest.pulse) : '—'}</span></div>
          <div class="pb-stat"><span class="l">Trend</span><span class="v" style="font-size:18px;padding-top:6px">${trendHtml(a.trend)}</span></div>
        </div>`;

      $('why').className = `card card-pad why ${a.level}`;
      $('why').innerHTML = `
        <div class="why-head"><h2>${a.level === 'green' ? 'Why stable' : 'Why flagged'}</h2>${chip(a.level)}</div>
        ${a.reasons.length
          ? `<ul class="reasons">${a.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
          : '<p class="muted">Latest reading is in the normal range and the trend is steady.</p>'}
        <p class="small muted">Based on the latest reading, the trend over recent readings, and this patient's usual level. Screening rules only, not a diagnosis.</p>`;
    }

    function renderChart(d) {
      if (chart) chart.destroy();
      chart = UI.spo2Chart($('chart'), d.readings);
      const vals = d.readings.map((r) => r.spo2);
      $('chart-caption').textContent = vals.length
        ? `${vals.length} readings · lowest ${Math.min(...vals)}% · highest ${Math.max(...vals)}%`
        : 'No readings in this period';
    }

    function renderReadings(d) {
      const pending = d.readings.filter((r) => !r.reviewed_at && r.flag.level !== 'green').length;
      $('readings-caption').textContent = pending ? `${pending} low reading${pending > 1 ? 's' : ''} not reviewed yet` : 'Everything low has been reviewed';
      $('review-all').hidden = !d.readings.some((r) => !r.reviewed_at);
      $('review-all').innerHTML = `${icon('check')}Mark all reviewed`;
      $('readings-body').innerHTML = d.readings.length
        ? d.readings.map((r) => `
          <tr>
            <td>${esc(dateTime(r.measured_at))}<div class="small muted">${esc(timeAgo(r.measured_at))}</div></td>
            <td class="r ${valueClass(r.spo2)}">${esc(r.spo2)}%</td>
            <td class="r">${esc(r.pulse)}</td>
            <td>${chip(r.flag.level, { red: 'Low', yellow: 'Slightly low', green: 'Normal' }[r.flag.level])}</td>
            <td class="small">${esc(SOURCE_TEXT[r.source] || r.source)}</td>
            <td>${r.reviewed_at
              ? `<span class="reviewed" title="${esc(r.reviewed_by || '')} · ${esc(dateTime(r.reviewed_at))}">${icon('check')}Reviewed</span>`
              : r.flag.level === 'green' ? '<span class="small muted">Normal</span>'
              : `<button class="btn sm soft" data-reading="${esc(r.id)}">Review</button>`}</td>
          </tr>`).join('')
        : '<tr><td colspan="6" class="empty">No readings in this period.</td></tr>';
    }

    async function loadNotes() {
      let notes = [];
      try { notes = await CC.api('GET', `/doctor/patients/${patientId}/notes`); } catch { notes = []; }
      $('notes').innerHTML = notes.length
        ? notes.map((n) => `<div class="note">
            <p>${esc(n.message)}</p>
            <div class="note-meta"><span>${esc(n.doctor)} · ${esc(timeAgo(n.created_at))}</span>
            ${n.read_at ? `<span class="seen">Seen by patient</span>` : '<span>Not opened yet</span>'}</div></div>`).join('')
        : '<p class="small muted">No advice sent yet.</p>';
    }

    async function load(force = false) {
      try {
        const d = await CC.api('GET', `/doctor/patients/${patientId}/readings?days=${days}`);
        const ids = d.readings.map((r) => r.id).join(',') + '|' + days;
        const key = ids + JSON.stringify(d.readings.map((r) => r.reviewed_at));
        data = d;
        renderBanner(d);
        if (force || key !== lastKey) renderReadings(d);
        if (force || !lastKey.startsWith(ids)) renderChart(d);
        lastKey = key;
      } catch (err) {
        if (handleAuthError(err)) return;
        $('banner').innerHTML = `<p class="error">${esc(err.status === 403 ? 'This patient is not assigned to you.' : err.message)}</p>`;
      }
    }

    document.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.days) === days);
      b.onclick = () => {
        days = Number(b.dataset.days);
        document.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', x === b));
        load(true);
      };
    });

    $('readings-body').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-reading]');
      if (!b) return;
      b.disabled = true;
      try { await CC.api('POST', `/doctor/readings/${b.dataset.reading}/review`); await load(true); pollAlerts(); }
      catch (err) { b.disabled = false; toast('Could not review', err.message, 'red'); }
    });

    $('review-all').onclick = async () => {
      $('review-all').disabled = true;
      try {
        const r = await CC.api('POST', `/doctor/patients/${patientId}/review`);
        toast('Reviewed', `${r.reviewed} reading${r.reviewed === 1 ? '' : 's'} marked as reviewed.`, 'green', 4000);
        await load(true);
        pollAlerts();
      } catch (err) { toast('Could not review', err.message, 'red'); }
      $('review-all').disabled = false;
    };

    $('note-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const message = $('note-text').value.trim();
      $('note-error').textContent = '';
      if (!message) { $('note-error').textContent = 'Write a message first.'; return; }
      $('note-send').disabled = true;
      try {
        const latest = data && data.readings[0];
        await CC.api('POST', `/doctor/patients/${patientId}/notes`, { message, reading_id: latest ? latest.id : undefined });
        $('note-text').value = '';
        toast('Advice sent', `${data ? data.patient.name : 'The patient'} will see it in their app.`, 'green', 4000);
        await Promise.all([loadNotes(), load(true)]);
        pollAlerts();
      } catch (err) {
        $('note-error').textContent = err.message;
      } finally {
        $('note-send').disabled = false;
      }
    });

    onNewAlert.push(() => load());
    load(true);
    loadNotes();
    setInterval(() => { load(); loadNotes(); }, POLL_MS);
  }
})();
