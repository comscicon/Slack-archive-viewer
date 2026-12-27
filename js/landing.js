// The first page: get the zip from Drive, drop it here, or make a shareable link.

import { copy, h, icon } from './dom.js';
import { downloadUrl, fileUrl, parseDriveId } from './drive.js';

export function landing({ fileId, onFile, updating, onCancel }) {
  const status = h('p', { class: 'status', role: 'status' });
  const picker = h('input', { type: 'file', accept: '.zip,application/zip', class: 'sr-only', id: 'zip', onchange: () => take(picker.files[0]) });
  const remember = h('input', { type: 'checkbox', id: 'remember' });
  const drop = h('label', { class: 'drop', for: 'zip' }, picker, icon('upload', 28),
    h('b', {}, 'Drop the zip here'), h('span', {}, 'or click to choose it from your Downloads folder'));

  function take(file) {
    if (!file) return;
    status.className = 'status busy';
    status.textContent = 'Opening the archive…';
    drop.classList.add('disabled');
    onFile(file, remember.checked).catch((err) => {
      status.className = 'status error';
      status.textContent = err.message;
      drop.classList.remove('disabled');
      picker.value = '';
    });
  }

  const step = (n, title, ...body) => h('li', {}, h('span', { class: 'num' }, n), h('div', {}, h('h2', {}, title), body));
  const openStep = [
    drop,
    h('label', { class: 'check' }, remember,
      h('span', {}, 'Open it automatically next time', h('small', {}, 'Keeps a copy in this browser. Leave this off on a shared computer.'))),
    status,
  ];

  const el = h('main', { class: 'landing' },
    h('div', { class: 'card-box' },
      h('img', { src: 'favicon.svg', alt: '', width: 48, height: 48 }),
      h('h1', {}, updating ? 'Load a newer copy' : 'Community archive'),
      h('p', { class: 'lead' }, fileId
        ? 'Browse past conversations from our public channels.'
        : 'Open an archive zip, or paste a Google Drive link to make a page you can share.'),
      fileId
        ? h('ol', { class: 'steps' },
            step('1', 'Get the archive from Google Drive',
              h('a', { class: 'primary', href: downloadUrl(fileId), target: '_blank', rel: 'noopener noreferrer' }, 'Get archive from Drive'),
              h('p', { class: 'hint' }, 'Google asks you to sign in if needed. If it says you have no access, ',
                h('a', { href: fileUrl(fileId), target: '_blank', rel: 'noopener noreferrer' }, 'open the file in Drive'), ' to request it.')),
            step('2', 'Open it here', openStep))
        : [linkBuilder(), h('div', { class: 'or' }, 'or open a zip you already have'), openStep],
      updating && h('button', { class: 'secondary', onclick: onCancel }, 'Back to the archive')),
    h('p', { class: 'fine' }, 'The archive opens inside your browser. It is not uploaded anywhere.'));

  return { el, take };
}

function linkBuilder() {
  const input = h('input', { type: 'text', id: 'drive', placeholder: 'https://drive.google.com/file/d/…', autocomplete: 'off', spellcheck: 'false' });
  const out = h('div', { class: 'made', 'aria-live': 'polite' });
  const update = () => {
    const id = parseDriveId(input.value);
    if (!input.value.trim()) return out.replaceChildren();
    if (!id) return out.replaceChildren(h('p', { class: 'status error' }, 'That is not a link to a Google Drive file.'));
    const link = `${location.origin}${location.pathname}#file=${id}`;
    out.replaceChildren(
      h('code', {}, link),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => copy(link, 'Link copied') }, 'Copy link'),
        h('button', { class: 'secondary', onclick: () => location.assign(link) }, 'Open it')));
  };
  input.addEventListener('input', update);
  return h('div', { class: 'builder' }, h('label', { for: 'drive' }, 'Google Drive link to the archive zip'), input, out);
}
