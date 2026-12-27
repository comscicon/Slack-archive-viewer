// In-browser search with Slack's operators:
//   from:@name  in:#channel  before:2026-01-31  after:  on:  has:link|reaction|thread|file|pin  "exact phrase"  -word

import { plainText } from './format.js';

export function buildIndex(archive) {
  const userName = (id) => archive.users[id]?.name;
  const names = new Map(archive.channels.map((c) => [c.id, c.name]));
  const index = [];
  for (const channel of archive.channels) {
    const add = (msg) => {
      if (msg.joinLeave) return;
      let text = plainText(msg.text, userName, (id) => names.get(id));
      const plain = (s) => plainText(s, userName, (id) => names.get(id));
      const addLayout = (blocks) => {
        for (const b of blocks || []) for (const part of [b.text, ...(b.fields || []), ...(b.parts || [])]) if (part) text += ` ${plain(part.v)}`;
      };
      addLayout(msg.layout);
      for (const card of msg.cards || []) {
        text += ` ${card.author} ${card.title} ${plain(card.text)}`;
        for (const f of card.fields) text += ` ${f.title} ${plain(f.text)}`;
        addLayout(card.layout);
      }
      for (const file of msg.files || []) text += ` ${file.name}`;
      index.push({ channel, msg, lower: text.toLowerCase() });
    };
    for (const m of channel.messages) if (!m.thread) add(m);
    for (const replies of Object.values(channel.threads)) replies.forEach(add);
  }
  return index.sort((a, b) => (a.msg.ts < b.msg.ts ? 1 : -1));
}

const day = (value) => {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), m[2] - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

export function parseQuery(query) {
  const q = { terms: [], not: [], from: [], in: [], has: [], since: 0, until: Infinity };
  for (const m of String(query).matchAll(/(-?)(?:(from|in|has|before|after|on):)?(?:"([^"]*)"|(\S+))/gi)) {
    const op = (m[2] || '').toLowerCase();
    const value = (m[3] ?? m[4]).toLowerCase();
    if (!value) continue;
    if (op === 'from') q.from.push(value.replace(/^@/, ''));
    else if (op === 'in') q.in.push(value.replace(/^#/, ''));
    else if (op === 'has') q.has.push(value.replace(/s$/, ''));
    else if (op) {
      const d = day(value);
      if (!d) q.terms.push(m[0].toLowerCase());
      else {
        if (op === 'after') q.since = Math.max(q.since, nextDay(d) / 1000);
        if (op === 'before') q.until = Math.min(q.until, d / 1000);
        if (op === 'on') {
          q.since = Math.max(q.since, d / 1000);
          q.until = Math.min(q.until, nextDay(d) / 1000);
        }
      }
    } else (m[1] ? q.not : q.terms).push(value);
  }
  return q;
}

const HAS = {
  link: (m) => /<(https?:|mailto:)/.test(m.text),
  reaction: (m) => Boolean(m.reactions),
  file: (m) => Boolean(m.files),
  pin: (m) => m.pinned != null,
  thread: (m, channel) => Boolean(m.thread || channel.threads[m.ts]),
};

/** Newest first. Every word must match. */
export function search(index, query, users) {
  const q = parseQuery(query);
  const empty = !q.terms.length && !q.from.length && !q.in.length && !q.has.length && !q.since && q.until === Infinity;
  if (empty) return { q, hits: [] };

  const isFrom = (msg) => {
    const u = users[msg.user];
    const names = [u?.handle, u?.name, u?.real, msg.as?.name, msg.user].filter(Boolean).map((n) => n.toLowerCase());
    return q.from.some((f) => names.includes(f));
  };

  const hits = index.filter(({ channel, msg, lower }) => {
    const ts = Number(msg.ts);
    return (
      ts >= q.since &&
      ts < q.until &&
      (!q.in.length || q.in.includes(channel.name.toLowerCase())) &&
      q.terms.every((t) => lower.includes(t)) &&
      !q.not.some((t) => lower.includes(t)) &&
      q.has.every((h) => Object.hasOwn(HAS, h) && HAS[h](msg, channel)) &&
      (!q.from.length || isFrom(msg))
    );
  });
  return { q, hits };
}

/** The query with every use of one filter replaced. Values: [] clears it. */
export function setFilter(query, ops, values) {
  const rest = query.replace(new RegExp(`(^|\\s)-?(?:${ops.join('|')}):(?:"[^"]*"|\\S+)`, 'gi'), ' ');
  return [rest, ...values].join(' ').replace(/\s+/g, ' ').trim();
}
