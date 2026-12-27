// The full-width views: search results, threads, files, pins and directories.
// Each takes `app`: { archive, view, actions, go, showUser, pageHead }.

import { batches, h, icon, openMenu, tabs } from './dom.js';
import { dayAndTime } from './dates.js';
import { parseQuery, search, setFilter } from './search.js';

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const empty = (title, ...more) => h('div', { class: 'empty' }, h('h2', {}, title), more);

/* ---------- search ---------- */

export function searchPage(app, index, query, tab) {
  const { archive, view, go } = app;
  const { q, hits } = search(index, query, archive.users);
  const has = (...texts) => q.terms.length > 0 && q.terms.every((t) => texts.join(' ').toLowerCase().includes(t));
  const files = hits.flatMap(({ channel, msg }) => (msg.files || []).filter((f) => !q.terms.length || has(f.name)).map((file) => ({ channel, msg, file })));
  const people = everyone(archive).filter((u) => has(u.name, u.real, u.handle, u.title));
  const channels = archive.channels.filter((c) => has(c.name, c.topic, c.purpose));

  let order = 'new';
  const messages = () => {
    if (!hits.length) return empty('Nothing turned up', h('p', {}, 'Try fewer words, or check the filters you used.'), searchTips());
    const sort = h('select', { 'aria-label': 'Sort results', onchange: () => {
      order = sort.value;
      body.replaceChildren(...list());
    } }, h('option', { value: 'new', selected: order === 'new' }, 'Newest first'), h('option', { value: 'old', selected: order === 'old' }, 'Oldest first'));
    const list = () => batches(order === 'old' ? [...hits].reverse() : hits, 30, ({ channel, msg }) => view.result(channel, msg, q.terms), 'results');
    const body = h('div', {}, list());
    return [h('div', { class: 'results-head' }, h('b', {}, plural(hits.length, 'result')), sort), body];
  };

  const set = (ops, values) => go({ v: 'search', q: setFilter(query, ops, values), t: tab });
  const { bar, panel } = tabs([
    { id: 'messages', label: 'Messages', count: hits.length, render: messages },
    { id: 'files', label: 'Files', count: files.length, render: () => fileList(app, files, q.terms) },
    { id: 'people', label: 'People', count: people.length, render: () => (people.length ? peopleGrid(app, people) : empty('Nobody by that name')) },
    { id: 'channels', label: 'Channels', count: channels.length, render: () => (channels.length ? channelRows(app, channels) : empty('No channels by that name')) },
  ], tab, { onPick: (id) => go({ v: 'search', q: query, t: id === 'messages' ? '' : id }) });

  return [
    app.pageHead('Search'),
    bar,
    h('div', { class: 'scroller page' },
      (!tab || tab === 'messages' || tab === 'files') && filterRow(app, q, set),
      panel),
  ];
}

