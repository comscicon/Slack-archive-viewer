import { copy, h, icon, openDialog, openMenu, tabs, toast } from './dom.js';
import { MessageList } from './list.js';
import { MessageView } from './messages.js';
import { landing } from './landing.js';
import { buildIndex } from './search.js';
import { directoriesPage, fileList, filesIn, filesPage, isoDay, memberList, pinList, pinsIn, searchPage, searchTips, threadsPage, TIPS } from './pages.js';
import { forget, loadSaved, save } from './store.js';
import { ago, dayKey, longDate, olderThanMonths } from './dates.js';
import { COLORS, pref, setPref } from './prefs.js';
import { setupHover } from './hover.js';

const root = document.getElementById('root');
const params = () => new URLSearchParams(location.hash.slice(1));
const fileId = () => params().get('file') || '';

let archive, view, index, list, page;
let currentChannel = null;
let currentTab = '';
let recentChannels = [];
let recentSearches = [];
const STALE_MONTHS = 2;
let ui = {};

const phone = matchMedia('(max-width: 767px)');

/* ---------- loading ---------- */

function parse(buffer) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.archive);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('This archive could not be read.'));
    };
    worker.postMessage(buffer, [buffer]);
  });
}

async function openFile(file, remember) {
  const loaded = await parse(await file.arrayBuffer());
  if (remember) {
    await save(fileId(), file).catch(() => toast('This browser would not keep a copy'));
  }
  start(loaded);
}

function showLanding(updating = false) {
  document.title = 'Community archive';
  page = landing({ fileId: fileId(), onFile: openFile, updating, onCancel: () => start(archive) });
  root.replaceChildren(page.el);
}

async function boot() {
  const saved = await loadSaved(fileId());
  if (saved) {
    root.replaceChildren(h('main', { class: 'landing' }, h('p', { class: 'status busy' }, 'Opening the archive…')));
    try {
      return await openFile(saved, false);
    } catch {
      await forget(fileId()).catch(() => {});
    }
  }
  showLanding();
}

// Dropping a zip works anywhere on the page.
for (const type of ['dragover', 'dragleave', 'drop']) {
  addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    document.body.classList.toggle('dragging', type === 'dragover');
    if (type !== 'drop') return;
    const file = e.dataTransfer.files[0];
    if (!page) showLanding(true);
    page.take(file);
  });
}

/* ---------- routes ---------- */

function hashFor(route) {
  const p = new URLSearchParams();
  if (fileId()) p.set('file', fileId());
  for (const [k, v] of Object.entries(route)) if (v) p.set(k, v);
  return `#${p}`;
}

function go(route, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState']({}, '', hashFor(route));
  applyRoute();
}

let openedFile;
addEventListener('popstate', () => {
  if (fileId() !== openedFile) location.reload();
  else if (!page) applyRoute();
});

function applyRoute() {
  const p = params();
  document.body.classList.remove('nav-open', 'searching');
  hideSuggestions();
  const show = (name, title, nodes) => {
    document.title = `${title} - ${archive.name}`;
    closeSide();
    markActive(name, null);
    ui.main.replaceChildren(...nodes);
  };
  switch (p.get('v')) {
    case 'search': {
      const query = p.get('q') || '';
      ui.search.value = query;
      if (query) recentSearches = [query, ...recentSearches.filter((q) => q !== query)].slice(0, 5);
      index ||= buildIndex(archive);
      return show('search', 'Search', searchPage(app, index, query, p.get('t') || ''));
    }
    case 'threads': return show('threads', 'Threads', threadsPage(app));
    case 'files': return show('files', 'Files', filesPage(app));
    case 'people':
    case 'channels': return show('directories', 'Directories', directoriesPage(app, p.get('v')));
    default:
  }

  if (phone.matches && !p.get('c')) {
    // On a phone, Home is the channel list by itself.
    show('home', 'Home', []);
    currentChannel = null;
    return document.body.classList.add('nav-open');
  }
  const wanted = archive.channels.find((c) => c.id === p.get('c'));
  const channel = wanted || archive.channels.find((c) => c.name === 'general') || archive.channels[0];
  if (!channel) return show('home', 'Home', [h('div', { class: 'empty' }, h('h2', {}, 'This archive has no channels.'))]);
  showChannel(channel, wanted && p.get('ts'), wanted && p.get('thread'), wanted && p.get('t'));
}
phone.addEventListener('change', () => archive && !page && applyRoute());

