// A channel's message list. Only a window of messages is in the page at once and it
// grows as you scroll, so channels with many thousands of messages open instantly.

import { h, icon } from './dom.js';
import { dayKey, dayLabel } from './dates.js';

const PAGE = 80;
const NEAR = 1200;

export class MessageList {
  constructor({ items, render, intro, outro, onDate }) {
    Object.assign(this, { items, render, intro, outro, onDate });
    this.scroller = h('div', { class: 'scroller', tabindex: '0', onscroll: () => this.onScroll() });
    this.content = h('div', { class: 'list' });
    this.scroller.append(this.content);
    this.latest = h('button', { class: 'to-latest', hidden: true, onclick: () => this.toEnd() }, icon('arrowDown', 16), 'Latest messages');
    this.el = h('div', { class: 'list-wrap' }, this.scroller, this.latest);
  }

  show(from, to) {
    this.lo = Math.max(0, from);
    this.hi = Math.min(this.items.length, to);
    this.content.replaceChildren(...this.sections(this.lo, this.hi));
    this.edges();
  }

  /** Day sections, so that each date pill stays at the top only during its own day. */
  sections(from, to) {
    const out = [];
    let section;
    for (let i = from; i < to; i++) {
      const msg = this.items[i];
      const key = String(dayKey(msg.ts));
      const first = section?.dataset.day !== key;
      if (first) {
        section = h('section', { class: 'day', data: { day: key } },
          h('div', { class: 'day-line' }),
          h('button', { class: 'day-pill', 'aria-label': `${dayLabel(msg.ts)}. Jump to a date`, onclick: (e) => this.onDate(e.currentTarget) }, dayLabel(msg.ts), icon('down', 14)));
        out.push(section);
      }
      const prev = this.items[i - 1];
      section.append(this.render(msg, prev && dayKey(prev.ts) === dayKey(msg.ts) ? prev : null));
    }
    return out;
  }

  edges() {
    if (this.lo === 0 && !this.introShown) this.content.prepend((this.introShown = this.intro()));
    else if (this.lo > 0) this.introShown = null;
    if (this.hi === this.items.length && this.outro && !this.content.querySelector('.outro')) this.content.append(this.outro());
  }

  onScroll() {
    const s = this.scroller;
    if (this.lo > 0 && s.scrollTop < NEAR) this.older();
    if (this.hi < this.items.length && s.scrollHeight - s.scrollTop - s.clientHeight < NEAR) this.newer();
    this.latest.hidden = this.hi === this.items.length && s.scrollHeight - s.scrollTop - s.clientHeight < 400;
  }

  older() {
    const s = this.scroller;
    const before = s.scrollHeight - s.scrollTop;
    const from = Math.max(0, this.lo - PAGE);
    const added = this.sections(from, this.lo);
    const first = this.content.querySelector('.day');
    this.lo = from;
    this.join(added.at(-1), first);
    this.content.prepend(...added);
    this.edges();
    s.scrollTop = s.scrollHeight - before;
  }

  newer() {
    const to = Math.min(this.items.length, this.hi + PAGE);
    const added = this.sections(this.hi, to);
    const last = [...this.content.querySelectorAll('.day')].at(-1);
    this.hi = to;
    if (last && added[0]?.dataset.day === last.dataset.day) last.append(...[...added.shift().children].slice(2));
    this.content.append(...added);
    this.edges();
  }

  join(upper, lower) {
    if (!upper || !lower || upper.dataset.day !== lower.dataset.day) return;
    upper.append(...[...lower.children].slice(2));
    lower.remove();
  }

  toEnd() {
    this.show(this.items.length - PAGE, this.items.length);
    this.scroller.scrollTop = this.scroller.scrollHeight;
    this.onScroll();
  }

  toStart() {
    this.show(0, PAGE);
    this.scroller.scrollTop = 0;
    this.onScroll();
  }

  toIndex(i, { highlight = false } = {}) {
    if (i < 0) return this.toEnd();
    this.show(i - PAGE / 2, i + PAGE / 2);
    const el = this.content.querySelector(`[data-ts="${this.items[i].ts}"]`);
    if (highlight) {
      el.scrollIntoView({ block: 'center' });
      el.classList.add('flash');
    } else {
      el.closest('.day').querySelector('.day-line').scrollIntoView({ block: 'start' });
    }
    this.onScroll();
  }

  /** The first message at or after a time, or the last one if there is none. */
  toTime(seconds) {
    const i = this.items.findIndex((m) => Number(m.ts) >= seconds);
    if (i < 0) this.toEnd();
    else this.toIndex(i);
  }
}
