// Small DOM helpers shared by the screens.

export const $ = (selector) => document.querySelector(selector);

// Escape text before putting it into innerHTML.
export function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (c) => map[c]);
}

// Changes the text only when it is different. Replacing the text of a button while it is being
// pressed makes Safari drop the click.
export function setText(selector, text) {
  const el = $(selector);
  if (el.textContent !== text) el.textContent = text;
}

export function showScreen(name) {
  for (const id of ['home', 'lesson', 'done']) $('#' + id).hidden = id !== name;
  window.scrollTo(0, 0);
}
