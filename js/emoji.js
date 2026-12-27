import data from './emoji-data.js';

let table;
/** Unicode for a Slack emoji name, or null for a workspace's custom emoji. */
export function emojiChar(name) {
  table ||= new Map(data.split('|').map((pair) => pair.split(' ')));
  const [base, tone] = String(name).split('::skin-tone-');
  const code = table.get(base);
  if (!code) return null;
  const points = code.split('-').map((p) => parseInt(p, 16));
  if (tone >= 2 && tone <= 6) {
    if (points[1] === 0xfe0f) points.splice(1, 1);
    points.splice(1, 0, 0x1f3fb + Number(tone) - 2);
  }
  return String.fromCodePoint(...points);
}
