// Builds the DOM for messages. Used by channels, threads and search results.

import { copy, h, icon, openMenu } from './dom.js';
import { emojiChar } from './emoji.js';
import { parseInline, parseMrkdwn, parseRich, plainText, safeUrl } from './format.js';
import { clock, dayAndTime, exactTime, lastReply, shortClock, threadTime } from './dates.js';

const GROUP_WINDOW = 5 * 60;

// Colors for file icons, by kind of file.
const FILE_TINTS = [[/^(pdf|ppt|pptx|key|gslides)$/, 'red'], [/^(xls|xlsx|csv|tsv|gsheet|numbers|ods)$/, 'green'], [/^(doc|docx|gdoc|txt|text|md|markdown|rtf|odt|pages)$/, 'blue'], [/^(png|jpe?g|gif|webp|heic|svg|mp4|mov|webm|mp3|m4a|wav)$/, 'purple'], [/^(zip|gz|tar|rar|7z)$/, 'yellow']];
const listNames = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`);

export class MessageView {
  /** actions: { href, openThread, openUser, openChannel, openMessage, copyLink } */
  constructor(archive, actions) {
    this.archive = archive;
    this.actions = actions;
    this.channels = new Map(archive.channels.map((c) => [c.id, c]));
  }

  author(msg) {
    if (msg.as) return { ...msg.as, id: null };
    return this.archive.users[msg.user] || { name: msg.user || 'Unknown', avatar: '' };
  }

  avatar(person, size) {
    const seed = [...String(person.id || person.name)].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);
    const initials = h('span', { class: `avatar s${size} tint${seed % 8}`, 'aria-hidden': 'true' }, [...person.name.trim()][0]?.toUpperCase() || '?');
    if (!/^https:\/\/[\w.-]+\.slack-edge\.com\//.test(person.avatar || '')) return initials;
    // Pictures from elsewhere, such as Gravatar, would tell that site about the visitor.
    // Slack's own live on its servers and can disappear, so fall back to an initial.
    const img = h('img', { class: `avatar s${size}`, src: person.avatar, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.replaceWith(initials));
    return img;
  }

  preview(msg, max = 90) {
    const text = plainText(
      msg.text,
      (id) => this.archive.users[id]?.name,
      (id) => this.channels.get(id)?.name,
    ).replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max)}…` : text || 'a message';
  }

  /** A message in the channel's main list, by its timestamp. */
  find(channel, ts) {
    this.lookup ||= new Map();
    if (!this.lookup.has(channel)) this.lookup.set(channel, new Map(channel.messages.map((m) => [m.ts, m])));
    return this.lookup.get(channel).get(ts);
  }

  name(id) {
    return this.archive.users[id]?.name || id;
  }

  /** opts: { prev, inThread, marks, plain } */
  message(channel, msg, opts = {}) {
    const who = this.author(msg);
    const { prev } = opts;
    const grouped = Boolean(
      prev && !prev.system && !prev.joinLeave && !msg.system && !msg.joinLeave && !msg.broadcast && msg.pinned == null &&
      prev.user === msg.user && prev.as?.name === msg.as?.name && msg.ts - prev.ts < GROUP_WINDOW,
    );
    const replies = !opts.inThread && !opts.plain && !msg.thread ? channel.threads[msg.ts] : null;
    const openUser = who.id ? () => this.actions.openUser(who.id) : null;

    const time = (cls, label) =>
      h('a', { class: cls, href: this.actions.href(channel, msg), tip: exactTime(msg.ts), onclick: (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        this.actions.openMessage(channel, msg);
      } }, label);

    const person = who.id ? { user: who.id } : {};
    return h(
      'div',
      { class: `msg${grouped ? ' grouped' : ''}${msg.system || msg.joinLeave ? ' system' : ''}${msg.pinned != null ? ' pinned' : ''}`, data: { ts: msg.ts }, role: 'article' },
      msg.pinned != null && h('div', { class: 'pin-note' }, icon('pin', 12), msg.pinned ? `Pinned by ${this.name(msg.pinned)}` : 'Pinned'),
      h('div', { class: 'gutter' }, grouped
        ? time('hover-time', shortClock(msg.ts))
        : h('button', { class: 'avatar-btn', data: person, tabindex: '-1', 'aria-hidden': 'true', onclick: openUser }, this.avatar(who, 36))),
      h('div', { class: 'body' },
        !grouped && h('div', { class: 'head' },
          openUser ? h('button', { class: 'name', data: person, onclick: openUser }, who.name) : h('span', { class: 'name' }, who.name),
          who.bot && h('span', { class: 'badge' }, 'APP'),
          time('time', opts.inThread ? threadTime(msg.ts) : clock(msg.ts))),
        msg.broadcast && this.broadcastNote(channel, msg, opts),
        this.content(channel, msg, opts),
        replies?.length && this.replyBar(channel, msg, replies)),
      !opts.plain && h('div', { class: 'actions' },
        !opts.inThread && (replies?.length || msg.thread) &&
          h('button', { tip: 'View thread', 'aria-label': 'View thread', onclick: () => this.actions.openThread(channel, msg.thread || msg.ts) }, icon('thread', 18)),
        h('button', { tip: 'Copy link', 'aria-label': 'Copy link to message', onclick: () => this.actions.copyLink(channel, msg) }, icon('link', 18)),
        h('button', { tip: 'More actions', 'aria-label': 'More actions', onclick: (e) => this.more(e.currentTarget, channel, msg, opts) }, icon('dots', 18))),
    );
  }

  more(anchor, channel, msg, opts) {
    openMenu(anchor, [
      opts.inThread && { label: 'View in channel', icon: 'hash', run: () => this.actions.openMessage(channel, msg) },
      { label: 'Copy link', icon: 'link', run: () => this.actions.copyLink(channel, msg) },
      { label: 'Copy message', icon: 'copy', run: () => copy(anchor.closest('.msg').querySelector('.text')?.innerText.trim() || this.preview(msg, Infinity), 'Message copied') },
    ], { align: 'right' });
  }

  /** "joined #general. Also, Ben and Chi joined." */
  joinText(channel, msg) {
    const joined = msg.joinLeave === 'join';
    const tail = msg.also?.length ? ` Also, ${listNames(msg.also.map((id) => this.name(id)))} ${joined ? 'joined' : 'left'}.` : '';
    if (joined && msg.inviter) return ['was added to ', `#${channel.name} by `, this.person(msg.inviter), '.'];
    return [`${joined ? 'joined' : 'left'} #${channel.name}.${tail}`];
  }

  broadcastNote(channel, msg, opts) {
    if (opts.inThread) return h('div', { class: 'note' }, 'Also sent to the channel');
    const root = this.find(channel, msg.thread);
    return h('div', { class: 'note' }, 'replied to a thread: ',
      h('button', { class: 'link', onclick: () => this.actions.openThread(channel, msg.thread) }, root ? this.preview(root) : 'View thread'));
  }

  content(channel, msg, opts) {
    if (msg.joinLeave) return h('div', { class: 'text' }, h('p', {}, this.joinText(channel, msg)));
    const blocks = msg.rich ? parseRich(msg.rich) : parseMrkdwn(msg.text);
    const jumbo = blocks.length === 1 && blocks[0].t === 'p' && blocks[0].c.length <= 12 &&
      blocks[0].c.some((n) => n.t === 'emoji') && blocks[0].c.every((n) => n.t === 'emoji' || (n.t === 'text' && !n.v.trim()));
    const text = msg.layout ? this.layout(msg.layout, opts.marks) : this.blocks(blocks, opts.marks);
    if (msg.edited) (text.at(-1)?.matches('p') ? text.at(-1) : text[text.push(h('p')) - 1]).append(h('span', { class: 'edited' }, ' (edited)'));
    return [
      text.length > 0 && h('div', { class: `text${jumbo ? ' jumbo' : ''}${msg.me ? ' me' : ''}` }, text),
      msg.files?.length > 0 && h('div', { class: 'file-row' }, msg.files.map((f) => this.file(f, 'Not kept in this archive', opts.marks))),
      msg.cards?.map((card) => this.card(card, opts.marks)),
      msg.reactions && h('div', { class: 'reactions' }, msg.reactions.map((r) => this.reaction(r))),
    ];
  }

  file(file, note, marks) {
    const tint = FILE_TINTS.find(([kinds]) => kinds.test(file.kind))?.[1] || 'grey';
    return h('div', { class: 'file' }, h('span', { class: `file-icon f-${tint}` }, icon('file', 22)),
      h('span', {}, h('b', {}, this.marked(file.name, marks)), h('small', {}, `${file.type} · ${note}`)));
  }

  /** The parts of an app's own message layout. */
  layout(blocks, marks) {
    const words = (t) => (t.plain ? this.plainWords(t.v, marks) : this.blocks(parseMrkdwn(t.v), marks));
    return blocks.flatMap((b) => {
      if (b.t === 'rich') return this.blocks(parseRich(b.elements), marks);
      if (b.t === 'divider') return h('hr');
      if (b.t === 'header') return b.text ? h('div', { class: 'app-header' }, this.plainWords(b.text.v, marks)) : [];
      if (b.t === 'context') return h('div', { class: 'app-context' }, b.parts.map((p) => h('span', {}, words(p))));
      return [
        b.text && h('div', { class: 'app-section' }, words(b.text)),
        b.fields.length > 0 && h('div', { class: 'fields' }, b.fields.map((f) => h('div', {}, words(f)))),
      ].filter(Boolean);
    });
  }

  /** Text that has emoji names in it but no other formatting. */
  plainWords(text, marks) {
    return text.split(/:([\w+'-]+):/).map((part, i) => (i % 2 ? (emojiChar(part) ? this.emoji(part) : `:${part}:`) : this.marked(part, marks)));
  }

  card(card, marks) {
    const url = safeUrl(card.link);
    const text = (source) => this.blocks(parseMrkdwn(source), marks);
    const el = h('div', { class: 'card' },
      card.service && h('div', { class: 'card-service' }, card.service),
      card.author && h('div', { class: 'card-author' }, this.marked(card.author, marks)),
      card.title && h('div', { class: 'card-title' }, url ? this.link(url, [this.marked(card.title, marks)]) : this.marked(card.title, marks)),
      card.text && h('div', { class: 'text' }, text(card.text)),
      card.layout && h('div', { class: 'text' }, this.layout(card.layout, marks)),
      card.fields.length > 0 && h('div', { class: 'fields' }, card.fields.map((f) => h('div', { class: f.short ? null : 'wide' }, h('b', {}, this.marked(f.title, marks)), text(f.text)))),
      card.footer && h('div', { class: 'card-footer' }, card.footer));
    if (card.color) el.style.setProperty('--bar', card.color);
    return card.pretext ? [h('div', { class: 'text' }, text(card.pretext)), el] : el;
  }

  reaction(r) {
    const names = r.users.map((id) => this.archive.users[id]?.name).filter(Boolean);
    const extra = r.count - names.length;
    if (names.length && extra > 0) names.push(`${extra} more`);
    const tip = `${names.length ? `${listNames(names)} reacted with ` : ''}:${r.name}:`;
    return h('button', { class: 'reaction', tip, data: { emoji: emojiChar(r.name) || '' }, 'aria-label': `${r.count}: ${tip}` }, this.emoji(r.name, false), h('span', { class: 'count' }, String(r.count)));
  }

  replyBar(channel, msg, replies) {
    const people = [...new Map(replies.map((r) => [r.user + (r.as?.name || ''), this.author(r)])).values()].slice(0, 5);
    return h('button', { class: 'reply-bar', onclick: () => this.actions.openThread(channel, msg.ts) },
      h('span', { class: 'faces' }, people.map((p) => this.avatar(p, 24))),
      h('span', { class: 'reply-count' }, `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`),
      h('span', { class: 'reply-when' }, `Last reply ${lastReply(replies.at(-1).ts)}`),
      h('span', { class: 'reply-view' }, 'View thread'), icon('right', 16));
  }

  emoji(name, tip = true) {
    const char = emojiChar(name);
    return char
      ? h('span', { class: 'emoji', tip: tip && `:${name}:`, data: tip ? { emoji: char } : {}, role: 'img', 'aria-label': name.replace(/[_-]/g, ' ') }, char)
      : h('span', { class: 'emoji-name' }, `:${name}:`);
  }

  blocks(blocks, marks) {
    return blocks.map((b) => {
      if (b.t === 'pre') return h('pre', {}, this.marked(b.v, marks));
      if (b.t === 'quote') return h('blockquote', {}, this.inline(b.c, marks));
      if (b.t === 'list') {
        const list = h(b.ordered ? 'ol' : 'ul', { class: `depth${b.indent % 3}`, start: b.ordered && b.offset ? b.offset + 1 : null },
          b.items.map((item) => h('li', {}, this.inline(item, marks))));
        list.style.setProperty('--indent', b.indent);
        return list;
      }
      return h('p', {}, this.inline(b.c, marks));
    });
  }

  inline(nodes, marks) {
    return nodes.map((n) => {
      switch (n.t) {
        case 'text': return this.marked(n.v, marks);
        case 'br': return h('br');
        case 'b': return h('b', {}, this.inline(n.c, marks));
        case 'i': return h('i', {}, this.inline(n.c, marks));
        case 's': return h('s', {}, this.inline(n.c, marks));
        case 'code': return h('code', {}, this.marked(n.v, marks));
        case 'link': return this.link(n.url, this.inline(n.c, marks));
        case 'emoji': return this.emoji(n.name);
        case 'mention': return h('span', { class: 'mention broad' }, n.v);
        case 'user': {
          return this.person(n.id, n.name);
        }
        case 'channel': {
          const channel = this.channels.get(n.id);
          return channel
            ? h('button', { class: 'mention', onclick: () => this.actions.openChannel(channel) }, `#${channel.name}`)
            : h('span', { class: 'mention' }, `#${n.name || 'unknown-channel'}`);
        }
        default: return null;
      }
    });
  }

  person(id, fallback) {
    const user = this.archive.users[id];
    return h('button', { class: 'mention', data: user ? { user: id } : {}, onclick: user && (() => this.actions.openUser(id)) }, `@${user?.name || fallback || id}`);
  }

  link(url, children) {
    const local = this.permalink(url);
    if (local) return h('a', { href: this.actions.href(local.channel, local.msg), tip: 'Open in this archive', onclick: (e) => {
      e.preventDefault();
      this.actions.openMessage(local.channel, local.msg);
    } }, children);
    return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, children);
  }

  /** Links to old Slack messages stop working after 90 days, so point them at the archived copy. */
  permalink(url) {
    const m = /^https:\/\/[\w.-]+\.slack\.com\/archives\/(\w+)\/p(\d{10})(\d{6})/.exec(url);
    const channel = m && this.channels.get(m[1]);
    if (!channel) return null;
    const ts = `${m[2]}.${m[3]}`;
    const root = /[?&]thread_ts=([\d.]+)/.exec(url)?.[1];
    const msg = this.find(channel, ts) || (root && channel.threads[root]?.find((x) => x.ts === ts));
    return msg ? { channel, msg } : null;
  }

  /** Topics and descriptions: formatted text on one line. */
  inlineText(source) {
    return this.inline(parseInline(source.replace(/\s+/g, ' ')));
  }

  marked(text, marks) {
    if (!marks?.length) return text;
    const re = new RegExp(`(${marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    return text.split(re).map((part, i) => (i % 2 ? h('mark', {}, part) : part));
  }

  result(channel, msg, marks) {
    const open = () => this.actions.openMessage(channel, msg);
    return h('div', { class: 'result', onclick: (e) => !e.target.closest('a, button') && !String(getSelection()) && open() },
      h('div', { class: 'result-head' },
        h('button', { class: 'result-channel', onclick: open }, `# ${channel.name}`),
        h('span', {}, `${dayAndTime(msg.ts)}${msg.thread ? ' · Thread reply' : ''}`)),
      this.message(channel, msg, { plain: true, marks }));
  }
}
