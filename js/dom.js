/** Creates an element. Children are nodes or strings, and strings are always text, never HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'data') Object.assign(el.dataset, value);
    else if (key === 'tip') el.dataset.tip = value; // Shown by hover.js
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

// 20x20 outline icons.
const PATHS = {
  hash: 'M8 3 6 17M14 3l-2 14M3.500 7.500h14M2.500 12.500h14',
  archive: 'M3 4h14v4H3zM4.500 8v8h11V8M8 11h4',
  home: 'M2.800 9 10 3l7.200 6M4.500 8v7a1.700 1.700 0 0 0 1.700 1.700h7.600a1.700 1.700 0 0 0 1.700-1.700V8M12.300 11.500h.01',
  person: 'M10 10.500a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM3.500 16.700c0-2.700 1.800-3.700 3.600-3.700h5.800c1.800 0 3.600 1 3.600 3.700z',
  directory: 'M5 2.800h10.500v14.400H5A1.700 1.700 0 0 1 3.300 15.500v-11A1.700 1.700 0 0 1 5 2.800zM10.200 9.300a1.900 1.900 0 1 0 0-3.800 1.900 1.900 0 0 0 0 3.800zM7 13.500c0-1.600 1.400-2.200 3.200-2.200s3.200.6 3.200 2.200',
  files: 'M6.500 14H5a2 2 0 0 1-2-2V4.500a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2M8.500 6H15a2 2 0 0 1 2 2v5l-4 4H8.500a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM13 17v-2.500a1.500 1.500 0 0 1 1.500-1.500H17',
  folder: 'M2.800 15V5a1.500 1.500 0 0 1 1.500-1.500h3.200l2 2.300h6.200A1.500 1.500 0 0 1 17.200 7.300V15a1.500 1.500 0 0 1-1.500 1.500H4.300A1.500 1.500 0 0 1 2.800 15zM2.800 8.500h14.400',
  pin: 'M12.200 2.800l5 5-1.500 1-2.200-.2-3 3 .2 3-1.500 1.500-6.700-6.700L4 7.900l3 .2 3-3-.2-1.300zM5.800 14.200 2.800 17.200',
  clock: 'M10 17.200a7.200 7.200 0 1 0 0-14.400 7.200 7.200 0 0 0 0 14.400zM10 6v4.300h3.200',
  help: 'M10 17.200a7.200 7.200 0 1 0 0-14.400 7.200 7.200 0 0 0 0 14.400zM7.900 8a2.100 2.100 0 1 1 3 1.900c-.6.3-.9.7-.9 1.400M10 13.700h.01',
  gear: 'M10 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8.600 2.800h2.800l.4 2 1.400.8 1.900-.7 1.400 2.400-1.500 1.300v1.600l1.500 1.300-1.400 2.400-1.900-.7-1.400.8-.4 2H8.600l-.4-2-1.400-.8-1.900.7-1.400-2.400L5 10.200V8.600L3.500 7.300l1.400-2.400 1.900.7 1.400-.8z',
  dots: 'M10 4.500h.01M10 10h.01M10 15.500h.01',
  right: 'M8 5l5 5-5 5',
  check: 'M4 10.500l4 4 8-9',
  copy: 'M7 6.500h8a1.500 1.500 0 0 1 1.500 1.500v8a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 16V8A1.500 1.500 0 0 1 7 6.500zM13.500 6.500V4A1.500 1.500 0 0 0 12 2.500H4A1.500 1.500 0 0 0 2.500 4v8A1.500 1.500 0 0 0 4 13.500h1.500',
  people: 'M7.500 9.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 16.500c0-3 2.500-4.500 5.500-4.500s5.500 1.500 5.500 4.500M13 3.800a3 3 0 0 1 0 5.400M15 12.300c1.800.6 3 2 3 4.200',
  search: 'M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zM13.500 13.500 17 17',
  back: 'M16 10H4M9 5l-5 5 5 5',
  forward: 'M4 10h12M11 5l5 5-5 5',
  close: 'M5 5l10 10M15 5 5 15',
  down: 'M5 8l5 5 5-5',
  arrowDown: 'M10 4v12M5 11l5 5 5-5',
  link: 'M8.500 11.500a3 3 0 0 0 4.200 0l3-3a3 3 0 0 0-4.200-4.200l-1 1M11.500 8.500a3 3 0 0 0-4.200 0l-3 3a3 3 0 0 0 4.200 4.200l1-1',
  thread: 'M10 3.500c4 0 7 2.500 7 6s-3 6-7 6c-.8 0-1.600-.1-2.300-.3L4 16.500l.8-3C3.700 12.500 3 11 3 9.500c0-3.500 3-6 7-6zM7 8.300h6M7 11h4',
  file: 'M5 2.500h6l4 4v11H5zM11 2.500v4h4',
  sun: 'M10 13.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM10 1.800v2M10 16.200v2M1.800 10h2M16.200 10h2M4.200 4.200l1.400 1.400M14.400 14.400l1.400 1.400M4.200 15.800l1.400-1.400M14.400 5.600l1.400-1.400',
  moon: 'M16.500 12A7 7 0 0 1 8 3.500 7 7 0 1 0 16.500 12z',
  refresh: 'M16 6.500A7 7 0 1 0 17 11M16.500 2.500v4.300h-4.300',
  trash: 'M4 5.500h12M8 5.500V3h4v2.500M5.500 5.500l.7 11.500h7.600l.7-11.500',
  upload: 'M10 13V3.500M6 7l4-4 4 4M3.500 12.500v4h13v-4',
  calendar: 'M3 5h14v12H3zM3 8.500h14M7 2.500V6M13 2.500V6',
};

const SVG = 'http://www.w3.org/2000/svg';
export function icon(name, size = 20) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', `icon i-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

let toastTimer;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), 2500);
}

export async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    window.prompt('Copy this link:', text);
  }
}

let closeOpenMenu = () => {};
/** Opens a popup next to an element. Items are {label, icon, run, note, checked} or a DOM node. */
export function openMenu(anchor, items, { align = 'left' } = {}) {
  closeOpenMenu();
  const menu = h('div', { class: 'menu', role: 'menu' });
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', keys, true);
    closeOpenMenu = () => {};
  };
  const outside = (e) => !menu.contains(e.target) && close();
  const keys = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      anchor.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const all = [...menu.querySelectorAll('button, input')];
      const next = all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      if (document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        all.at(next % all.length)?.focus();
      }
    }
  };
  for (const item of items.filter(Boolean)) {
    menu.append(
      item instanceof Node
        ? item
        : h(
            'button',
            { class: 'menu-item', role: 'menuitem', onclick: () => (close(), item.run()) },
            item.icon && icon(item.icon, 18),
            h('span', {}, item.label, item.note && h('small', {}, item.note)),
            item.checked && icon('check', 16),
          ),
    );
  }
  document.body.append(menu);
  const box = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: ht } = menu;
  const left = { left: box.left, center: box.left + box.width / 2 - w / 2, right: box.right - w }[align];
  menu.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
  menu.style.top = `${box.bottom + ht + 8 > innerHeight ? Math.max(8, box.top - ht - 4) : box.bottom + 4}px`;
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keys, true);
  closeOpenMenu = close;
  menu.querySelector('input, button')?.focus({ preventScroll: true });
  return close;
}

