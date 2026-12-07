// Shared controls for the four workspaces. All icons have visible text labels.
(() => {
  const paths = {
    sos: 'M10.3 4.4 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.4a2 2 0 0 0-3.4 0ZM12 9v5m0 3h.01',
    add: 'M12 5v14M5 12h14',
    camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    check: 'm5 12 4 4L19 6',
    sound: 'M3 9h4l5-4v14l-5-4H3Zm13 0q3 3 0 6m3-9q6 6 0 12',
    logout: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  };
  window.addIcon = (el, name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    el.prepend(svg);
  };
  document.querySelectorAll('[data-icon]').forEach((el) => addIcon(el, el.dataset.icon));
  document.querySelectorAll('.roles').forEach((nav) => {
    for (const [url, label] of Object.entries({
      patient: 'Patient',
      hospital: 'Hospital',
      caregiver: 'Contacts',
      doctor: 'Doctor',
    })) {
      const a = document.createElement('a');
      a.href = '/' + url + '/';
      a.textContent = label;
      if (location.pathname.startsWith('/' + url + '/')) a.setAttribute('aria-current', 'page');
      nav.append(a);
    }
  });
  // Keep the safe choice focused on open. Escape and Cancel always dismiss.
  window.askField = ({ title, message, action, danger = false, value }) =>
    new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.setAttribute('aria-labelledby', 'confirmTitle');
      d.innerHTML =
        '<form method="dialog"><h2 id="confirmTitle"></h2><p></p><div class="actions"><button value="cancel" type="button" class="secondary" autofocus>Cancel</button><button value="yes"></button></div></form>';
      d.querySelector('h2').textContent = title;
      d.querySelector('p').textContent = message;
      const [cancel, ok] = d.querySelectorAll('button');
      cancel.onclick = () => d.close('cancel');
      ok.textContent = action;
      if (danger) ok.className = 'danger';
      let input;
      if (value !== undefined) {
        const label = document.createElement('label');
        label.textContent = 'Relationship';
        input = document.createElement('input');
        input.required = true;
        input.maxLength = 40;
        input.value = value;
        label.append(input);
        d.querySelector('.actions').before(label);
      }
      d.onclose = () => {
        const result = d.returnValue === 'yes' ? (input ? input.value.trim() : true) : false;
        d.remove();
        resolve(result);
      };
      document.body.append(d);
      d.showModal();
    });
})();

// Plot actual measurement times. The reading tables provide the same values as text.
window.plotOxygen = (canvas, readings, days) => {
  const end = Date.now(),
    start = end - days * 86400000;
  const data = readings
    .map((r) => ({ t: Date.parse(r.measured_at), v: Number(r.spo2), flag: r.flag?.level }))
    .filter((r) => r.t >= start && r.t <= end && Number.isFinite(r.v))
    .sort((a, b) => a.t - b.t);
  canvas.hidden = !data.length;
  if (!data.length) return false;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    scale = window.devicePixelRatio || 1;
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const low = Math.min(90, Math.floor(Math.min(...data.map((r) => r.v)) / 10) * 10);
  const x = (t) => 36 + ((t - start) / (end - start)) * (w - 46),
    y = (v) => 12 + ((100 - v) / (100 - low)) * (h - 50);
  ctx.font = '14px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#c7d0da';
  for (const v of [100, (100 + low) / 2, low]) {
    ctx.fillText(v, 0, y(v) + 5);
    ctx.beginPath();
    ctx.moveTo(36, y(v));
    ctx.lineTo(w - 10, y(v));
    ctx.stroke();
  }
  const date = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  ctx.fillText(date(start), 36, h - 4);
  ctx.textAlign = 'right';
  ctx.fillText(date(end), w - 6, h - 4);
  if (canvas.id === 'spo2-chart') {
    ctx.setLineDash([5, 5]);
    for (const [limit, color] of [
      [95, '#975000'],
      [92, '#ac142b'],
    ]) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(36, y(limit));
      ctx.lineTo(w - 10, y(limit));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  let caption = canvas.parentElement.querySelector('.plot-value');
  if (!caption) {
    caption = document.createElement('output');
    caption.className = 'plot-value';
    caption.hidden = true;
    canvas.after(caption);
  }
  caption.hidden = true;
  canvas.onpointerdown = (event) => {
    const px = event.clientX - canvas.getBoundingClientRect().left;
    const py = event.clientY - canvas.getBoundingClientRect().top;
    const distance = (r) => Math.hypot(x(r.t) - px, y(r.v) - py);
    const r = data.reduce((a, b) => (distance(a) < distance(b) ? a : b));
    caption.textContent = new Date(r.t).toLocaleString() + ' · ' + r.v + '%';
    caption.hidden = false;
  };
  ctx.beginPath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#244862';
  data.forEach((r) => ctx.lineTo(x(r.t), y(r.v)));
  ctx.stroke();
  for (const r of data) {
    ctx.fillStyle = { red: '#ac142b', yellow: '#975000' }[r.flag] || '#244862';
    ctx.beginPath();
    ctx.arc(x(r.t), y(r.v), 3.6, 0, 2 * Math.PI);
    ctx.fill();
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    'Blood oxygen over ' +
      days +
      ' days. Latest ' +
      data.at(-1).v +
      ' percent. Range ' +
      Math.min(...data.map((r) => r.v)) +
      ' to ' +
      Math.max(...data.map((r) => r.v)) +
      ' percent.',
  );
  return true;
};
