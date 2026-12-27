// Turns a Slack-format export zip into the model the interface uses.
// Runs in a worker, and in Node for the tests.

import { unzipSync, strFromU8 } from '../vendor/fflate.js';

const JOIN_LEAVE = new Set(['channel_join', 'channel_leave', 'group_join', 'group_leave']);

export class ArchiveError extends Error {}

export function parseArchive(bytes) {
  let entries;
  try {
    entries = unzipSync(bytes, { filter: (f) => f.name.endsWith('.json') && !f.name.startsWith('__MACOSX') });
  } catch {
    throw new ArchiveError('This file could not be opened as a zip. Try downloading it again.');
  }

  const root = Object.keys(entries).find((n) => /(^|\/)channels\.json$/.test(n));
  if (!root) throw new ArchiveError('This zip is not a Slack export: it has no channels.json.');
  const prefix = root.slice(0, -'channels.json'.length);

  const read = (name) => {
    const data = entries[prefix + name];
    if (!data) return null;
    try {
      return JSON.parse(strFromU8(data));
    } catch {
      return null;
    }
  };

  const channelList = read('channels.json');
  if (!Array.isArray(channelList)) throw new ArchiveError('channels.json in this zip could not be read.');

  // Group the per-day files by their channel folder once, instead of per channel.
  const folders = new Map();
  let skippedFiles = 0;
  for (const name of Object.keys(entries)) {
    if (!name.startsWith(prefix)) continue;
    const rest = name.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash < 0) continue;
    const folder = rest.slice(0, slash);
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder).push(rest);
  }

  const users = {};
  for (const u of read('users.json') || []) if (u?.id) users[u.id] = toUser(u);

  const channels = [];
  let total = 0;
  let newest = 0;
  for (const raw of channelList) {
    if (!raw?.id || !raw.name) continue;
    const messages = [];
    for (const file of folders.get(raw.name) || folders.get(raw.id) || []) {
      const day = read(file);
      if (!Array.isArray(day)) {
        skippedFiles++;
        continue;
      }
      messages.push(...day);
    }
    const channel = toChannel(raw, messages, users);
    total += channel.count;
    newest = Math.max(newest, channel.newest);
    channels.push(channel);
  }
  channels.sort((a, b) => a.name.localeCompare(b.name));

  const meta = read('archive.json') || {};
  const stated = Date.parse(meta.exported_at) / 1000;
  return {
    name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : 'Community archive',
    channels,
    users,
    total,
    newest,
    exported: stated > 0 ? stated : zipTime(bytes, root),
    skippedFiles,
  };
}

/**
 * When a file in the zip was written, in seconds, or 0 if the zip does not say.
 * Zip times have no time zone, so this is only good to about a day.
 */
export function zipTime(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return 0;
  let at = view.getUint32(end + 16, true);
  while (at + 46 <= end && view.getUint32(at, true) === 0x02014b50) {
    const nameLength = view.getUint16(at + 28, true);
    if (strFromU8(bytes.subarray(at + 46, at + 46 + nameLength)) === name) {
      const time = view.getUint16(at + 12, true);
      const date = view.getUint16(at + 14, true);
      const year = 1980 + (date >> 9);
      if (year < 2013) return 0; // Before Slack existed: the zip was made without real times.
      return new Date(year, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63).getTime() / 1000;
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return 0;
}

function toUser(u) {
  const p = u.profile || {};
  // Email and phone are deliberately not carried over, even if the export has them.
  return {
    id: u.id,
    handle: u.name || u.id,
    name: p.display_name || p.real_name || u.real_name || u.name || u.id,
    real: p.real_name || u.real_name || '',
    title: p.title || '',
    avatar: p.image_72 || p.image_48 || p.image_192 || '',
    bot: Boolean(u.is_bot || u.id === 'USLACKBOT'),
    deleted: Boolean(u.deleted),
  };
}

function toChannel(raw, rawMessages, users) {
  const byTs = new Map();
  for (const m of rawMessages) {
    if (m?.type !== 'message' || !m.ts || m.subtype === 'message_deleted' || m.hidden) continue;
    // The same message can appear twice. Prefer the copy that knows about its thread.
    const old = byTs.get(m.ts);
    if (!old || (m.reply_count || 0) >= (old.reply_count || 0)) byTs.set(m.ts, m);
  }

  // Slack's own exports list pins on the channel, and its API marks them on the message.
  for (const pin of raw.pins || []) {
    const m = byTs.get(pin?.id);
    if (m) m.pinned_info ||= { pinned_by: pin.user };
  }

  const messages = [];
  const threads = {};
  for (const m of byTs.values()) {
    const msg = toMessage(m, users);
    if (m.pinned_info || m.pinned_to?.includes(raw.id)) msg.pinned = String(m.pinned_info?.pinned_by || '');
    if (msg.thread) (threads[msg.thread] ||= []).push(msg);
    if (!msg.thread || msg.broadcast || !byTs.has(msg.thread)) messages.push(msg);
  }

  const order = (a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0);
  messages.sort(order);
  let newest = messages.length ? Number(messages[messages.length - 1].ts) : 0;
  for (const list of Object.values(threads)) {
    list.sort(order);
    newest = Math.max(newest, Number(list[list.length - 1].ts));
  }

  return {
    id: raw.id,
    name: raw.name,
    topic: raw.topic?.value || '',
    purpose: raw.purpose?.value || '',
    created: Number(raw.created) || 0,
    archived: Boolean(raw.is_archived),
    members: raw.members?.length || raw.num_members || 0,
    memberIds: Array.isArray(raw.members) ? raw.members.filter((id) => users[id]) : [],
    messages: foldJoins(messages),
    threads,
    count: byTs.size,
    newest,
  };
}

/** Like Slack, shows people who join (or leave) one after another on the same day as one line. */
function foldJoins(messages) {
  const day = (m) => new Date(m.ts * 1000).toDateString();
  const out = [];
  for (const m of messages) {
    const last = out.at(-1);
    if (m.joinLeave && last?.joinLeave === m.joinLeave && !m.inviter && !last.inviter && day(m) === day(last)) {
      if (m.user !== last.user) (last.also ||= []).push(m.user);
    } else out.push(m);
  }
  return out;
}

const textOf = (t) => (t?.text ? { v: String(t.text), plain: t.type === 'plain_text' } : null);

/** The parts of an app's message layout (Slack's Block Kit) that can be read back. Buttons and menus are left out. */
function toLayout(blocks) {
  const out = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b?.type === 'rich_text') out.push({ t: 'rich', elements: b.elements || [] });
    else if (b?.type === 'header') out.push({ t: 'header', text: textOf(b.text) });
    else if (b?.type === 'section') out.push({ t: 'section', text: textOf(b.text), fields: (b.fields || []).map(textOf).filter(Boolean) });
    else if (b?.type === 'context') out.push({ t: 'context', parts: (b.elements || []).map(textOf).filter(Boolean) });
    else if (b?.type === 'divider') out.push({ t: 'divider' });
    else if (b?.type === 'image') out.push({ t: 'context', parts: [textOf(b.title) || { v: b.alt_text || 'Image', plain: true }] });
  }
  return out.some((b) => b.elements?.length || b.text || b.fields?.length || b.parts?.length) ? out : null;
}

