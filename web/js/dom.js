// Small DOM helpers shared by the screens.

export const $ = (selector) => document.querySelector(selector);

// Escape text before putting it into innerHTML.
export function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (c) => map[c]);
}

export function showScreen(name) {
  for (const id of ['home', 'lesson', 'done']) $('#' + id).hidden = id !== name;
  window.scrollTo(0, 0);
}
