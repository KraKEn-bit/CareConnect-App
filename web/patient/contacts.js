(() => {
  if (CC.MOCK || CC.getLogin()?.user?.role !== 'patient') return;
  const $ = (id) => document.getElementById(id);
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (tag === 'button') el.className = 'secondary';
    parent.append(el);
    return el;
  }
  let retry;
  async function load() {
    clearTimeout(retry);
    try {
      const data = await CC.api('GET', '/contacts');
      if(!Array.isArray(data.hospitals)||!Array.isArray(data.caregivers))throw Error('Check patient sign-in.');
      if($('contactMessage').dataset.failed){$('contactMessage').textContent='';delete $('contactMessage').dataset.failed;}
      $('hospitalList').replaceChildren();
      for (const h of data.hospitals) {
        const label = add($('hospitalList'), 'label', '');
        const input = add(label, 'input', '');
        input.type = 'checkbox';
        input.value = h.id;
        input.checked = h.selected;
        label.append(h.name);
      }
      $('links').replaceChildren();
      for (const c of data.caregivers) {
        const row = add(
          $('links'),
          'p',
          c.relationship + ' · ' + c.email + (c.status==='pending'?' · Invited':''),
        );
        const actions = add(row, 'span', '');
        actions.className = 'inline';
        add(actions, 'button', 'Edit relationship').onclick = async () => {
          const relationship = await askField({
            title: 'Edit relationship',
            message: c.relationship,
            action: 'Save',
            value: c.relationship,
          });
          if (relationship) save({ action: 'relationship', id: c.id, relationship });
        };
        add(actions, 'button', 'Remove').onclick = async () => {
          if (
            await askField({
              title: 'Remove ' + c.relationship + '?',
              message: 'This person will lose access to your alerts.',
              action: 'Remove',
              danger: true,
            })
          )
            save({ action: 'remove', id: c.id });
        };
      }
      $('contactCount').textContent =
        data.hospitals.filter((h) => h.selected).length +
        ' hospitals selected · ' +
        data.caregivers.filter((c) => c.status === 'active').length +
        ' active caregivers';
      $('routingWarning').textContent = data.hospitals.some((h) => h.selected)
        ? ''
        : 'No hospital selected. Check Emergency contacts.';
      $('saveHospitals').disabled = false;
      $('contactCount').classList.toggle('red', !data.hospitals.some((h) => h.selected));
    } catch (err) {
      $('routingWarning').textContent = 'Recipients unconfirmed · Check emergency contacts';
      $('saveHospitals').disabled=true;
      $('contactMessage').dataset.failed='1';
      retry=setTimeout(load,15000);
      $('contactMessage').textContent = err.message;
    }
  }
  async function save(body) {
    try {
      await CC.api('POST', '/contacts', body);
      $('contactMessage').textContent =
        body.action === 'invite'
          ? 'Invitation posted. The caregiver must accept it in their dashboard.'
          : 'Contacts updated.';
      if (body.action === 'invite') {
        $('careEmail').value = '';
        $('relationship').value = '';
      }
      await load();
    } catch (err) {
      $('contactMessage').textContent = err.message;
    }
  }
  $('saveHospitals').onclick = async () => {
    const ids = [...$('hospitalList').querySelectorAll('input:checked')].map((i) =>
      Number(i.value),
    );
    if (
      await askField({
        title: ids.length ? 'Update hospitals?' : 'Remove all hospitals?',
        message: ids.length
          ? 'Selected hospitals will see your open and future cases. Removed hospitals lose access.'
          : 'No hospital will receive your alerts.',
        action: 'Save selection',
        danger: !ids.length,
      })
    )
      save({ action: 'hospitals', ids });
  };
  $('inviteCare').onclick = () =>
    save({
      action: 'invite',
      email: $('careEmail').value,
      relationship: $('relationship').value.trim() || 'Trusted contact',
    });
  $('reloadContacts').onclick = load;
  load();
})();
