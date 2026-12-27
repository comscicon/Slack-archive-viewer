// Parses Slack message text, and Slack's rich_text blocks, into one small tree.
// The interface builds DOM nodes from that tree, so message text never becomes HTML.
//
// Blocks:  {t:'p'|'quote', c:[inline]}, {t:'pre', v}, {t:'list', ordered, indent, offset, items:[[inline]]}
// Inline:  {t:'text',v} {t:'b'|'i'|'s',c} {t:'code',v} {t:'link',url,c} {t:'user',id}
//          {t:'channel',id,name} {t:'mention',v} {t:'emoji',name} {t:'br'}

const HOLD = '\uE000';
// Slack escapes any < that a person typed, so only these forms are really its markup.
const ANGLE = /<((?:[@#!]|https?:|mailto:|tel:|slack:|javascript:)[^<>\n]*)>/g;
const flatten = (s) => unescape(s.replace(ANGLE, (_, body) => body.split('|')[1] || body.split('|')[0]));
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function safeUrl(url) {
  return /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : null;
}

export function parseMrkdwn(source) {
  const blocks = [];
  String(source || '').split(/```\n?([\s\S]*?)\n?```/).forEach((part, i) => {
    if (i % 2) {
      // Links inside code blocks are shown as plain text.
      blocks.push({ t: 'pre', v: flatten(part) });
      return;
    }
    const text = part.replace(/^\n+|\n+$/g, '');
    if (!text) return;
    let run = [];
    let quoted = null;
    const flush = () => {
      if (run.length) blocks.push({ t: quoted ? 'quote' : 'p', c: parseInline(run.join('\n')) });
      run = [];
    };
    for (const line of text.split('\n')) {
      const quote = line.match(/^(?:&gt;|>) ?(.*)$/);
      if (Boolean(quote) !== quoted) flush();
      quoted = Boolean(quote);
      run.push(quote ? quote[1] : line);
    }
    flush();
  });
  return blocks;
}

export function parseInline(source) {
  // Take out links and code first so that * _ ~ inside them are left alone.
  const held = [];
  const hold = (node) => {
    held.push(node);
    return HOLD + (held.length - 1) + HOLD;
  };
  const text = source
    .replaceAll(HOLD, '')
    .replace(/`([^`\n]+)`/g, (_, code) => hold({ t: 'code', v: flatten(code) }))
    .replace(ANGLE, (_, body) => hold(parseAngle(body)));
  return parseStyles(text, held);
}

function parseAngle(body) {
  const bar = body.indexOf('|');
  const target = bar < 0 ? body : body.slice(0, bar);
  const label = bar < 0 ? '' : unescape(body.slice(bar + 1));
  if (/^@[UWB]/.test(target)) return { t: 'user', id: target.slice(1), name: label };
  if (/^#[CG]/.test(target)) return { t: 'channel', id: target.slice(1), name: label };
  if (/^!(here|channel|everyone)$/.test(target)) return { t: 'mention', v: `@${target.slice(1)}` };
  if (/^!subteam\^/.test(target)) return { t: 'mention', v: label || '@group' };
  if (target.startsWith('!')) return { t: 'text', v: label || target.slice(1) };
  const url = unescape(target);
  return safeUrl(url)
    ? { t: 'link', url, c: [{ t: 'text', v: label || url.replace(/^mailto:/i, '') }] }
    : { t: 'text', v: label || url };
}

const STYLES = { '*': 'b', _: 'i', '~': 's' };
const WORD = /[\p{L}\p{N}]/u;

function parseStyles(s, held) {
  const out = [];
  let plain = '';
  const noClose = {}; // Style character -> where its line ends, once no closing one is left. Avoids searching again.
  const flush = () => {
    if (plain) out.push({ t: 'text', v: unescape(plain) });
    plain = '';
  };
  for (let i = 0; i < s.length; ) {
    const ch = s[i];
    if (ch === HOLD) {
      const end = s.indexOf(HOLD, i + 1);
      flush();
      out.push(held[Number(s.slice(i + 1, end))]);
      i = end + 1;
      continue;
    }
    if (ch === '\n') {
      flush();
      out.push({ t: 'br' });
      i++;
      continue;
    }
    if (ch === ':') {
      const m = /^:([a-z0-9_+'-]+)(?:::skin-tone-(\d))?:/.exec(s.slice(i, i + 120));
      if (m && !/^\d+$/.test(m[1])) {
        flush();
        out.push({ t: 'emoji', name: m[2] ? `${m[1]}::skin-tone-${m[2]}` : m[1] });
        i += m[0].length;
        continue;
      }
    }
    if (STYLES[ch] && !WORD.test(s[i - 1] || '')) {
      const end = findClose(s, i, ch, noClose);
      if (end > 0) {
        flush();
        out.push({ t: STYLES[ch], c: parseStyles(s.slice(i + 1, end), held) });
        i = end + 1;
        continue;
      }
    }
    plain += ch;
    i++;
  }
  flush();
  return out;
}

function findClose(s, open, ch, noClose) {
  if (open < noClose[ch] || !s[open + 1] || /\s/.test(s[open + 1]) || s[open + 1] === ch) return -1;
  let j = open + 2;
  for (; j < s.length && s[j] !== '\n'; j++) {
    if (s[j] === ch && !/\s/.test(s[j - 1]) && !WORD.test(s[j + 1] || '')) return j;
  }
  noClose[ch] = j;
  return -1;
}

/** Slack's structured format, which keeps nested lists that plain text loses. */
export function parseRich(elements) {
  const blocks = [];
  for (const el of elements || []) {
    if (el.type === 'rich_text_section') blocks.push({ t: 'p', c: richInline(el.elements) });
    else if (el.type === 'rich_text_quote') blocks.push({ t: 'quote', c: richInline(el.elements) });
    else if (el.type === 'rich_text_preformatted') {
      blocks.push({ t: 'pre', v: (el.elements || []).map((e) => e.text || e.url || '').join('').replace(/\n$/, '') });
    } else if (el.type === 'rich_text_list') {
      blocks.push({
        t: 'list',
        ordered: el.style === 'ordered',
        indent: Math.min(Number(el.indent) || 0, 8),
        offset: Number(el.offset) || 0,
        items: (el.elements || []).map((item) => richInline(item.elements)),
      });
    }
  }
  return blocks;
}

function richInline(elements) {
  const out = [];
  for (const e of elements || []) {
    let nodes;
    if (e.type === 'text') {
      nodes = e.style?.code ? [{ t: 'code', v: e.text || '' }] : withBreaks(e.text || '');
    } else if (e.type === 'link') {
      const label = [{ t: 'text', v: e.text || e.url || '' }];
      nodes = safeUrl(e.url || '') ? [{ t: 'link', url: e.url, c: label }] : label;
    } else if (e.type === 'emoji') {
      nodes = [{ t: 'emoji', name: e.skin_tone ? `${e.name}::skin-tone-${e.skin_tone}` : e.name || '' }];
    } else if (e.type === 'user') nodes = [{ t: 'user', id: e.user_id, name: '' }];
    else if (e.type === 'channel') nodes = [{ t: 'channel', id: e.channel_id, name: '' }];
    else if (e.type === 'broadcast') nodes = [{ t: 'mention', v: `@${e.range}` }];
    else if (e.type === 'usergroup') nodes = [{ t: 'mention', v: '@group' }];
    else if (e.type === 'date') nodes = [{ t: 'text', v: e.fallback || '' }];
    else continue;
    if (e.style?.strike) nodes = [{ t: 's', c: nodes }];
    if (e.style?.italic) nodes = [{ t: 'i', c: nodes }];
    if (e.style?.bold) nodes = [{ t: 'b', c: nodes }];
    out.push(...nodes);
  }
  // A trailing newline only separates this section from the next block.
  if (out.at(-1)?.t === 'br') out.pop();
  return out;
}

function withBreaks(text) {
  return text.split('\n').flatMap((v, i) => [...(i ? [{ t: 'br' }] : []), ...(v ? [{ t: 'text', v }] : [])]);
}

/** Readable plain text, for search and previews. */
export function plainText(source, userName, channelName) {
  return unescape(
    String(source || '')
      .replace(/<([@#!]?)([^<>|\n]+)(?:\|([^<>\n]*))?>/g, (_, kind, target, label) => {
        if (kind === '@') return `@${userName(target) || label || target}`;
        if (kind === '#') return `#${label || channelName(target) || target}`;
        if (kind === '!') return label || `@${target}`;
        return label ? `${label} ${target}` : target;
      })
      .replace(/```/g, ' ')
      .replace(/(^|[^\p{L}\p{N}])[*_~`]+(?=\S)|(\S)[*_~`]+(?=[^\p{L}\p{N}]|$)/gu, '$1$2'),
  );
}