const route = {
  message: (channel, msg) => ({ c: channel.id, ts: msg.ts, thread: msg.thread }),
};

const actions = {
  href: (channel, msg) => hashFor(route.message(channel, msg)),
  openChannel: (channel) => go({ c: channel.id }),
  openMessage: (channel, msg) => go(route.message(channel, msg)),
  openThread: (channel, thread) => showThread(channel, thread),
  openUser: (id) => showUser(id),
  copyLink: (channel, msg) => copy(`${location.origin}${location.pathname}${actions.href(channel, msg)}`, 'Link copied'),
};

/** What the full-width views need from here. */
const app = { get archive() { return archive; }, get view() { return view; }, actions, go, showUser: (id) => showUser(id), pageHead: (title) => h('header', { class: 'main-head' }, backToHome(), h('h1', { class: 'title' }, title)) };

/* ---------- frame ---------- */

function start(loaded) {
  archive = loaded;
  view = new MessageView(archive, actions);
  index = null;
  currentChannel = null;
  recentChannels = [];
  recentSearches = [];
  page = null;
  openedFile = fileId();

  const active = archive.channels.filter((c) => !c.archived);
  const old = archive.channels.filter((c) => c.archived);

  ui = {
    search: h('input', {
      type: 'text', id: 'search', class: 'search-input', placeholder: `Search ${archive.name}`, autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'suggestions', 'aria-label': `Search ${archive.name}`,
      oninput: suggest, onfocus: suggest, onkeydown: searchKeys,
    }),
    suggestions: h('div', { class: 'suggestions', id: 'suggestions', role: 'listbox', hidden: true }),
    sidebar: h('nav', { class: 'sidebar', 'aria-label': 'Channels' },
      h('div', { class: 'sidebar-head' },
        h('button', { class: 'workspace', onclick: (e) => workspaceMenu(e.currentTarget) }, h('span', {}, archive.name), icon('down', 16)),
        h('button', { class: 'side-tool', tip: 'Preferences', 'aria-label': 'Preferences', onclick: showPreferences }, icon('gear', 18))),
      h('div', { class: 'sidebar-scroll' },
        h('div', { class: 'section' },
          navLink('threads', 'thread', 'Threads', { v: 'threads' }),
          navLink('directories', 'directory', 'Directories', { v: 'people' })),
        section('Channels', active, true),
        old.length > 0 && section('Archived channels', old, false)),
      resizer('sidebar', 'Resize the sidebar', 180, 420, 1)),
    main: h('main', { class: 'main' }),
    side: h('aside', { class: 'side', hidden: true }),
    rail: h('nav', { class: 'rail', 'aria-label': 'Views' },
      h('button', { class: 'tile', tip: archive.name, 'aria-label': `${archive.name} menu`, onclick: (e) => workspaceMenu(e.currentTarget) }, archive.name[0].toUpperCase()),
      railButton('home', 'home', 'Home', () => go(currentChannel && !phone.matches ? { c: currentChannel.id } : {})),
      railButton('threads', 'thread', 'Threads', () => go({ v: 'threads' }), 'phone-only'),
      filesIn(archive.channels).length > 0 && railButton('files', 'files', 'Files', () => go({ v: 'files' })),
      railButton('directories', 'directory', 'Directories', () => go({ v: 'people' }), 'phone-only')),
  };

  root.replaceChildren(
    h('div', { class: 'app' },
      exportBanner() || h('div'),
      h('header', { class: 'topbar' },
        h('div', { class: 'history' },
          h('button', { tip: 'Back', 'aria-label': 'Back', onclick: () => history.back() }, icon('back', 18)),
          h('button', { tip: 'Forward', 'aria-label': 'Forward', onclick: () => history.forward() }, icon('forward', 18)),
          h('button', { tip: 'History', 'aria-label': 'History', onclick: (e) => historyMenu(e.currentTarget) }, icon('clock', 18))),
        h('button', { class: 'phone-workspace', onclick: (e) => workspaceMenu(e.currentTarget) }, h('span', { class: 'tile' }, archive.name[0].toUpperCase()), h('span', {}, archive.name)),
        h('div', { class: 'search' }, icon('search', 16), ui.search, ui.suggestions),
        h('div', { class: 'topbar-end' }, h('button', { tip: 'Help', 'aria-label': 'Help', onclick: showHelp }, icon('help', 18)))),
      ui.rail,
      h('div', { class: 'frame' }, ui.sidebar, ui.main, ui.side)),
  );

  applyRoute();
  if (archive.skippedFiles) toast(`${archive.skippedFiles} damaged file${archive.skippedFiles === 1 ? ' was' : 's were'} skipped`);
}

