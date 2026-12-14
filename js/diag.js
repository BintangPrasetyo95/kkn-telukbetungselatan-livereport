// The export log: a timestamped line for every stage an export goes through (fonts, logos, calendar, photo, each video
// layer, the clip's details, the path chosen and why, progress, errors), shown in a collapsible panel so a stalled
// export explains itself. It holds only technical facts (codecs, sizes, timings), never the file's name or content.

const MAX_LINES = 400;

/**
 * @param {{details: HTMLDetailsElement|null, pre: HTMLElement|null, summary?: HTMLElement|null, copy?: HTMLElement|null}} els
 */
export function createDiag({ details, pre, summary = null, copy = null }) {
  /** @type {string[]} */
  const lines = [];
  let started = performance.now();
  let last = '';

  const render = () => {
    if (pre) {
      pre.textContent = lines.join('\n');
      pre.scrollTop = pre.scrollHeight;
    }
  };

  const api = {
    /** Starts a fresh log (a new export). */
    reset(title = '') {
      lines.length = 0;
      started = performance.now();
      last = '';
      if (details) details.hidden = false;
      if (title) api.add(title);
      else render();
    },
    /** @param {string} message */
    add(message) {
      const t = ((performance.now() - started) / 1000).toFixed(1).padStart(6, ' ');
      lines.push(`[${t}s] ${message}`);
      if (lines.length > MAX_LINES) lines.splice(1, lines.length - MAX_LINES);
      last = message;
      if (summary) summary.textContent = `Export log: ${message}`;
      render();
    },
    /** Opens the panel (used when something went wrong). */
    open() { if (details) { details.hidden = false; details.open = true; } },
    text: () => lines.join('\n'),
    lines: () => lines.slice(),
    last: () => last,
  };

  copy?.addEventListener('click', async () => {
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Copied';
    } catch {
      // no clipboard permission: select the text so it can be copied by hand
      if (pre) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      copy.textContent = 'Select and copy';
    }
    setTimeout(() => { copy.textContent = 'Copy log'; }, 2000);
  });

  return api;
}