function toMessage(m, users) {
  const msg = { ts: String(m.ts), user: m.user || m.bot_id || '', text: m.text || '' };

  if (m.thread_ts && m.thread_ts !== m.ts) msg.thread = String(m.thread_ts);
  if (m.subtype === 'thread_broadcast') msg.broadcast = true;
  if (JOIN_LEAVE.has(m.subtype)) {
    msg.joinLeave = m.subtype.endsWith('join') ? 'join' : 'leave';
    if (m.inviter) msg.inviter = m.inviter;
  } else if (/^(channel|group)_/.test(m.subtype || '')) {
    msg.system = true;
    msg.text = msg.text.replace(/^<@\w+(\|[^>]*)?> /, ''); // The name is already shown above the text.
  }
  if (m.subtype === 'me_message') msg.me = true;
  if (m.edited) msg.edited = true;

  // Bots and people missing from users.json carry their name on the message.
  if (!users[msg.user]) {
    const p = m.user_profile || {};
    msg.as = {
      name: m.username || m.bot_profile?.name || p.display_name || p.real_name || p.name || msg.user || 'Unknown',
      avatar: m.icons?.image_72 || m.icons?.image_48 || m.bot_profile?.icons?.image_72 || p.image_72 || '',
      bot: Boolean(m.bot_id || m.subtype === 'bot_message'),
    };
  } else if (m.username && m.subtype === 'bot_message') {
    msg.as = { name: m.username, avatar: m.icons?.image_72 || m.icons?.image_48 || '', bot: true };
  }

  const rich = (m.blocks || []).filter((b) => b?.type === 'rich_text');
  if (rich.length && rich.length === m.blocks.length) msg.rich = rich.flatMap((b) => b.elements || []);
  else if (m.blocks?.length) msg.layout = toLayout(m.blocks) || undefined;

  const reactions = (m.reactions || [])
    .filter((r) => r?.name)
    .map((r) => ({ name: String(r.name), count: Number(r.count) || r.users?.length || 1, users: r.users || [] }));
  if (reactions.length) msg.reactions = reactions;

  const files = (m.files || (m.file ? [m.file] : [])).filter(Boolean).map(toFile);
  if (files.length) msg.files = files;

  const cards = (m.attachments || [])
    .map((a) => ({
      service: a.service_name || '',
      author: a.author_name || '',
      pretext: a.pretext || '',
      title: a.title || '',
      link: a.title_link || a.from_url || '',
      text: a.text || (a.title ? '' : a.fallback) || '',
      fields: (a.fields || []).filter((f) => f?.title || f?.value).map((f) => ({ title: String(f.title || ''), text: String(f.value ?? ''), short: Boolean(f.short) })),
      footer: a.footer || '',
      layout: toLayout(a.blocks || a.message_blocks?.[0]?.message?.blocks) || undefined,
      color: /^[0-9a-f]{6}$/i.test(a.color || '') ? `#${a.color}` : '',
    }))
    .filter((a) => a.title || a.text || a.fields.length || a.layout);
  if (cards.length) msg.cards = cards;

  return msg;
}

function toFile(f) {
  const name = String(f.title || f.name || 'File');
  const ext = /\.(\w{1,5})$/.exec(f.name || name)?.[1];
  const kind = String(f.filetype || ext || '').toLowerCase();
  return { name, kind, type: String(f.pretty_type || (kind && kind !== 'binary' ? kind.toUpperCase() : 'File')) };
}
