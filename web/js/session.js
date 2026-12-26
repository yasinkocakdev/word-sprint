// The data every screen shares: the word list and the learner's saved state.
import { loadState, saveState, onOtherTabSave } from './storage.js';
import { $ } from './dom.js';

export const session = { words: [], state: loadState() };

// Save after every change. If the browser refuses, tell the learner instead of losing work silently.
export function save() {
  $('#saveWarning').hidden = saveState(session.state);
}

// Another tab saved: use its data, so two open tabs never overwrite each other.
export function followOtherTabs(onChange) {
  onOtherTabSave((state) => {
    session.state = state;
    onChange();
  });
}