function filterRow({ archive, view }, q, set) {
  const chip = (label, value, open, clear) => h('div', { class: `chip${value ? ' on' : ''}` },
    h('button', { onclick: (e) => open(e.currentTarget.parentElement) }, value ? `${label}: ${value}` : label, icon('down', 14)),
    value && h('button', { class: 'chip-clear', 'aria-label': `Clear ${label.toLowerCase()} filter`, onclick: clear }, icon('close', 14)));

  const choose = (anchor, placeholder, options) => {
    const rows = h('div', { class: 'menu-scroll' });
    const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, oninput: () => render(), onkeydown: (e) => e.key === 'Enter' && rows.querySelector('button')?.click() });
    const render = () => {
      const text = input.value.trim().toLowerCase();
      rows.replaceChildren(...options.filter((o) => o.find.toLowerCase().includes(text)).slice(0, 50).map((o) =>
        h('button', { class: 'menu-item', onclick: () => (close(), o.run()) }, o.mark, h('span', {}, o.label))));
    };
    render();
    const close = openMenu(anchor, [h('div', { class: 'menu-find' }, input), rows]);
  };

  const from = (a) => choose(a, 'Find a person', everyone(archive).map((u) => ({ find: `${u.name} ${u.real} ${u.handle}`, label: u.name, mark: view.avatar(u, 20), run: () => set(['from'], [`from:@${u.handle}`]) })));
  const within = (a) => choose(a, 'Find a channel', archive.channels.map((c) => ({ find: c.name, label: c.name, mark: icon(c.archived ? 'archive' : 'hash', 16), run: () => set(['in'], [`in:#${c.name}`]) })));
  const dates = (a) => {
    const field = (label) => h('input', { type: 'date', 'aria-label': label });
    const [start, end] = [field('From date'), field('To date')];
    // before: and after: leave out the day they name, so widen both by a day.
    const shift = (value, by) => {
      const [y, m, d] = value.split('-').map(Number);
      return isoDay(new Date(y, m - 1, d + by));
    };
    const close = openMenu(a, [h('div', { class: 'menu-form' },
      h('label', {}, 'From', start), h('label', {}, 'To', end),
      h('button', { class: 'primary', onclick: () => {
        close();
        set(['before', 'after', 'on'], [start.value && `after:${shift(start.value, -1)}`, end.value && `before:${shift(end.value, 1)}`].filter(Boolean));
      } }, 'Apply'))]);
  };

  const who = q.from.map((f) => everyone(archive).find((u) => u.handle.toLowerCase() === f)?.name || f).join(', ');
  const short = (s) => new Date(s * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const span = [q.since > 0 && `from ${short(q.since)}`, q.until < Infinity && `to ${short(q.until - 1)}`].filter(Boolean).join(' ');
  return h('div', { class: 'filters' },
    chip('From', who, from, () => set(['from'], [])),
    chip('In', q.in.map((c) => `#${c}`).join(', '), within, () => set(['in'], [])),
    chip('Date', span, dates, () => set(['before', 'after', 'on'], [])));
}

export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const TIPS = [['from:@name', 'Messages from a person'], ['in:#channel', 'Messages in a channel'], ['after:2026-01-31', 'Also before: and on:'], ['has:link', 'Also has:reaction, has:thread, has:file, has:pin'], ['"exact phrase"', 'Words in this order'], ['-word', 'Leave out a word']];
export const searchTips = () => h('dl', { class: 'tips' }, TIPS.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));

/* ---------- threads ---------- */

export function threadsPage(app) {
  const { archive, view, actions } = app;
  const all = archive.channels.flatMap((channel) => Object.entries(channel.threads).map(([ts, replies]) => ({ channel, ts, replies })))
    .sort((a, b) => (a.replies.at(-1).ts < b.replies.at(-1).ts ? 1 : -1));

  const thread = ({ channel, ts, replies }) => {
    const parent = view.find(channel, ts);
    const names = [...new Set([parent, ...replies].filter(Boolean).map((m) => view.author(m).name))];
    const who = names.length > 4 ? `${names.slice(0, 3).join(', ')}, and ${names.length - 3} others` : names.join(', ');
    const row = (m, i) => view.message(channel, m, { inThread: true, prev: replies[i - 1] });
    const hidden = Math.max(0, replies.length - 2);
    const more = hidden > 0 && h('button', { class: 'more-replies', onclick: () => more.replaceWith(...replies.slice(0, hidden).map(row)) }, `Show ${plural(hidden, 'more reply', 'more replies')}`);
    return h('section', { class: 'thread' },
      h('button', { class: 'thread-channel', onclick: () => actions.openMessage(channel, parent || replies[0]) }, icon(channel.archived ? 'archive' : 'hash', 16), channel.name),
      h('div', { class: 'thread-people' }, who),
      h('div', { class: 'thread-box' },
        parent ? view.message(channel, parent, { inThread: true }) : h('p', { class: 'missing' }, 'The first message of this thread is older than this archive.'),
        more, replies.slice(hidden).map((m, i) => row(m, hidden + i))));
  };
  return [app.pageHead('Threads'), h('div', { class: 'scroller page tinted' }, all.length ? batches(all, 10, thread, 'threads') : empty('No threads in this archive'))];
}

/* ---------- files and pins ---------- */

