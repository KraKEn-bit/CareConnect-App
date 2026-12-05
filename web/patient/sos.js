(() => {
  if (CC.MOCK || CC.getLogin()?.user?.role !== 'patient') return;
  const $ = (id) => document.getElementById(id);
  $('support').hidden = $('emergency').hidden = false;
  const storage = 'pendingSOS.' + CC.getLogin().user.id;
  let seq = 0,
    displayed = 0;
  async function refresh() {
    const current = ++seq;
    try {
      const rows = await CC.api('GET', '/emergencies');
      if (current < displayed) return;
      displayed = current;
      const c = rows[0];
      const family = c?.family || [];
      const summary = !c
        ? ''
        : family.length
          ? 'Contacts · ' + c.seen + '/' + family.length + ' marked as seen'
          : 'No linked contacts for this alert.';
      const lines = !c
        ? []
        : [
            summary,
            ...family.map(
              (f) =>
                f.relationship +
                ' · ' +
                (f.seen ? 'Seen ' + new Date(f.seen).toLocaleString() : 'Unseen'),
            ),
          ];
      const target = $('familyStatus');
      if (target.dataset.value !== JSON.stringify(lines)) {
        target.dataset.value = JSON.stringify(lines);
        target.replaceChildren(
          ...lines.map((text) => {
            const p = document.createElement('p');
            p.textContent = text;
            return p;
          }),
        );
      }
      $('historyPanel').hidden = !c;
      $('caseEvents').replaceChildren(
        ...(c?.timeline || []).map((event) => {
          const li = document.createElement('li');
          li.textContent = new Date(event.at).toLocaleString() + ' · ' + event.detail;
          return li;
        }),
      );
      const state = c?.status || 'idle';
      const missing = c && state !== 'resolved' && !Number(c.hospitals);
      const label = c ? 'Case #' + c.id : 'Hospital response';
      const status = missing
        ? 'No hospital linked'
        : state === 'pending'
          ? c.overdue
            ? 'Awaiting hospital response'
            : 'Awaiting hospital response'
          : state === 'accepted'
            ? c.owner + ' accepted'
            : '';
      const title = status || (c ? 'Resolved by ' + c.owner : '');
      const detail = !c
        ? ''
        : missing
          ? 'Select a hospital in Emergency contacts.'
          : state === 'pending'
            ? c.hospitals + (Number(c.hospitals) === 1 ? ' hospital inbox' : ' hospital inboxes')
            : state === 'accepted'
              ? 'Dispatch unconfirmed'
              : '';
      $('emergency').dataset.state = missing ? 'offline' : state;
      for (const [id, text] of Object.entries({
        incidentLabel: label,
        caseStatus: title,
        caseInfo: detail,
      }))
        if ($(id).textContent !== text) $(id).textContent = text;
    } catch {
      if (current < displayed) return;
      displayed = current;
      $('emergency').dataset.state = 'offline';
      $('incidentLabel').textContent = 'Connection unavailable';
      $('caseStatus').textContent = 'Hospital status unknown';
      $('caseInfo').textContent = 'Retrying…';
      $('familyStatus').textContent = 'Contact updates unavailable.';
      delete $('familyStatus').dataset.value;
      $('historyPanel').hidden = true;
    }
  }
  $('sos').onclick = async () => {
    if (
      !(await askField({
        title: 'Send SOS?',
        message:
          'This posts an alert to your linked hospitals and trusted contacts. No emergency service will be called.',
        action: 'Send SOS',
        danger: true,
      }))
    )
      return;
    $('sos').disabled = true;
    $('sosFeedback').textContent = 'Sending…';
    try {
      const key =
        sessionStorage.getItem(storage) ||
        Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      sessionStorage.setItem(storage, key);
      await CC.api('POST', '/emergencies/sos', { key });
      sessionStorage.removeItem(storage);
      const text = 'SOS recorded';
      $('sosFeedback').textContent = text;
      setTimeout(() => {
        if ($('sosFeedback').textContent === text) $('sosFeedback').textContent = '';
      }, 6000);
    } catch {
      $('sosFeedback').textContent = 'SOS unconfirmed. Retry to check this request.';
    } finally {
      $('sos').disabled = false;
      refresh();
    }
  };
  window.addEventListener('reading-saved', () => {
    $('sosFeedback').textContent = '';
    refresh();
  });
  refresh();
  setInterval(refresh, 3000);
})();