/** Opens a window over the page, like Slack's channel details. Returns a function that closes it. */
export function openDialog(title, body, { cls = '' } = {}) {
  const close = () => el.close();
  const el = h('dialog', { class: `dialog ${cls}`, 'aria-label': typeof title === 'string' ? title : 'Details', onclose: () => el.remove(), onclick: (e) => e.target === el && close() },
    h('div', { class: 'dialog-box' },
      h('header', { class: 'dialog-head' }, h('h2', {}, title), h('button', { class: 'tool', 'aria-label': 'Close', onclick: close }, icon('close', 20))),
      body));
  document.body.append(el);
  el.showModal();
  return close;
}

/** Tabs that swap a panel. Tabs are {id, label, count, icon, render}. */
export function tabs(list, current, { onPick } = {}) {
  const panel = h('div', { class: 'tab-panel' });
  const bar = h('div', { class: 'tabs', role: 'tablist' }, list.map((tab) =>
    h('button', { class: 'tab', role: 'tab', data: { tab: tab.id }, onclick: () => (onPick ? onPick(tab.id) : pick(tab.id)) },
      tab.icon && icon(tab.icon, 16), tab.label, tab.count != null && h('span', { class: 'tab-count' }, tab.count.toLocaleString()))));
  const pick = (id) => {
    const tab = list.find((t) => t.id === id) || list[0];
    for (const b of bar.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab.id));
    panel.replaceChildren(...[tab.render()].flat(Infinity).filter(Boolean));
  };
  pick(current);
  return { bar, panel };
}

/** Appends rows a batch at a time, with a button for the rest. */
export function batches(items, size, render, cls = '') {
  const rows = h('div', { class: cls });
  let shown = 0;
  const more = h('button', { class: 'secondary more', onclick: () => next() }, 'Show more');
  const next = () => {
    rows.append(...items.slice(shown, shown + size).map(render));
    shown += size;
    more.hidden = shown >= items.length;
  };
  next();
  return [rows, more];
}