/** Says how old the export is, and what to do about an old one. */
function exportBanner() {
  const now = Date.now() / 1000;
  const known = archive.exported > 0;
  // Without an export date, the newest message is the best evidence of age.
  const when = Math.min(known ? archive.exported : archive.newest, now);
  if (!when) return null;
  const age = dayKey(when) === dayKey(now) ? 'today' : now - when < 86400 ? 'yesterday' : ago(when);
  const text = known
    ? `This archive was exported on ${longDate(when)} (${age}).`
    : `This archive does not say when it was exported. Its newest message is from ${longDate(when)} (${age}).`;
  if (!olderThanMonths(when, STALE_MONTHS)) return h('div', { class: 'banner' }, h('span', {}, text));
  return h('div', { class: 'banner stale', role: 'status' },
    h('span', {}, h('b', {}, text), ' Newer messages are missing. Please ask an admin to make a new export.'),
    h('button', { onclick: () => showLanding(true) }, 'Load a newer copy'));
}

function railButton(name, iconName, label, run, cls = '') {
  return h('button', { class: `rail-btn ${cls}`, data: { view: name }, onclick: run }, h('span', {}, icon(iconName)), label);
}

const navLink = (name, iconName, label, to) =>
  h('button', { class: 'channel nav-link', data: { view: name }, onclick: () => go(to) }, icon(iconName, 16), h('span', {}, label));

function section(title, channels, open) {
  return h('details', { class: 'section', open },
    h('summary', {}, icon('down', 14), title),
    channels.map((c) =>
      h('button', { class: 'channel', data: { id: c.id }, onclick: () => actions.openChannel(c) },
        icon(c.archived ? 'archive' : 'hash', 16), h('span', {}, c.name))));
}

function markActive(viewName, channel) {
  document.body.dataset.view = channel ? 'channel' : viewName;
  for (const b of ui.rail.querySelectorAll('.rail-btn')) b.classList.toggle('active', b.dataset.view === viewName);
  for (const b of ui.sidebar.querySelectorAll('.channel')) {
    const on = channel ? b.dataset.id === channel.id : b.dataset.view === viewName;
    b.classList.toggle('active', on);
    if (on) {
      b.setAttribute('aria-current', 'page');
      if (b.closest('details')) b.closest('details').open = true;
      b.scrollIntoView({ block: 'nearest' });
    } else b.removeAttribute('aria-current');
  }
}

/** A draggable edge. Arrow keys work too. `sign` is 1 if dragging right makes the panel wider. */
function resizer(name, label, min, max, sign) {
  const set = (width, keep) => setPref(name, Math.round(Math.max(min, Math.min(max, width))), keep);
  const el = h('div', { class: `resizer ${name}-edge`, role: 'separator', 'aria-orientation': 'vertical', 'aria-label': label, tabindex: '0',
    onpointerdown: (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const [x, width] = [e.clientX, pref(name)];
      const move = (ev) => set(width + (ev.clientX - x) * sign, false);
      el.addEventListener('pointermove', move);
      el.addEventListener('lostpointercapture', () => {
        el.removeEventListener('pointermove', move);
        set(pref(name), true);
      }, { once: true });
    },
    onkeydown: (e) => {
      const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
      if (step) set(pref(name) + step * sign, true);
    } });
  return el;
}

