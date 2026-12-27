// Slack-style tooltips, and the small profile card shown while pointing at a person.
//   data-tip="text"      a tooltip, with a large emoji above it if data-emoji is set
//   data-user="U123"     a profile card

import { h } from './dom.js';

let tip, card, timer, over;

const hideTip = () => {
  over = null;
  tip = tip?.remove();
};
const hideCard = () => {
  clearTimeout(timer);
  card = card?.remove();
};

function place(el, anchor, above) {
  document.body.append(el);
  const a = anchor.getClientRects()[0] || anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: ht } = el;
  const up = above ? a.top - ht - 8 > 0 : a.bottom + ht + 8 > innerHeight;
  const middle = a.left + a.width / 2;
  const left = Math.max(8, Math.min(above ? middle - w / 2 : a.left, innerWidth - w - 8));
  el.style.left = `${left}px`;
  el.style.top = `${up ? a.top - ht - 8 : a.bottom + 8}px`;
  el.classList.toggle('below', !up);
  el.style.setProperty('--arrow', `${Math.max(10, Math.min(middle - left, w - 10))}px`);
}

function showTip(el) {
  hideTip();
  if (!el.dataset.tip) return;
  tip = h('div', { class: 'tip', role: 'tooltip' }, el.dataset.emoji && h('span', { class: 'tip-emoji emoji' }, el.dataset.emoji), el.dataset.tip);
  place(tip, el, true);
}

export function setupHover(profileCard) {
  addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || !(e.target instanceof Element)) return;
    const target = e.target.closest('[data-tip]');
    if (target !== over) {
      if (target) showTip(target);
      else hideTip();
      over = target;
    }
    const person = e.target.closest('[data-user]');
    if (card?.contains(e.target)) return clearTimeout(timer);
    if (person && person === card?.anchor) return clearTimeout(timer);
    clearTimeout(timer);
    if (person) {
      timer = setTimeout(() => {
        hideCard();
        const body = person.isConnected && profileCard(person.dataset.user, hideCard);
        if (!body) return;
        card = h('div', { class: 'hover-card' }, body);
        card.anchor = person;
        place(card, person, false);
      }, 500);
    } else if (card) timer = setTimeout(hideCard, 250); // Time to move the pointer onto the card.
  });
  addEventListener('focusin', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el?.matches(':focus-visible')) showTip(el);
    else hideTip();
  });
  addEventListener('pointerdown', (e) => {
    hideTip();
    if (!card?.contains(e.target)) hideCard();
  }, true);
  // Reactions have no action of their own, so a tap shows who reacted.
  addEventListener('click', (e) => {
    const el = e.target.closest?.('.reaction');
    if (el) showTip(el);
  });
  addEventListener('scroll', () => (hideTip(), hideCard()), true);
  addEventListener('keydown', () => (hideTip(), hideCard()), true);
}
