// Small UI helpers shared by the doctor dashboard and the patient app. Owner: project lead.
(function () {
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICONS = {
    pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>',
    keyboard: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    flat: '<path d="M5 12h14M14 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    send: '<path d="M4 12l16-8-6 16-2.5-6.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    message: '<path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    logout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    phone: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  };
  const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const LEVEL_TEXT = { red: 'Needs attention', yellow: 'Watch', green: 'Stable' };
  const SOURCE_TEXT = { manual: 'Typed', photo: 'Photo scan', voice: 'Voice', bluetooth: 'Bluetooth', health_connect: 'Watch' };

  function chip(level, text) {
    return `<span class="chip ${esc(level)}">${esc(text || LEVEL_TEXT[level] || level)}</span>`;
  }

  function initials(name) {
    return String(name || '?').replace(/^Dr\.?\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  }

  function timeAgo(value) {
    const s = (Date.now() - new Date(value).getTime()) / 1000;
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    const d = Math.round(s / 86400);
    return d === 1 ? 'yesterday' : `${d} days ago`;
  }

  const dateTime = (v) => new Date(v).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const timeOnly = (v) => new Date(v).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function dayLabel(v) {
    const d = new Date(v);
    const today = new Date();
    const yest = new Date(Date.now() - 86400e3);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function trendIcon(direction) {
    return direction === 'falling' ? icon('down') : direction === 'rising' ? icon('up') : icon('flat');
  }

  function toast(title, text, level = 'red', timeout = 8000) {
    let box = document.querySelector('.toasts');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toasts';
      box.setAttribute('aria-live', 'polite');
      document.body.append(box);
    }
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<span class="dot ${esc(level)}"></span><div><b>${esc(title)}</b><span class="small">${esc(text)}</span></div><button aria-label="Dismiss">×</button>`;
    t.querySelector('button').onclick = () => t.remove();
    box.append(t);
    if (timeout) setTimeout(() => t.remove(), timeout);
  }

  function brand(href = '#') {
    return `<a class="brand" href="${esc(href)}"><span class="brand-mark" style="color:#fff">${icon('pulse')}</span>CareConnect</a>`;
  }

  /**
   * Draws an SpO2 line chart as SVG inside `box` (a div), with the normal band (95–100%)
   * and the 92% line. No library needed, so it also works offline. Redraws on resize.
   */
  function spo2Chart(box, readings, { compact = false } = {}) {
    if (!box) return null;
    const pts = [...readings].reverse().map((r) => ({ t: new Date(r.measured_at).getTime(), v: r.spo2 }));
    const draw = () => {
      const W = box.clientWidth || 600;
      const H = box.clientHeight || 260;
      if (!pts.length) { box.innerHTML = '<div class="empty">No readings in this period</div>'; return; }
      const padL = compact ? 40 : 46, padR = 12, padT = 10, padB = compact ? 22 : 30;
      if (W < padL + padR + 40 || H < padT + padB + 40) return; // not laid out yet
      const lo = Math.min(85, ...pts.map((p) => p.v - 2));
      const t0 = pts[0].t, t1 = pts[pts.length - 1].t === t0 ? t0 + 3600e3 : pts[pts.length - 1].t;
      const x = (t) => padL + ((t - t0) / (t1 - t0)) * (W - padL - padR);
      const y = (v) => padT + ((100 - v) / (100 - lo)) * (H - padT - padB);
      const color = (v) => (v < 92 ? '#c93c3c' : v < 95 ? '#b77a0e' : '#0c5a61');
      const span = (t1 - t0) / 86400e3;
      const fmt = (t) => new Date(t).toLocaleDateString([], span > 2 ? { month: 'short', day: 'numeric' } : { hour: 'numeric' });
      const yTicks = [];
      for (let v = 100; v >= lo; v -= 5) yTicks.push(v);
      const nX = Math.max(2, Math.min(compact ? 3 : 7, Math.floor((W - padL) / 110)));
      const xTicks = Array.from({ length: nX }, (_, i) => t0 + ((t1 - t0) * i) / (nX - 1));
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      const r = compact ? 2.5 : pts.length > 40 ? 3 : 4.5;
      box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="SpO2 chart, ${pts.length} readings" style="display:block;font-family:inherit">
        <rect x="${padL}" y="${y(100)}" width="${W - padL - padR}" height="${y(95) - y(100)}" fill="rgba(35,132,90,.09)"/>
        <rect x="${padL}" y="${y(92)}" width="${W - padL - padR}" height="${H - padB - y(92)}" fill="rgba(201,60,60,.05)"/>
        ${yTicks.map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#eef3f2"/>
          <text x="${padL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b8084">${v}%</text>`).join('')}
        <line x1="${padL}" x2="${W - padR}" y1="${y(95)}" y2="${y(95)}" stroke="#23845a" stroke-dasharray="5 5"/>
        <line x1="${padL}" x2="${W - padR}" y1="${y(92)}" y2="${y(92)}" stroke="#c93c3c" stroke-dasharray="5 5"/>
        ${xTicks.map((t, i) => `<text x="${x(t)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle'}" font-size="11" fill="#6b8084">${esc(fmt(t))}</text>`).join('')}
        <path d="${line}" fill="none" stroke="#0c5a61" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
        ${pts.map((p) => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${r}" fill="${color(p.v)}" stroke="#fff" stroke-width="1.5"><title>${esc(dateTime(p.t))} · SpO₂ ${p.v}%</title></circle>`).join('')}
      </svg>`;
    };
    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(box);
    return { destroy: () => ro.disconnect() };
  }

  window.UI = { esc, icon, chip, initials, timeAgo, dateTime, timeOnly, dayLabel, trendIcon, toast, brand, spo2Chart, LEVEL_TEXT, SOURCE_TEXT };
})();