async function workspaceMenu(anchor) {
  const saved = await loadSaved(fileId());
  openMenu(anchor, [
    { label: 'Load a newer copy', note: archive.newest ? `This one ends ${longDate(archive.newest)}` : '', icon: 'refresh', run: () => showLanding(true) },
    fileId() && { label: 'Copy link to this archive', icon: 'link', run: () => copy(`${location.origin}${location.pathname}#file=${fileId()}`, 'Link copied') },
    { label: 'Preferences', icon: 'gear', run: showPreferences },
    { label: 'Keyboard shortcuts', icon: 'help', run: showHelp },
    saved && { label: 'Remove the copy from this browser', icon: 'trash', run: async () => {
      await forget(fileId());
      toast('Copy removed from this browser');
    } },
  ]);
}

function historyMenu(anchor) {
  openMenu(anchor, [h('div', { class: 'menu-title' }, 'Recent'),
    ...(recentChannels.length ? recentChannels.map((c) => ({ label: c.name, icon: c.archived ? 'archive' : 'hash', run: () => actions.openChannel(c) }))
      : [h('div', { class: 'menu-title muted' }, 'Channels you open will be listed here.')])]);
}

function showPreferences() {
  const group = (title, name, options, content) => h('fieldset', { class: `choices ${name}-choices` }, h('legend', {}, title),
    options.map(([id, label]) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name, value: id, checked: pref(name) === id, onchange: () => setPref(name, id) }), content(id), label)));
  openDialog('Preferences', h('div', { class: 'dialog-body' },
    group('Color mode', 'mode', [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']], (id) => id !== 'system' && icon(id === 'dark' ? 'moon' : 'sun', 18)),
    group('Theme', 'color', COLORS, (id) => h('span', { class: `swatch sw-${id}` }))));
}

function showHelp() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const rows = [[`${mod} K`, 'Search, or jump to a channel'], [`${mod} F`, 'Search this channel'], ['Alt ↑ ↓', 'Previous or next channel'], [`${mod} Shift D`, 'Show or hide the sidebar'], [`${mod} .`, 'Close the right panel'], ['Esc', 'Close a menu or panel'], [`${mod} /`, 'Show this list']];
  const list = (items) => h('dl', { class: 'keys' }, items.map(([k, v]) => h('div', {}, h('dt', {}, v), h('dd', {}, h('kbd', {}, k)))));
  openDialog('Keyboard shortcuts', h('div', { class: 'dialog-body' }, list(rows), h('h3', {}, 'Search filters'), list(TIPS)));
}

const backToHome = () => h('button', { class: 'nav-toggle', 'aria-label': 'Back to channels', onclick: () => go({}) }, icon('back', 20));

/* ---------- channel ---------- */

function showChannel(channel, ts, thread, tab = '') {
  document.title = `${channel.name} - ${archive.name}`;
  if (channel !== currentChannel || tab !== currentTab || !ui.main.querySelector('.channel-head')) {
    currentChannel = channel;
    currentTab = tab;
    recentChannels = [channel, ...recentChannels.filter((c) => c !== channel)].slice(0, 12);
    closeSide();
    renderChannel(channel, tab);
    if (!ts && list) list.toEnd();
  }
  markActive('home', channel);
  if (ts && list) {
    const at = channel.messages.findIndex((m) => m.ts === ts);
    const anchor = at >= 0 ? at : channel.messages.findIndex((m) => m.ts === thread);
    list.toIndex(anchor, { highlight: true });
    if (at < 0 && anchor < 0) toast('That message is not in this archive');
  }
  if (thread) showThread(channel, thread, ts);
  else if (ts) closeSide();
}

