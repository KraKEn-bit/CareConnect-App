// Small UI helpers shared by the doctor dashboard and the patient app. Owner: project lead.
(function () {
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const ICONS = {
    pulse: `<path d="M3 12h4l2.5-6 4 12 2.5-6H21" ${S}/>`,
    bell: `<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" ${S}/>`,
    camera: `<path d="M4 8h3l2-3h6l2 3h3v11H4z" ${S}/><circle cx="12" cy="13" r="3.5" ${S}/>`,
    keyboard: `<rect x="3" y="6" width="18" height="12" rx="2" ${S}/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" ${S}/>`,
    check: `<path d="M5 12.5l4.5 4.5L19 7.5" ${S} stroke-width="2.4"/>`,
    down: `<path d="M12 5v14M6 13l6 6 6-6" ${S} stroke-width="2.4"/>`,
    up: `<path d="M12 19V5M6 11l6-6 6 6" ${S} stroke-width="2.4"/>`,
    flat: `<path d="M5 12h14M14 7l5 5-5 5" ${S} stroke-width="2.4"/>`,
    back: `<path d="M15 5l-7 7 7 7" ${S} stroke-width="2.4"/>`,
    send: `<path d="M4 12l16-8-6 16-2.5-6.5z" ${S}/>`,
    message: `<path d="M4 5h16v11H9l-5 4z" ${S}/>`,
    search: `<circle cx="11" cy="11" r="6.5" ${S}/><path d="M16 16l4.5 4.5" ${S}/>`,
    logout: `<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" ${S}/>`,
    phone: `<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z" ${S}/>`,
    close: `<path d="M6 6l12 12M18 6L6 18" ${S} stroke-width="2.2"/>`,
    users: `<circle cx="9" cy="8" r="3.5" ${S}/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .6 3.2 2.3 3.5 5.2" ${S}/>`,
    home: `<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" ${S}/>`,
    sparkle: `<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" ${S}/>`,
    heart: `<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" ${S}/>`,
    alert: `<path d="M12 4l9 16H3zM12 10v4M12 17h.01" ${S}/>`,
    drop: `<path d="M12 3s6 6.2 6 10.5A6 6 0 0 1 6 13.5C6 9.2 12 3 12 3z" ${S}/>`,
    clock: `<circle cx="12" cy="12" r="8.5" ${S}/><path d="M12 7.5V12l3 2" ${S}/>`,
  };
  const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const LEVEL_TEXT = { red: 'Needs attention', yellow: 'Watch', green: 'Stable' };
  const SOURCE_TEXT = { manual: 'Typed', photo: 'Photo scan', voice: 'Voice', bluetooth: 'Bluetooth', health_connect: 'Watch' };
  const COLORS = { red: '#e5484d', yellow: '#e69a0c', green: '#0f9f67' };

  function statusLabel(level, text) {
    const label = text || LEVEL_TEXT[level] || level;
    return `<span class="status-label ${esc(level)}">${esc(label)}</span>`;
  }

  function badge(levelOrVariant, text) {
    const map = { red: 'destructive', yellow: 'warning', green: 'success' };
    const variant = map[levelOrVariant] || levelOrVariant;
    return `<span class="badge badge-${esc(variant)} badge-plain">${esc(text)}</span>`;
  }

  function chip(level, text) {
    return statusLabel(level, text);
  }

  /** @param {'default'|'destructive'|'warning'|'success'} variant */
  function alert(variant, title, descHtml) {
    const body = descHtml
      ? (descHtml.trim().startsWith('<') ? descHtml : `<p class="alert-desc">${descHtml}</p>`)
      : '';
    return `<div class="alert alert-${esc(variant)}" role="alert"><p class="alert-title">${esc(title)}</p>${body}</div>`;
  }

  function pagination({ page, totalPages, totalItems, pageSize, id }) {
    if (totalPages <= 1) return '';
    const uid = id || 'pg';
    const from = (page - 1) * pageSize + 1;
    const to = Math.min(page * pageSize, totalItems);
    let btns = '';
    for (let p = 1; p <= totalPages; p++) {
      if (totalPages > 7 && Math.abs(p - page) > 2 && p !== 1 && p !== totalPages) {
        if (p === 2 || p === totalPages - 1) btns += `<span class="muted">…</span>`;
        continue;
      }
      btns += `<button type="button" class="${p === page ? 'on' : ''}" data-page="${p}" data-pager="${uid}">${p}</button>`;
    }
    return `<nav class="pagination" aria-label="Pagination" data-pager-wrap="${uid}">
      <span>Showing <b>${from}–${to}</b> of ${totalItems}</span>
      <div class="pagination-pages">
        <button type="button" data-page="${page - 1}" data-pager="${uid}" ${page <= 1 ? 'disabled' : ''}>Prev</button>
        ${btns}
        <button type="button" data-page="${page + 1}" data-pager="${uid}" ${page >= totalPages ? 'disabled' : ''}>Next</button>
      </div>
    </nav>`;
  }

  function bindPagination(container, { getPage, setPage, getTotalPages }) {
    if (!container) return;
    container.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pager]');
      if (!b || b.disabled) return;
      const p = Number(b.dataset.page);
      const max = getTotalPages();
      if (!Number.isInteger(p) || p < 1 || p > max) return;
      setPage(p);
    });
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
    t.innerHTML = `<span class="dot ${esc(level)}"></span><div><b>${esc(title)}</b><span class="small muted">${esc(text)}</span></div><button aria-label="Dismiss">×</button>`;
    t.querySelector('button').onclick = () => t.remove();
    box.append(t);
    if (timeout) setTimeout(() => t.remove(), timeout);
  }

  function brand(href = '#') {
    return `<a class="brand" href="${esc(href)}" title="CareConnect"><span class="brand-mark" style="color:#fff">${icon('pulse')}</span>CareConnect</a>`;
  }

  /** SpO2 gauge: a ring that fills from 80% to 100%, coloured by status. */
  function ring(value, level, size = 96, { label = 'SpO₂', unit = '%' } = {}) {
    const r = 45, C = 2 * Math.PI * r;
    const frac = Math.min(1, Math.max(0.03, (Number(value) - 80) / 20));
    return `<div class="ring ${esc(level)}" style="--s:${size}px;--c:${C.toFixed(1)};--o:${(C * (1 - frac)).toFixed(1)}" role="img" aria-label="${esc(label)} ${esc(value)}${esc(unit)}">
      <svg viewBox="0 0 100 100"><circle class="ring-track" cx="50" cy="50" r="${r}"/><circle class="ring-arc" cx="50" cy="50" r="${r}" transform="rotate(-90 50 50)"/></svg>
      <div class="ring-c"><span class="ring-n">${esc(value)}<small>${esc(unit)}</small></span>${label ? `<span class="ring-l">${esc(label)}</span>` : ''}</div></div>`;
  }

  /** Donut of status counts. parts = [{ v, color }] */
  function donut(parts, size = 150, centerText = '', centerLabel = '') {
    const r = 42, C = 2 * Math.PI * r;
    const total = parts.reduce((n, p) => n + p.v, 0) || 1;
    let offset = 0;
    const segs = parts.filter((p) => p.v > 0).map((p) => {
      const len = (p.v / total) * C;
      const gap = parts.filter((q) => q.v > 0).length > 1 ? 3 : 0;
      const s = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${p.color}" stroke-width="9" stroke-linecap="round"
        stroke-dasharray="${Math.max(0.1, len - gap).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" transform="rotate(-90 50 50)"/>`;
      offset += len;
      return s;
    }).join('');
    return `<div class="donut" style="--s:${size}px"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(30,64,140,.09)" stroke-width="9"/>${segs}</svg>
      <div class="ring-c"><span class="ring-n" style="font-size:${size * 0.27}px">${esc(centerText)}</span>${centerLabel ? `<span class="ring-l">${esc(centerLabel)}</span>` : ''}</div></div>`;
  }

  /**
   * Draws an SpO2 line chart as SVG inside `box` (a div), with the normal band (95–100%)
   * and the 92% line. No library needed, so it also works offline. Redraws on resize.
   * Hover (or touch) a point to see its value.
   */
  function spo2Chart(box, readings, { compact = false } = {}) {
    if (!box) return null;
    box.style.position = 'relative';
    const pts = [...readings].reverse().map((r) => ({ t: new Date(r.measured_at).getTime(), v: r.spo2 }));
    const uid = 'g' + Math.random().toString(36).slice(2, 7);
    let geo = null;
    const draw = () => {
      const W = box.clientWidth || 600;
      const H = box.clientHeight || 260;
      if (!pts.length) { box.innerHTML = '<div class="empty">No readings in this period</div>'; geo = null; return; }
      const padL = compact ? 38 : 44, padR = 14, padT = 12, padB = compact ? 24 : 30;
      if (W < padL + padR + 40 || H < padT + padB + 40) return; // not laid out yet
      const lo = Math.min(85, ...pts.map((p) => p.v - 2));
      const t0 = pts[0].t, t1 = pts[pts.length - 1].t === t0 ? t0 + 3600e3 : pts[pts.length - 1].t;
      const x = (t) => padL + ((t - t0) / (t1 - t0)) * (W - padL - padR);
      const y = (v) => padT + ((100 - v) / (100 - lo)) * (H - padT - padB);
      const color = (v) => (v < 92 ? COLORS.red : v < 95 ? COLORS.yellow : COLORS.green);
      const span = (t1 - t0) / 86400e3;
      const fmt = (t) => new Date(t).toLocaleDateString([], span > 2 ? { month: 'short', day: 'numeric' } : { hour: 'numeric' });
      const yTicks = [];
      for (let v = 100; v >= lo; v -= 5) yTicks.push(v);
      const nX = Math.max(2, Math.min(compact ? 3 : 7, Math.floor((W - padL) / 110)));
      const xTicks = Array.from({ length: nX }, (_, i) => t0 + ((t1 - t0) * i) / (nX - 1));
      const xy = pts.map((p) => [x(p.t), y(p.v)]);
      const line = xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('');
      const area = `${line}L${xy[xy.length - 1][0].toFixed(1)},${(H - padB).toFixed(1)}L${xy[0][0].toFixed(1)},${(H - padB).toFixed(1)}Z`;
      const r = compact ? 3 : pts.length > 40 ? 3 : 4.5;
      geo = { xy, pts, W };
      box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="SpO2 chart, ${pts.length} readings" style="display:block;font-family:inherit;touch-action:pan-y">
        <defs>
          <linearGradient id="${uid}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#075e5e" stop-opacity=".22"/><stop offset="1" stop-color="#075e5e" stop-opacity="0"/></linearGradient>
          <linearGradient id="${uid}l" x1="0" x2="1"><stop offset="0" stop-color="#0a7575"/><stop offset="1" stop-color="#075e5e"/></linearGradient>
        </defs>
        <rect x="${padL}" y="${y(100)}" width="${W - padL - padR}" height="${y(95) - y(100)}" fill="rgba(15,159,103,.08)" rx="6"/>
        <rect x="${padL}" y="${y(92)}" width="${W - padL - padR}" height="${H - padB - y(92)}" fill="rgba(229,72,77,.06)" rx="6"/>
        ${yTicks.map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(30,64,140,.07)"/>
          <text x="${padL - 10}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#697a99">${v}%</text>`).join('')}
        <line x1="${padL}" x2="${W - padR}" y1="${y(95)}" y2="${y(95)}" stroke="#0f9f67" stroke-opacity=".6" stroke-dasharray="4 6"/>
        <line x1="${padL}" x2="${W - padR}" y1="${y(92)}" y2="${y(92)}" stroke="#e5484d" stroke-opacity=".65" stroke-dasharray="4 6"/>
        ${xTicks.map((t, i) => `<text x="${x(t)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle'}" font-size="11" fill="#697a99">${esc(fmt(t))}</text>`).join('')}
        <path d="${area}" fill="url(#${uid}a)"/>
        <path d="${line}" fill="none" stroke="url(#${uid}l)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
        <line id="${uid}x" y1="${padT}" y2="${H - padB}" stroke="rgba(30,64,140,.3)" stroke-dasharray="3 4" visibility="hidden"/>
        ${pts.map((p, i) => `<circle cx="${xy[i][0].toFixed(1)}" cy="${xy[i][1].toFixed(1)}" r="${r}" fill="${color(p.v)}" stroke="#fff" stroke-width="2"/>`).join('')}
        <circle id="${uid}h" r="${r + 3}" fill="none" stroke="#075e5e" stroke-width="2" visibility="hidden"/>
      </svg><div class="chart-tip" id="${uid}t" hidden></div>`;
    };
    const tipFor = (clientX) => {
      if (!geo) return;
      const rect = box.getBoundingClientRect();
      const px = clientX - rect.left;
      let best = 0;
      geo.xy.forEach(([a], i) => { if (Math.abs(a - px) < Math.abs(geo.xy[best][0] - px)) best = i; });
      const [cx, cy] = geo.xy[best];
      const p = geo.pts[best];
      const h = box.querySelector(`#${uid}h`), v = box.querySelector(`#${uid}x`), tip = box.querySelector(`#${uid}t`);
      if (!h || !tip) return;
      h.setAttribute('cx', cx); h.setAttribute('cy', cy); h.setAttribute('visibility', 'visible');
      v.setAttribute('x1', cx); v.setAttribute('x2', cx); v.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `<b style="color:${p.v < 92 ? COLORS.red : p.v < 95 ? COLORS.yellow : COLORS.green}">${esc(p.v)}%</b><span class="muted">${esc(dateTime(p.t))}</span>`;
      tip.style.left = `${Math.min(Math.max(cx, 60), geo.W - 60)}px`;
      tip.style.top = `${cy}px`;
    };
    const hide = () => {
      ['h', 'x'].forEach((k) => { const el = box.querySelector(`#${uid}${k}`); if (el) el.setAttribute('visibility', 'hidden'); });
      const tip = box.querySelector(`#${uid}t`); if (tip) tip.hidden = true;
    };
    const onMove = (e) => tipFor(e.touches ? e.touches[0].clientX : e.clientX);
    box.addEventListener('mousemove', onMove);
    box.addEventListener('touchstart', onMove, { passive: true });
    box.addEventListener('touchmove', onMove, { passive: true });
    box.addEventListener('mouseleave', hide);
    box.addEventListener('touchend', hide);
    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(box);
    return {
      destroy: () => {
        ro.disconnect();
        box.removeEventListener('mousemove', onMove);
        box.removeEventListener('touchstart', onMove);
        box.removeEventListener('touchmove', onMove);
        box.removeEventListener('mouseleave', hide);
        box.removeEventListener('touchend', hide);
      },
    };
  }

  window.UI = {
    esc, icon, badge, statusLabel, chip, alert, pagination, bindPagination,
    initials, timeAgo, dateTime, timeOnly, dayLabel, trendIcon, toast, brand, ring, donut, spo2Chart,
    LEVEL_TEXT, SOURCE_TEXT, COLORS,
  };
})();
