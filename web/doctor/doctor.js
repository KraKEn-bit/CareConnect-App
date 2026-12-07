(function () {
  'use strict';

  const FLAG_PRIORITY = { red: 0, yellow: 1, green: 2 };
  const FLAG_LABELS = { red: 'Needs review', yellow: 'Caution', green: 'In range' };

  // --- Utilities ---

  function requireDoctorAuth() {
    const auth = CC.getLogin();
    if (!auth || !auth.token || auth.user?.role !== 'doctor') {
      location.href = 'index.html' + location.search;
      return null;
    }
    return auth;
  }

  function bindLogout() {
    const btn = document.getElementById('logout-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      CC.logout();
      location.href = 'index.html' + location.search;
    });
  }

  function formatSource(source) {
    if (!source) return '—';
    if (source === 'manual') return 'Manual';
    if (source === 'health_connect') return 'Health Connect';
    return source;
  }

  function formatRelativeTime(isoString) {
    if (!isoString) return '—';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;

    const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

    const units = [
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
      ['second', 1],
    ];

    for (const [unit, secondsInUnit] of units) {
      if (Math.abs(diffSec) >= secondsInUnit || unit === 'second') {
        return rtf.format(Math.round(diffSec / secondsInUnit), unit);
      }
    }
    return date.toLocaleString();
  }

  function formatTimestamp(isoString) {
    if (!isoString) return '—';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      hour12: false,
      minute: '2-digit',
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderFlagBadge(flagObj) {
    const level = flagObj?.level;
    if (!level) return '<span class="muted">—</span>';
    const label = FLAG_LABELS[level] || level;
    const title = flagObj?.reason ? ` title="${escapeHtml(flagObj.reason)}"` : '';
    return `<span class="flag ${escapeHtml(level)}"${title}>${escapeHtml(label)}</span>`;
  }

  // --- Commit 1: Login (index.html) ---

  function initLoginPage() {
    const form = document.getElementById('login-form');
    if (!form) return;

    const errorEl = document.getElementById('login-error');
    const submitBtn = document.getElementById('login-btn');
    const signupForm = document.getElementById('signup-form');
    const signupErrorEl = document.getElementById('signup-error');
    const signupBtn = document.getElementById('signup-btn');
    const showSignupBtn = document.getElementById('show-signup-btn');
    const showLoginBtn = document.getElementById('show-login-btn');

    if (showSignupBtn && signupForm) {
      showSignupBtn.addEventListener('click', () => {
        document.querySelector('h1').textContent = 'Create doctor account';
        form.classList.add('hidden');
        signupForm.classList.remove('hidden');
        errorEl.textContent = '';
      });
    }
    if (showLoginBtn && signupForm) {
      showLoginBtn.addEventListener('click', () => {
        document.querySelector('h1').textContent = 'Doctor sign in';
        signupForm.classList.add('hidden');
        form.classList.remove('hidden');
        signupErrorEl.textContent = '';
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.textContent = '';
      submitBtn.disabled = true;

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      try {
        const { token, user } = await CC.api('POST', '/auth/login', { email, password });
        if (!user || user.role !== 'doctor') {
          errorEl.textContent = 'This page is for doctors';
          submitBtn.disabled = false;
          return;
        }
        CC.saveLogin(token, user);
        location.href = 'patients.html' + location.search;
      } catch (err) {
        errorEl.textContent = err?.message || 'Invalid email or password';
        submitBtn.disabled = false;
      }
    });

    if (signupForm) {
      signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        signupErrorEl.textContent = '';
        if (CC.MOCK) {
          signupErrorEl.textContent = 'Sign up requires the live server (remove ?mock=1).';
          return;
        }
        signupBtn.disabled = true;

        try {
          const payload = {
            name: document.getElementById('su-name').value.trim(),
            email: document.getElementById('su-email').value.trim(),
            password: document.getElementById('su-password').value,
            role: 'doctor',
            specialty: document.getElementById('su-specialty').value.trim() || undefined,
            phone: document.getElementById('su-phone').value.trim() || undefined,
          };
          const { token, user } = await CC.api('POST', '/auth/signup', payload);
          CC.saveLogin(token, user);
          location.href = 'patients.html' + location.search;
        } catch (err) {
          signupErrorEl.textContent = err?.message || 'Could not create account';
          signupBtn.disabled = false;
        }
      });
    }
  }

  // --- Commit 2 & 4: Patient List (patients.html) ---

  function initPatientsPage() {
    const tbody = document.getElementById('patients-tbody');
    if (!tbody) return;
    if (!requireDoctorAuth()) return;
    bindLogout();

    const loadingEl = document.getElementById('loading-state');
    const emptyEl = document.getElementById('empty-state');
    const errorEl = document.getElementById('error-state');
    const tableWrap = document.getElementById('patients-table-wrap');
    const summaryEl = document.getElementById('flag-summary');

    async function loadPatients(isBackgroundRefresh = false) {
      if (!isBackgroundRefresh) {
        loadingEl.classList.remove('hidden');
        tableWrap.classList.add('hidden');
        emptyEl.classList.add('hidden');
      }
      errorEl.classList.add('hidden');

      try {
        const patients = await CC.api('GET', '/doctor/patients');
        document.getElementById('updated').textContent =
          'Updated ' + new Date().toLocaleTimeString([], { hour12: false });
        loadingEl.classList.add('hidden');

        if (!Array.isArray(patients) || patients.length === 0) {
          summaryEl.textContent = 'No current readings';
          tableWrap.classList.add('hidden');
          emptyEl.classList.remove('hidden');
          return;
        }

        // Ensure red first, then yellow, then green, then no-reading patients
        const sorted = [...patients].sort((a, b) => {
          const pa = a.flag?.level ? (FLAG_PRIORITY[a.flag.level] ?? 3) : 4;
          const pb = b.flag?.level ? (FLAG_PRIORITY[b.flag.level] ?? 3) : 4;
          return pa - pb;
        });

        let redCount = 0;
        let yellowCount = 0;
        let greenCount = 0;

        for (const p of sorted) {
          const level = p.flag?.level;
          if (level === 'red') redCount++;
          else if (level === 'yellow') yellowCount++;
          else if (level === 'green') greenCount++;
        }

        summaryEl.textContent = `Needs review ${redCount} · Caution ${yellowCount} · In range ${greenCount}`;

        tbody.innerHTML = sorted
          .map((p) => {
            const latest = p.latest;
            const spo2Text = latest?.spo2 != null ? `${latest.spo2}%` : '—';
            const pulseText = latest?.pulse != null ? latest.pulse : '—';
            const timeText = latest?.measured_at
              ? formatRelativeTime(latest.measured_at)
              : 'No readings';
            const sourceText = latest?.source ? formatSource(latest.source) : '—';

            return `
              <tr class="clickable-row" data-id="${escapeHtml(p.id)}">
                <td>${renderFlagBadge(p.flag)}</td>
                <td><a class="patient-link" href="patient.html?id=${encodeURIComponent(p.id)}${CC.MOCK ? '&amp;mock=1' : ''}">${escapeHtml(p.name)}</a></td>
                <td>${escapeHtml(p.age ?? '—')}</td>
                <td>${escapeHtml(spo2Text)}</td>
                <td>${escapeHtml(pulseText)}</td>
                <td>${escapeHtml(timeText)}</td>
                <td>${escapeHtml(sourceText)}</td>
              </tr>
            `;
          })
          .join('');

        emptyEl.classList.add('hidden');
        tableWrap.classList.remove('hidden');
      } catch (err) {
        loadingEl.classList.add('hidden');
        errorEl.textContent = err?.message || 'Failed to load patients.';
        errorEl.classList.remove('hidden');
      }
    }

    tbody.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const row = e.target.closest('tr[data-id]');
      if (!row) return;
      const params = new URLSearchParams(location.search);
      params.set('id', row.dataset.id);
      location.href = 'patient.html?' + params.toString();
    });

    loadPatients(false);
    setInterval(() => loadPatients(true), 30000);
  }

  // --- Commit 3 & 4: Patient Detail & Chart (patient.html) ---

  function initPatientDetailPage() {
    const chartCanvas = document.getElementById('spo2-chart');
    if (!chartCanvas) return;
    if (!requireDoctorAuth()) return;
    bindLogout();

    const params = new URLSearchParams(location.search);
    const patientId = params.get('id');

    const backParams = new URLSearchParams(location.search);
    backParams.delete('id');
    const backQuery = backParams.toString();
    const backLink = document.getElementById('back-link');
    backLink.href = 'patients.html' + (backQuery ? '?' + backQuery : '');

    if (!patientId) {
      location.href = backLink.href;
      return;
    }

    const titleEl = document.getElementById('patient-title');
    const summaryEl = document.getElementById('chart-summary');
    const loadingEl = document.getElementById('readings-loading');
    const emptyEl = document.getElementById('readings-empty');
    const errorEl = document.getElementById('readings-error');
    const tableWrap = document.getElementById('readings-table-wrap');
    const tbody = document.getElementById('readings-tbody');
    const rangeButtons = document.querySelectorAll('.btn-range');

    let currentDays = 30,
      series = [],
      request = 0;
    const panel = chartCanvas.closest('section');
    function renderSpo2Chart(list) {
      series = list;
      panel.hidden = !list.length;
      if (list.length) panel.hidden = !plotOxygen(chartCanvas, list, currentDays);
    }
    window.addEventListener('resize', () => renderSpo2Chart(series));

    async function loadReadings(days) {
      const ticket = ++request;
      currentDays = days;
      renderSpo2Chart([]);
      summaryEl.textContent = '';
      rangeButtons.forEach((btn) => {
        const isActive = Number(btn.dataset.days) === days;
        btn.classList.toggle('secondary', !isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });

      loadingEl.classList.remove('hidden');
      tableWrap.classList.add('hidden');
      emptyEl.classList.add('hidden');
      errorEl.classList.add('hidden');

      try {
        const { patient, readings } = await CC.api(
          'GET',
          `/doctor/patients/${encodeURIComponent(patientId)}/readings?days=${days}`,
        );

        if (ticket !== request) return;
        if (patient?.name) {
          titleEl.textContent = patient.age ? `${patient.name} (${patient.age}y)` : patient.name;
        }

        const list = Array.isArray(readings) ? readings : [];
        loadingEl.classList.add('hidden');
        summaryEl.textContent = list.length
          ? 'Latest · ' +
            list[0].spo2 +
            '% SpO₂ · ' +
            (list[0].pulse ?? '—') +
            ' bpm · ' +
            formatTimestamp(list[0].measured_at)
          : '';

        if (list.length === 0) {
          renderSpo2Chart([]);
          emptyEl.classList.remove('hidden');
          return;
        }

        renderSpo2Chart(list);

        tbody.innerHTML = list
          .map((r) => {
            const timeLabel = formatTimestamp(r.measured_at);
            return `
              <tr>
                <td>${renderFlagBadge(r.flag)}</td>
                <td><strong>${escapeHtml(r.spo2)}%</strong></td>
                <td>${escapeHtml(r.pulse ?? '—')}</td>
                <td>${escapeHtml(timeLabel)}</td>
                <td>${escapeHtml(formatSource(r.source))}</td>
              </tr>
            `;
          })
          .join('');

        tableWrap.classList.remove('hidden');
      } catch (err) {
        if (ticket !== request) return;
        loadingEl.classList.add('hidden');
        errorEl.textContent = err?.message || 'Failed to load patient readings.';
        errorEl.classList.remove('hidden');
      }
    }

    rangeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const days = Number(btn.dataset.days);
        if (days !== currentDays) loadReadings(days);
      });
    });

    loadReadings(30);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLoginPage();
    initPatientsPage();
    initPatientDetailPage();
  });
})();