function renderChannel(channel, tab) {
  const files = filesIn([channel]);
  const pins = pinsIn(channel);
  const { bar, panel } = tabs([
    { id: '', label: 'Messages', icon: 'thread', render: () => {
      list = new MessageList({
        items: channel.messages,
        render: (msg, prev) => view.message(channel, msg, { prev }),
        intro: () => channelIntro(channel),
        onDate: (anchor) => dateMenu(anchor),
      });
      return [list.el, h('footer', { class: 'read-only' }, channel.archived ? 'This channel was archived in Slack. ' : 'This is a read-only archive. ',
        channel.newest ? `Its last message is from ${longDate(channel.newest)}.` : 'It has no messages.')];
    } },
    files.length > 0 && { id: 'files', label: 'Files', icon: 'files', render: () => ((list = null), h('div', { class: 'scroller page' }, fileList(app, files))) },
    pins.length > 0 && { id: 'pins', label: 'Pins', icon: 'pin', render: () => ((list = null), h('div', { class: 'scroller page' }, pinList(app, channel))) },
  ].filter(Boolean), tab, { onPick: (id) => go({ c: channel.id, t: id }) });

  const members = channel.members > 0 && `${channel.members.toLocaleString()} ${channel.members === 1 ? 'member' : 'members'}`;
  ui.main.replaceChildren(
    h('header', { class: 'main-head channel-head' },
      backToHome(),
      h('button', { class: 'title', tip: 'Get channel details', onclick: () => showDetails(channel) },
        icon(channel.archived ? 'archive' : 'hash', 18), h('span', {}, channel.name), icon('down', 14), members && h('small', { class: 'phone-only' }, members)),
      channel.topic && h('div', { class: 'topic', tip: view.preview({ text: channel.topic }, 1000) }, view.inlineText(channel.topic)),
      h('div', { class: 'spacer' }),
      members && h('button', { class: 'tool members', tip: 'View all members', 'aria-label': members, onclick: () => showDetails(channel, 'members') }, icon('person', 18), String(channel.members)),
      h('button', { class: 'tool phone-only', 'aria-label': 'Search this channel', onclick: () => searchIn(channel) }, icon('search', 20)),
      h('button', { class: 'tool', tip: 'More actions', 'aria-label': 'More channel actions', onclick: (e) => channelMenu(e.currentTarget, channel) }, icon('dots', 20))),
    bar, panel);
}

function channelMenu(anchor, channel) {
  openMenu(anchor, [
    { label: 'Open channel details', icon: 'hash', run: () => showDetails(channel) },
    { label: 'Search in channel', icon: 'search', run: () => searchIn(channel) },
    list && { label: 'Jump to a date', icon: 'calendar', run: () => dateMenu(anchor, 'right') },
    { label: 'Copy link to channel', icon: 'link', run: () => copy(`${location.origin}${location.pathname}${hashFor({ c: channel.id })}`, 'Link copied') },
  ], { align: 'right' });
}

function searchIn(channel) {
  document.body.classList.add('searching');
  ui.search.value = `in:#${channel.name} `;
  ui.search.focus();
  suggest();
}

function channelIntro(channel) {
  return h('div', { class: 'intro' },
    h('h2', {}, icon('hash', 28), channel.name),
    h('p', {}, 'This is the start of ', h('b', {}, `#${channel.name}`), ' in this archive.',
      channel.created > 1 && ` The channel was created on ${longDate(channel.created)}.`),
    channel.purpose && h('p', {}, view.inlineText(channel.purpose)));
}

function dateMenu(anchor, align = 'center') {
  const at = (d) => d.getTime() / 1000;
  const newest = new Date((currentChannel.newest || Date.now() / 1000) * 1000);
  const start = (days) => new Date(newest.getFullYear(), newest.getMonth(), newest.getDate() - days);
  const first = currentChannel.messages[0];
  const input = h('input', { type: 'date', 'aria-label': 'Date', min: first ? isoDay(new Date(first.ts * 1000)) : null, max: isoDay(newest) });
  const jump = () => {
    if (!input.value) return;
    const [y, m, d] = input.value.split('-').map(Number);
    close();
    list.toTime(at(new Date(y, m - 1, d)));
  };
  const close = openMenu(anchor, [
    { label: 'Most recent', run: () => list.toEnd() },
    { label: 'A week earlier', run: () => list.toTime(at(start(7))) },
    { label: 'A month earlier', run: () => list.toTime(at(start(30))) },
    { label: 'The very beginning', run: () => list.toStart() },
    h('div', { class: 'menu-date' }, h('span', {}, 'Jump to a date'), h('div', {}, input, h('button', { class: 'secondary', onclick: jump }, 'Go'))),
  ], { align });
  input.addEventListener('keydown', (e) => e.key === 'Enter' && jump());
}

/* ---------- right side ---------- */

