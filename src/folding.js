/**
 * Fold arrows on the numbered parameter sections. Each `[data-fold]` section
 * gets an arrow button in its title; clicking the title folds the section to
 * just its title. Folded sections are remembered in this browser's
 * localStorage (a UI preference, not part of any scenario).
 */
export const FOLD_STORAGE_KEY = 'retirementPlanner_foldedSections';

function storage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}

/** Keys of the sections folded last time; an unreadable value counts as none. */
export function loadFolded(target = storage()) {
  try {
    const saved = JSON.parse(target?.getItem(FOLD_STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveFolded(folded, target = storage()) {
  try {
    target?.setItem(FOLD_STORAGE_KEY, JSON.stringify([...folded]));
  } catch {
    // Fold state is a convenience; the panel still works if it can't be stored.
  }
}

function setFolded(section, folded) {
  section.classList.toggle('folded', folded);
  const button = section.querySelector(':scope > .section-title .fold-toggle');
  if (button) button.setAttribute('aria-expanded', String(!folded));
}

/** Add fold arrows to every `[data-fold]` section under root and restore their state. */
export function initFolding(root) {
  const folded = loadFolded();
  root.querySelectorAll('[data-fold]').forEach(section => {
    const key = section.dataset.fold;
    const title = section.querySelector(':scope > .section-title');
    if (!title) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'fold-toggle';
    button.setAttribute('aria-label', `Fold or unfold ${title.textContent.trim()}`);
    title.prepend(button);
    title.classList.add('foldable');
    title.addEventListener('click', () => {
      const fold = !section.classList.contains('folded');
      setFolded(section, fold);
      if (fold) folded.add(key); else folded.delete(key);
      saveFolded(folded);
    });
    setFolded(section, folded.has(key));
  });
}

/** Unfold the section holding `el` (e.g. a control with a validation error). */
export function unfoldSectionOf(el) {
  const section = el?.closest?.('[data-fold].folded');
  if (!section) return;
  setFolded(section, false);
  const folded = loadFolded();
  folded.delete(section.dataset.fold);
  saveFolded(folded);
}
