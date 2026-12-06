// CareConnect doctor dashboard: sign in, patient inbox, patient detail with review and advice.
(function () {
  const {
    esc, icon, chip, alert, pagination, bindPagination,
    initials, timeAgo, dateTime, trendIcon, toast, brand, LEVEL_TEXT, SOURCE_TEXT,
  } = window.UI;
  const $ = (id) => document.getElementById(id);
  const query = location.search;
  const POLL_MS = 10000;
  const ORDER = { red: 0, yellow: 1, green: 2 };

  function sortAlerts(list) {
    return [...list].sort((a, b) => {
      const la = ORDER[a.flag?.level] ?? 1;
      const lb = ORDER[b.flag?.level] ?? 1;
      if (la !== lb) return la - lb;
      if (a.spo2 !== b.spo2) return a.spo2 - b.spo2;
      const ta = new Date(a.received_at || a.measured_at).getTime();
      const tb = new Date(b.received_at || b.measured_at).getTime();
      return tb - ta || (b.id - a.id);
    });
  }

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
  if ($('me-name')) $('me-name').textContent = login.user.name;
  if ($('me-avatar')) $('me-avatar').textContent = initials(login.user.name);
  const logoutEl = $('logout');
  if (logoutEl) {
    const logoutIcon = logoutEl.querySelector('[data-icon]') || logoutEl;
    if (logoutIcon.dataset && logoutIcon.dataset.icon) logoutIcon.innerHTML = icon(logoutIcon.dataset.icon);
    else if (!logoutEl.querySelector('.sidebar-label')) logoutEl.innerHTML = icon('logout');
    logoutEl.onclick = () => { CC.logout(); location.replace('index.html' + query); };
  }
  const bellIcon = $('bell-icon') || ($('bell') && $('bell').querySelector('span'));
  if ($('bell-icon')) $('bell-icon').outerHTML = icon('bell');
  else if ($('bell') && !$('bell').querySelector('svg')) $('bell').prepend(Object.assign(document.createElement('span'), { id: 'bell-icon', innerHTML: icon('bell') }));
  document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
  document.querySelectorAll('[data-keep-query]').forEach((a) => { a.href += query; });

  const sidebar = $('sidebar');
  const sidebarToggle = $('sidebar-toggle');
  if (sidebar && sidebarToggle) {
    try {
      const collapsed = localStorage.getItem('careconnect.sidebar') === '1';
      sidebar.dataset.collapsed = collapsed ? 'true' : 'false';
      sidebarToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    } catch { /* ignore */ }
    sidebarToggle.innerHTML = icon('flat');
    sidebarToggle.onclick = () => {
      const next = sidebar.dataset.collapsed !== 'true';
      sidebar.dataset.collapsed = next ? 'true' : 'false';
      sidebarToggle.setAttribute('aria-expanded', next ? 'false' : 'true');
      try { localStorage.setItem('careconnect.sidebar', next ? '1' : '0'); } catch { /* ignore */ }
    };
  }

  function apiErrorText(err, { patient } = {}) {
    if (err.status === 403) {
      return patient
        ? 'This patient is not on your list.'
        : 'Wrong account for this dashboard. Sign in again here (doctor and patient apps use separate sessions).';
    }
  if (err.status === 401) return 'Session expired. Sign in again.';
    return err.message || 'Something went wrong.';
  }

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

  if ($('bell') && $('bell-panel')) {
    $('bell').onclick = (e) => {
      e.stopPropagation();
      const open = $('bell-panel').hidden;
      $('bell-panel').hidden = !open;
      $('bell').setAttribute('aria-expanded', String(open));
    };
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.bell-wrap')) $('bell-panel').hidden = true;
    });
  }

  async function pollAlerts() {
    let alerts = [];
    try { alerts = await CC.api('GET', '/doctor/alerts'); } catch (err) { if (handleAuthError(err)) return; alerts = []; }
    alerts = sortAlerts(alerts);
    if (!$('bell-count') || !$('bell-list')) return;
    $('bell-count').hidden = alerts.length === 0;
    $('bell-count').textContent = alerts.length > 9 ? '9+' : String(alerts.length);
    $('bell-list').innerHTML = alerts.length
      ? alerts.slice(0, 12).map((a) => `
        <a class="bell-item" href="patient.html?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), id: a.patient.id })}">
          <span class="dot ${esc(a.flag.level)}"></span>
          <span><b>${esc(a.patient.name)}</b><br><span class="small muted">${esc(timeAgo(a.received_at || a.measured_at))} · ${esc(SOURCE_TEXT[a.source] || a.source)}</span></span>
          <span class="v num ${valueClass(a.spo2)}">${esc(a.spo2)}%</span>
        </a>`).join('')
      : '<div class="empty small">Nothing waiting. All low readings are reviewed.</div>';

    const ids = alerts.map((a) => a.id);
    if (seen === null) {
      seen = new Set(ids); // first load: don't toast old alerts
    } else {
      const fresh = alerts.filter((a) => !seen.has(a.id));
      if (document.visibilityState === 'visible' && fresh.length) {
        const a = fresh[0];
        toast(`${a.patient.name}: SpO₂ ${a.spo2}%`, `${a.flag.level === 'red' ? 'Below 92%' : 'Slightly low'} · just received`, a.flag.level);
      }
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
    const greet = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${login.user.name}`;
    if ($('greeting')) $('greeting').textContent = greet;
    if ($('today')) $('today').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    if ($('search-icon')) $('search-icon').outerHTML = icon('search');

    let patients = [];
    let lastSeenReading = new Map();
    const TABLE_PAGE = 10;
    let tablePage = 1;
    let urgentOnly = false;

    const link = (id) => 'patient.html?' + new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), id });

    function filteredPatients() {
      const q = $('search').value.trim().toLowerCase();
      return patients
        .filter((p) => !q || p.name.toLowerCase().includes(q))
        .filter((p) => !urgentOnly || attentionOf(p).level !== 'green');
    }

    function renderTable() {
      const rows = filteredPatients()
        .sort((x, y) => ORDER[attentionOf(x).level] - ORDER[attentionOf(y).level] || x.name.localeCompare(y.name));
      const totalPages = Math.max(1, Math.ceil(rows.length / TABLE_PAGE));
      if (tablePage > totalPages) tablePage = totalPages;
      const pageRows = rows.slice((tablePage - 1) * TABLE_PAGE, tablePage * TABLE_PAGE);
      const q = $('search').value.trim().toLowerCase();
      if (!rows.length) {
        const msg = urgentOnly ? 'No patients need attention right now.' : q ? 'No patient matches that name.' : 'No patients assigned to you yet.';
        $('patients-body').innerHTML = `<tr><td colspan="7" class="empty-cell">${msg}</td></tr>`;
        $('patients-pager').innerHTML = '';
        return;
      }
      $('patients-body').innerHTML = pageRows.map((p) => {
        const a = attentionOf(p);
        const changed = p.latest && lastSeenReading.has(p.id) && lastSeenReading.get(p.id) !== p.latest.measured_at;
        return `<tr class="clickable row-priority-${esc(a.level)} ${changed ? 'new-row' : ''}" data-id="${esc(p.id)}">
          <td><div class="pt"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><span class="small muted">${p.age ? esc(p.age) + ' years' : ''}</span></div></div></td>
          <td>${chip(a.level)}</td>
          <td class="num ${p.latest ? valueClass(p.latest.spo2) : ''}">${p.latest ? esc(p.latest.spo2) + '%' : '—'}</td>
          <td class="num">${p.latest ? esc(p.latest.pulse) : '—'}</td>
          <td>${trendHtml(a.trend)}</td>
          <td>${p.latest ? `${esc(timeAgo(p.latest.measured_at))} <span class="small muted">· ${esc(SOURCE_TEXT[p.latest.source] || p.latest.source)}</span>` : '<span class="muted">No readings</span>'}</td>
          <td class="num">${a.unreviewed ? `<span class="review-count">${esc(a.unreviewed)}</span>` : '—'}</td>
        </tr>`;
      }).join('');
      $('patients-pager').innerHTML = pagination({
        page: tablePage, totalPages, totalItems: rows.length, pageSize: TABLE_PAGE, id: 'patients',
      });
    }

    function renderStats() {
      const levels = patients.map((p) => attentionOf(p).level);
      const counts = { red: 0, yellow: 0, green: 0 };
      levels.forEach((l) => { counts[l] = (counts[l] || 0) + 1; });
      const unreviewed = patients.reduce((n, p) => n + (attentionOf(p).unreviewed || 0), 0);
      const strip = $('stat-strip');
      if (strip) {
        if (!patients.length) strip.textContent = 'No patients assigned yet.';
        else {
          const parts = [];
          if (counts.red) parts.push(`${counts.red} need attention`);
          if (counts.yellow) parts.push(`${counts.yellow} to watch`);
          parts.push(`${counts.green} stable`);
          if (unreviewed) parts.push(`${unreviewed} to review`);
          strip.textContent = parts.join(' · ');
        }
      }
      if ($('table-note')) {
        $('table-note').textContent = patients.length ? `${patients.length} patient${patients.length > 1 ? 's' : ''}` : '';
      }
    }

    async function load() {
      try {
        patients = await CC.api('GET', '/doctor/patients');
        $('patients-error').hidden = true;
        renderStats();
        renderTable();
        lastSeenReading = new Map(patients.filter((p) => p.latest).map((p) => [p.id, p.latest.measured_at]));
      } catch (err) {
        if (handleAuthError(err)) return;
        $('patients-error').hidden = false;
        $('patients-error').textContent = apiErrorText(err);
      }
    }

    $('search').addEventListener('input', () => { tablePage = 1; renderTable(); });
    bindPagination($('patients-pager'), {
      getPage: () => tablePage,
      setPage: (p) => { tablePage = p; renderTable(); },
      getTotalPages: () => Math.max(1, Math.ceil(filteredPatients().length / TABLE_PAGE)),
    });
    if ($('urgent-only')) {
      $('urgent-only').addEventListener('change', (e) => {
        urgentOnly = e.target.checked;
        tablePage = 1;
        renderTable();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== $('search')) { e.preventDefault(); $('search').focus(); }
    });
    $('patients-body').addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-id]');
      if (row) location.assign(link(row.dataset.id));
    });
    onNewAlert.push(load);

    load();
    setInterval(load, POLL_MS);
    window.addEventListener('storage', (e) => {
      if (e.key === 'careconnect.doctor.login' || e.key === 'careconnect.patient.login') load();
    });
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
    const READINGS_PAGE = 10;
    let readingsPage = 1;

    $('templates').innerHTML = TEMPLATES.map(([label, text], i) =>
      `<button type="button" class="tpl" data-i="${i}" title="${esc(text)}">${esc(label)}</button>`).join('');
    $('templates').onclick = (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      $('note-text').value = TEMPLATES[b.dataset.i][1];
      $('note-text').focus();
    };

    function renderBanner(d) {
      const readings = d.readings || [];
      const p = d.patient;
      const a = d.attention || attentionOf({ flag: readings[0] && readings[0].flag });
      const pr = d.profile || {};
      const latest = readings[0];
      const reasons = a.reasons || [];
      document.title = `CareConnect · ${p.name}`;
      const spo2Class = latest ? (latest.flag && latest.flag.level) || a.level || 'green' : '';
      $('banner').innerHTML = `
        <span class="avatar lg">${esc(initials(p.name))}</span>
        <div class="pb-who">
          <div class="pb-title-row"><h1>${esc(p.name)}</h1>${chip(a.level)}</div>
          <div class="pb-meta">
            ${p.age ? `<span>${esc(p.age)} years${pr.sex ? ' · ' + esc(pr.sex) : ''}</span>` : ''}
            ${pr.phone ? `<span>${icon('phone')}${esc(pr.phone)}</span>` : ''}
            ${pr.emergency_contact ? `<span>Emergency: ${esc(pr.emergency_contact)}</span>` : ''}
          </div>
        </div>
        <div class="pb-stats pb-stats-clinical">
          <div class="pb-stat">
            <span class="l">Latest SpO₂</span>
            ${latest ? `<span class="metric-primary compact"><span class="spo2-num ${spo2Class} num">${esc(latest.spo2)}</span><span class="spo2-unit">%</span></span><span class="small muted">${esc(timeAgo(latest.measured_at))}</span>` : '<span class="v num">—</span>'}
          </div>
          <div class="pb-stat"><span class="l">Usual</span><span class="v num">${a.baseline && a.baseline.usual ? esc(a.baseline.usual) + '%' : '—'}</span></div>
          <div class="pb-stat"><span class="l">Pulse</span><span class="v num">${latest ? esc(latest.pulse) : '—'}</span></div>
          <div class="pb-stat"><span class="l">Trend</span><span class="v trend-cell">${trendHtml(a.trend)}</span></div>
        </div>`;

      const whyEl = $('why');
      if (whyEl) {
        if (reasons.length) {
          whyEl.innerHTML = `<div class="why-panel"><h3 class="why-title">${a.level === 'green' ? 'Summary' : 'Why flagged'}</h3><ul class="why-list">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><p class="small muted">Screening rules only — not a diagnosis.</p></div>`;
        } else {
          whyEl.innerHTML = '<p class="small muted why-panel">Latest reading is in the normal range.</p>';
        }
      }
    }

    function renderChart(d) {
      const readings = d.readings || [];
      if (chart) chart.destroy();
      chart = UI.spo2Chart($('chart'), readings);
      const vals = readings.map((r) => r.spo2);
      $('chart-caption').textContent = vals.length
        ? `${vals.length} readings · lowest ${Math.min(...vals)}% · highest ${Math.max(...vals)}%`
        : 'No readings in this period';
    }

    function renderReadings(d) {
      const readings = d.readings || [];
      const pending = readings.filter((r) => !r.reviewed_at && r.flag.level !== 'green').length;
      $('readings-caption').textContent = pending ? `${pending} low reading${pending > 1 ? 's' : ''} not reviewed yet` : 'Everything low has been reviewed';
      $('review-all').hidden = !readings.some((r) => !r.reviewed_at);
      $('review-all').innerHTML = `${icon('check')}Mark all reviewed`;
      const totalPages = Math.max(1, Math.ceil(readings.length / READINGS_PAGE));
      if (readingsPage > totalPages) readingsPage = totalPages;
      const slice = readings.slice((readingsPage - 1) * READINGS_PAGE, readingsPage * READINGS_PAGE);
      $('readings-body').innerHTML = readings.length
        ? slice.map((r) => `
          <tr>
            <td>${esc(dateTime(r.measured_at))}<div class="small muted">${esc(timeAgo(r.measured_at))}</div></td>
            <td class="num ${valueClass(r.spo2)}">${esc(r.spo2)}%</td>
            <td class="num">${esc(r.pulse)}</td>
            <td>${chip(r.flag.level, { red: 'Low', yellow: 'Slightly low', green: 'Normal' }[r.flag.level])}</td>
            <td class="small">${esc(SOURCE_TEXT[r.source] || r.source)}</td>
            <td>${r.reviewed_at
              ? `<span class="reviewed" title="${esc(r.reviewed_by || '')} · ${esc(dateTime(r.reviewed_at))}">${icon('check')}Reviewed</span>`
              : r.flag.level === 'green' ? '<span class="small muted">Normal</span>'
              : `<button class="btn-run sm ghost-run" type="button" data-reading="${esc(r.id)}">Review</button>`}</td>
          </tr>`).join('')
        : '<tr><td colspan="6" class="empty-cell">No readings in this period.</td></tr>';
      const pager = $('readings-pager');
      if (pager) {
        pager.innerHTML = pagination({
          page: readingsPage, totalPages, totalItems: readings.length, pageSize: READINGS_PAGE, id: 'readings',
        });
      }
    }

    bindPagination($('readings-pager'), {
      getPage: () => readingsPage,
      setPage: (p) => { readingsPage = p; if (data) renderReadings(data); },
      getTotalPages: () => (data ? Math.max(1, Math.ceil(data.readings.length / READINGS_PAGE)) : 1),
    });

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
        const readings = d.readings || [];
        const ids = readings.map((r) => r.id).join(',') + '|' + days;
        const key = ids + JSON.stringify(readings.map((r) => r.reviewed_at));
        data = { ...d, readings };
        renderBanner(data);
        if (force || key !== lastKey) renderReadings(data);
        if (force || !lastKey.startsWith(ids)) renderChart(data);
        lastKey = key;
      } catch (err) {
        if (handleAuthError(err)) return;
        const msg = apiErrorText(err, { patient: true });
        if ($('banner')) $('banner').innerHTML = `<p class="error card-pad">${esc(msg)}</p>`;
        if ($('readings-body')) $('readings-body').innerHTML = '';
        if ($('chart')) $('chart').innerHTML = '';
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