export const filesIn = (channels) => channels.flatMap((channel) =>
  [...channel.messages, ...Object.values(channel.threads).flat().filter((m) => !m.broadcast)]
    .flatMap((msg) => (msg.files || []).map((file) => ({ channel, msg, file }))))
  .sort((a, b) => (a.msg.ts < b.msg.ts ? 1 : -1));

export function fileList({ view, actions }, files, marks) {
  if (!files.length) return empty('No files');
  return [
    h('p', { class: 'page-note' }, 'Files are not kept in this archive. Pick one to see the message it was shared in.'),
    batches(files, 50, ({ channel, msg, file }) =>
      h('button', { class: 'file-line', onclick: () => actions.openMessage(channel, msg) },
        view.file(file, `${view.author(msg).name} in #${channel.name}, ${dayAndTime(msg.ts)}`, marks)), 'rows'),
  ];
}

export const filesPage = (app) => [app.pageHead('Files'), h('div', { class: 'scroller page' }, fileList(app, filesIn(app.archive.channels)))];

export const pinsIn = (channel) => [...channel.messages, ...Object.values(channel.threads).flat().filter((m) => !m.broadcast)]
  .filter((m) => m.pinned != null).sort((a, b) => (a.ts < b.ts ? 1 : -1));

export const pinList = ({ view }, channel) => h('div', { class: 'results' }, pinsIn(channel).map((m) => view.result(channel, m)));

/* ---------- directories ---------- */

const everyone = (archive) => Object.values(archive.users).sort((a, b) => a.name.localeCompare(b.name));

export function directoriesPage(app, tab) {
  const { archive, go } = app;
  const { bar, panel } = tabs([
    { id: 'people', label: 'People', render: () => finder('Search for people', everyone(archive), (u) => `${u.name} ${u.real} ${u.handle} ${u.title}`, (list) => peopleGrid(app, list)) },
    { id: 'channels', label: 'Channels', render: () => finder('Search for channels', archive.channels, (c) => `${c.name} ${c.topic} ${c.purpose}`, (list) => channelRows(app, list)) },
  ], tab, { onPick: (id) => go({ v: id }) });
  return [app.pageHead('Directories'), bar, h('div', { class: 'scroller page' }, panel)];
}

function finder(placeholder, items, words, render) {
  const out = h('div', {});
  const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, oninput: () => update() });
  const update = () => {
    const text = input.value.trim().toLowerCase();
    const found = items.filter((i) => words(i).toLowerCase().includes(text));
    out.replaceChildren(...[found.length ? render(found) : empty('No matches')].flat(Infinity));
  };
  update();
  return [h('div', { class: 'finder' }, icon('search', 16), input), out];
}

const peopleGrid = ({ view, showUser }, people) => batches(people, 60, (u) =>
  h('button', { class: 'person', onclick: () => showUser(u.id) }, view.avatar(u, 192),
    h('span', { class: 'person-text' }, h('b', {}, u.name, u.bot && h('span', { class: 'badge' }, 'APP')), h('small', {}, u.title || (u.real !== u.name && u.real) || (u.deleted ? 'Deactivated account' : '')))), 'people');

const channelRows = ({ view, actions }, channels) => batches(channels, 100, (c) =>
  h('button', { class: 'channel-line', onclick: () => actions.openChannel(c) },
    h('b', {}, icon(c.archived ? 'archive' : 'hash', 16), c.name),
    h('small', {}, [c.archived && 'Archived', c.members > 0 && plural(c.members, 'member'), plural(c.count, 'message'), c.purpose && view.preview({ text: c.purpose }, 140)].filter(Boolean).join(' · '))), 'rows');

/** People rows with a search box, for the members tab of a channel's details. */
export const memberList = ({ view }, people, pick) => finder('Find members', people, (u) => `${u.name} ${u.real} ${u.handle}`, (list) => batches(list, 100, (u) =>
  h('button', { class: 'member', onclick: () => pick(u.id) }, view.avatar(u, 36), h('b', {}, u.name), u.real !== u.name && h('span', { class: 'muted' }, u.real), u.bot && h('span', { class: 'badge' }, 'APP')), 'members-list'));
