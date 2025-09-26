document.addEventListener('DOMContentLoaded', function () {

  // Use buttons to toggle between views
  document.querySelector('#inbox').addEventListener('click', () => load_mailbox('inbox'));
  document.querySelector('#sent').addEventListener('click', () => load_mailbox('sent'));
  document.querySelector('#archived').addEventListener('click', () => load_mailbox('archive'));
  document.querySelector('#compose').addEventListener('click', compose_email);
  document.querySelector('#compose-form').addEventListener('submit', send_email);

  // By default, load the inbox
  load_mailbox('inbox');
});

function show(view) {
  ['emails-view', 'compose-view', 'email-view'].forEach(id => {
    const el = document.querySelector(`#${id}`);
    if (el) el.style.display = (id === view ? 'block' : 'none');
  });
}


function setComposeFields(to, subject, body) {
  const toEl   = document.querySelector('#compose-recipients');
  const subEl  = document.querySelector('#compose-subject');
  const bodyEl = document.querySelector('#compose-body');

  if (toEl)  { toEl.value = to || ''; toEl.placeholder = 'Recipients'; }
  if (subEl) { subEl.value = subject || ''; subEl.placeholder = 'Subject'; }
  if (bodyEl){ bodyEl.value = body || ''; }
}

function compose_email(prefill = {}) {
  show('compose-view');
  setComposeFields(prefill.recipients, prefill.subject, prefill.body);
}

async function load_mailbox(mailbox) {
  show('emails-view');

  const view = document.querySelector('#emails-view');
  view.innerHTML = `
    <h3>${mailbox.charAt(0).toUpperCase() + mailbox.slice(1)}</h3>
    <div id="mail-list"></div>
  `;

  try {
    const res = await fetch(`/emails/${mailbox}`);
    if (!res.ok) throw new Error('Failed to load mailbox');
    const emails = await res.json();

    const list = view.querySelector('#mail-list');

    if (!emails.length) {
      list.innerHTML = `<p class="empty">No emails in ${mailbox}.</p>`;
      return;
    }

    emails.forEach(email => {
      list.appendChild(emailRow(email, mailbox === 'sent', mailbox));
    });
  } catch (err) {
    console.error(err);
    const list = document.querySelector('#mail-list') || view;
    list.innerHTML = `<p class="error">Could not load ${mailbox}. Try again.</p>`;
  }
}

async function send_email(evt) {
  evt.preventDefault();

  const recipients = document.querySelector('#compose-recipients').value.trim();
  const subject    = document.querySelector('#compose-subject').value.trim();
  const body       = document.querySelector('#compose-body').value;

  if (!recipients) {
    alert('Please enter at least one recipient.');
    return;
  }

  try {
    const res = await fetch('/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipients, subject, body })
    });
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || 'Failed to send email.');
      return;
    }

    
    load_mailbox('sent');
    setComposeFields('', '', '');
  } catch (err) {
    console.error(err);
    alert('Network error while sending. Try again.');
  }
}

function emailRow(email, isSent, mailbox) {
  const row = document.createElement('div');
  row.className = 'email-row';
  row.style.display = 'flex';
  row.style.justifyContent = 'space-between';
  row.style.alignItems = 'center';
  row.style.padding = '8px 12px';
  row.style.border = '1px solid #ddd';
  row.style.borderRadius = '6px';
  row.style.margin = '6px 0';
  row.style.cursor = 'pointer';

  
  row.classList.toggle('read',   !isSent && email.read);
  row.classList.toggle('unread', !isSent && !email.read);
  
  row.style.backgroundColor = (!isSent && email.read) ? '#eef2f6' : '#ffffff';

  const who = isSent ? `To: ${email.recipients.join(', ')}` : `From: ${email.sender}`;

  const left = document.createElement('div');
  left.innerHTML = `<strong>${escapeHtml(who)}</strong> — ${escapeHtml(email.subject || '(no subject)')}`;

  const right = document.createElement('div');
  right.textContent = email.timestamp;
  right.style.fontSize = '0.9rem';

  row.appendChild(left);
  row.appendChild(right);

  row.addEventListener('click', () => view_email(email.id, mailbox));

  return row;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function view_email(id, mailbox) {
  try {
    const res = await fetch(`/emails/${id}`);
    if (!res.ok) throw new Error('Failed to load email');
    const email = await res.json();

    show('email-view');
    const view = document.querySelector('#email-view');
    view.innerHTML = '';

    const header = document.createElement('div');
    header.innerHTML = `
      <div><strong>From:</strong> ${escapeHtml(email.sender)}</div>
      <div><strong>To:</strong> ${escapeHtml(email.recipients.join(', '))}</div>
      <div><strong>Subject:</strong> ${escapeHtml(email.subject || '(no subject)')}</div>
      <div><strong>Timestamp:</strong> ${escapeHtml(email.timestamp)}</div>
    `;

    const actions = document.createElement('div');
    actions.style.margin = '8px 0';
    actions.style.display = 'flex';
    actions.style.gap = '8px';

    
    const replyBtn = document.createElement('button');
    replyBtn.textContent = 'Reply';
    replyBtn.addEventListener('click', () => {
      compose_email(); 

      const raw  = (email.subject || '').trim();
      const subj = /^re\s*:/i.test(raw) ? (raw || 'Re:') : (raw ? 'Re: ' + raw : 'Re:');

      setComposeFields(email.sender, subj, quotedBody(email));

      
      console.log('reply subject set to:', subj);
    });
    actions.appendChild(replyBtn);

    
    if (mailbox !== 'sent') {
      const archBtn = document.createElement('button');
      archBtn.textContent = email.archived ? 'Unarchive' : 'Archive';
      archBtn.addEventListener('click', async () => {
        await fetch(`/emails/${email.id}`, {
          method: 'PUT',
          body: JSON.stringify({ archived: !email.archived })
        });
        load_mailbox('inbox');
      });
      actions.appendChild(archBtn);
    }

    const hr = document.createElement('hr');

    const bodyEl = document.createElement('pre');
    bodyEl.style.whiteSpace = 'pre-wrap';
    bodyEl.textContent = email.body;

    view.append(header, actions, hr, bodyEl);

    
    if (!email.read) {
      fetch(`/emails/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ read: true })
      });
    }
  } catch (err) {
    console.error(err);
    alert('Could not open the email.');
  }
}

function quotedBody(email) {
  return `On ${email.timestamp} ${email.sender} wrote:\n${email.body}\n\n`;
}