function openSide(title, sub, ...body) {
  ui.side.replaceChildren(
    resizer('side', 'Resize the right panel', 300, 700, -1),
    h('header', { class: 'side-head' }, h('div', {}, h('h2', {}, title), sub),
      h('button', { class: 'tool', tip: 'Close', 'aria-label': 'Close', onclick: closeSide }, icon('close', 20))),
    h('div', { class: 'side-body', tabindex: '0' }, body));
  ui.side.hidden = false;
}

function closeSide() {
  ui.side.hidden = true;
  ui.side.replaceChildren();
}

function showThread(channel, thread, highlight) {
  const parent = view.find(channel, thread);
  const replies = (Object.hasOwn(channel.threads, thread) && channel.threads[thread]) || [];
  openSide('Thread', h('button', { class: 'side-sub', tip: 'View in channel', onclick: () => actions.openMessage(channel, parent || replies[0]) }, `#${channel.name}`),
    parent ? view.message(channel, parent, { inThread: true }) : h('p', { class: 'missing' }, 'The first message of this thread is older than this archive.'),
    h('div', { class: 'reply-line' }, h('span', {}, `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`)),
    replies.map((m, i) => view.message(channel, m, { inThread: true, prev: replies[i - 1] })));
  const target = highlight && highlight !== thread && ui.side.querySelector(`[data-ts="${CSS.escape(highlight)}"]`);
  if (target) {
    target.scrollIntoView({ block: 'center' });
    target.classList.add('flash');
  }
}

const findMessages = (user) => h('button', { class: 'secondary', onclick: () => go({ v: 'search', q: `from:@${user.handle}` }) }, icon('search', 16), 'Find their messages');

function showUser(id) {
  const user = archive.users[id];
  if (!user) return;
  openSide('Profile', '',
    h('div', { class: 'profile' },
      view.avatar(user, 192),
      h('h3', {}, user.name, user.bot && h('span', { class: 'badge' }, 'APP')),
      user.real && user.real !== user.name && h('p', {}, user.real),
      user.title && h('p', {}, user.title),
      user.deleted && h('p', { class: 'muted' }, 'Deactivated account'),
      findMessages(user)));
}

setupHover((id, hide) => {
  const user = archive?.users[id];
  return user && [
    h('div', { class: 'hover-top' }, view.avatar(user, 72),
      h('div', {}, h('b', {}, user.name, user.bot && h('span', { class: 'badge' }, 'APP')), user.real !== user.name && h('p', {}, user.real), user.title && h('p', { class: 'muted' }, user.title))),
    h('button', { class: 'secondary', onclick: () => (hide(), showUser(id)) }, 'View full profile'),
  ];
});

function showDetails(channel, tab = 'about') {
  const row = (label, value) => value && h('div', { class: 'about-row' }, h('b', {}, label), h('div', {}, value));
  const known = channel.memberIds.length > 0;
  const people = (known ? channel.memberIds : [...new Set([...channel.messages, ...Object.values(channel.threads).flat()].map((m) => m.user))])
    .map((id) => archive.users[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const { bar, panel } = tabs([
    { id: 'about', label: 'About', render: () => h('div', { class: 'about' },
      row('Topic', channel.topic && view.inlineText(channel.topic)),
      row('Description', channel.purpose && view.inlineText(channel.purpose)),
      row('Created', channel.created > 1 && longDate(channel.created)),
      row('In this archive', `${channel.count.toLocaleString()} messages${channel.messages.length ? `, starting ${longDate(channel.messages[0].ts)}` : ''}`)) },
    { id: 'members', label: 'Members', count: channel.members || people.length, render: () => [
      !known && h('p', { class: 'page-note' }, 'This archive has no member list, so these are the people who posted here.'),
      memberList(app, people, (id) => (close(), showUser(id)))] },
  ], tab);
  const close = openDialog(h('span', { class: 'dialog-title' }, icon(channel.archived ? 'archive' : 'hash', 22), channel.name), [bar, h('div', { class: 'dialog-body' }, panel)], { cls: 'details' });
}

/* ---------- search ---------- */

function suggest() {
  const text = ui.search.value.trim().toLowerCase();
  const items = [];
  const add = (content, run) => items.push(h('button', { class: 'suggestion', role: 'option', id: `s${items.length}`, tabindex: '-1', onclick: () => (hideSuggestions(), ui.search.blur(), run()) }, content));
  if (text) {
    add([icon('search', 16), h('span', {}, 'Search messages for ', h('b', {}, ui.search.value.trim()))], () => go({ v: 'search', q: ui.search.value.trim() }));
    const bare = text.replace(/^(in:|from:)?[#@]?/, '');
    const starts = (s) => s.toLowerCase().startsWith(bare) ? 0 : s.toLowerCase().includes(bare) ? 1 : 2;
    if (bare && !text.startsWith('from:')) {
      archive.channels.filter((c) => starts(c.name) < 2).sort((a, b) => starts(a.name) - starts(b.name)).slice(0, 5)
        .forEach((c) => add([icon(c.archived ? 'archive' : 'hash', 16), h('span', {}, c.name)], () => {
          ui.search.value = '';
          actions.openChannel(c);
        }));
    }
    if (bare && !text.startsWith('in:')) {
      const rank = (u) => Math.min(starts(u.name), starts(u.real), starts(u.handle));
      Object.values(archive.users).filter((u) => rank(u) < 2).sort((a, b) => rank(a) - rank(b)).slice(0, 5)
        .forEach((u) => add([view.avatar(u, 20), h('span', {}, u.name, u.real && u.real !== u.name && h('small', {}, u.real))], () => {
          go({ v: 'search', q: `from:@${u.handle}` });
        }));
    }
  }
  if (!text) {
    for (const q of recentSearches) add([icon('clock', 16), h('span', {}, q)], () => go({ v: 'search', q }));
  }
  ui.suggestions.replaceChildren(...items, ...(text ? [] : [searchTips()]));
  ui.suggestions.hidden = false;
  ui.search.setAttribute('aria-expanded', 'true');
  pick(text ? 0 : -1);
}

function pick(i) {
  const all = [...ui.suggestions.querySelectorAll('.suggestion')];
  all.forEach((el, n) => el.setAttribute('aria-selected', String(n === i)));
  if (all[i]) ui.search.setAttribute('aria-activedescendant', all[i].id);
  else ui.search.removeAttribute('aria-activedescendant');
}

function hideSuggestions() {
  ui.suggestions.hidden = true;
  ui.search.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('searching');
}

function searchKeys(e) {
  const all = [...ui.suggestions.querySelectorAll('.suggestion')];
  const now = all.findIndex((el) => el.getAttribute('aria-selected') === 'true');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (all.length) pick((Math.max(now, e.key === 'ArrowUp' ? 0 : -1) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length);
  } else if (e.key === 'Enter') {
    if (all[now]) all[now].click();
  } else if (e.key === 'Escape') {
    hideSuggestions();
    ui.search.blur();
  }
}

document.addEventListener('pointerdown', (e) => {
  if (ui.suggestions && !e.target.closest('.search')) hideSuggestions();
});

/* ---------- keyboard ---------- */

addEventListener('keydown', (e) => {
  if (page || !archive || document.querySelector('dialog[open]')) return;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  const did = () => e.preventDefault();
  if (mod && (key === 'k' || key === 'g')) {
    did();
    document.body.classList.add('searching');
    ui.search.focus();
    ui.search.select();
  } else if (mod && key === 'f' && document.body.dataset.view === 'channel' && document.activeElement !== ui.search) {
    did(); // Pressing it again in the search box opens the browser's own find.
    searchIn(currentChannel);
  } else if (mod && e.shiftKey && key === 'd') {
    did();
    document.body.classList.toggle('no-sidebar');
  } else if (mod && key === '.') {
    did();
    closeSide();
  } else if (mod && key === '/') {
    did();
    showHelp();
  } else if (key === 'escape' && document.activeElement !== ui.search) {
    if (!ui.side.hidden) closeSide();
  } else if (e.altKey && (key === 'arrowdown' || key === 'arrowup') && currentChannel) {
    did();
    const shown = [...ui.sidebar.querySelectorAll('details[open] .channel')];
    const now = shown.findIndex((b) => b.dataset.id === currentChannel.id);
    shown[now + (key === 'arrowdown' ? 1 : -1)]?.click();
  }
});

boot();
