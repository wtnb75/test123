// Build the top page (index.html) that lists the published games.
//
// Usage: node scripts/build-index.mjs <out-dir> <game-dir>... [--labs <game-dir>...]
//
// Writes <out-dir>/index.html (the games before `--labs`) and, when `--labs` is given, <out-dir>/labs.html
// (the games after it; works in progress that are not on the top page). Games are given oldest first
// (the order they were added to Taskfile.yml) and listed newest first.
//
// Each card is made from the game's package.json: the `index` field ({ name, title, summary, tags }) when present
// (`name` is the game's name, `title` the subtitle (character + line), `summary` the one-line description),
// otherwise the directory name and `description`. `index.en` holds the English versions of those fields (same shape;
// `tags` is in the same order as `index.tags`); a missing field falls back to Japanese. When the browser has a saved
// best record for a game (`<game-dir>.best`, the shared/best-store shape), the page shows its `label` (and the date it
// was set) on that game's card. A button at the bottom of each page removes the best records of every listed game
// (both pages) after a confirmation.
//
// One page serves both Japanese and English: the static HTML is Japanese (so it stays readable without JavaScript),
// and a script swaps the text to the language saved in localStorage, or else to the browser's language (Japanese when
// it starts with `ja`, English otherwise). A button at the top right switches the language and saves the choice.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const escapeHtml = (text) =>
    String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The text of `en` when it is a non-empty string, otherwise `ja` (a missing translation falls back to Japanese). */
const pickText = (en, ja) => (typeof en === 'string' && en !== '' ? en : ja);

/** The card data for one game directory. `en` is the English text aligned with the Japanese fields (falling back to Japanese). */
export const cardOf = (dir, root = '.') => {
    const pkg = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
    const info = pkg.index ?? {};
    const enInfo = typeof info.en === 'object' && info.en !== null ? info.en : {};
    const name = info.name ?? dir;
    const title = info.title ?? '';
    const summary = info.summary ?? pkg.description ?? '';
    const tags = Array.isArray(info.tags) ? info.tags : [];
    const enTags = Array.isArray(enInfo.tags) ? enInfo.tags : [];
    return {
        dir,
        name,
        title,
        summary,
        tags,
        en: {
            name: pickText(enInfo.name, name),
            title: pickText(enInfo.title, title),
            summary: pickText(enInfo.summary, summary),
            tags: tags.map((tag, i) => pickText(enTags[i], tag)),
        },
    };
};

/**
 * A game's saved best record as `{ label, date }`, or null when there is none. `date` is the `YYYY-MM-DD`
 * the record was set, or null when it has none (records saved before the date existed, or a malformed one).
 * Reads the `shared/best-store` shape (`{ score: finite number, label: string, date?: string }`); anything else is
 * "no record". Keep the conditions in step with `parseBest` there.
 * This function is embedded in the page as-is (via toString), so it must not use anything outside itself.
 */
export const readBest = (getItem, key) => {
    try {
        const v = JSON.parse(getItem(key));
        if (typeof v !== 'object' || v === null) return null;
        if (typeof v.score !== 'number' || !Number.isFinite(v.score) || typeof v.label !== 'string') return null;
        if (v.label === '') return null;
        const date = typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : null;
        return { label: v.label, date };
    } catch {
        return null;
    }
};

/**
 * The text of a card's best badge: the label, then the date short ("11/3"; with the year, "2025/11/3", when it is
 * not `year`). A record without a date shows the label only.
 * Embedded in the page as-is (via toString), so it must not use anything outside itself.
 */
export const formatBest = (best, year) => {
    if (best.date === null) return best.label;
    const [y, m, d] = best.date.split('-').map(Number);
    return `${best.label} · ${y === year ? '' : `${y}/`}${m}/${d}`;
};

/**
 * True for a key that holds a best record of one of `dirs`: `<dir>.best`, `<dir>.best.<sub>` (per map or mode),
 * `<dir>.<n>.best` (per digit count), `<dir>-stage<n>.best` (per stage) or `<dir>-spell.best` (the legacy spell key). Stats, settings and other saves do not match.
 * Embedded in the page as-is (via toString), so it must not use anything outside itself.
 */
export const isBestKey = (key, dirs) =>
    dirs.some((dir) => {
        if (key === `${dir}.best` || key === `${dir}-spell.best`) return true;
        if (key.startsWith(`${dir}.best.`)) return true;
        if (!key.endsWith('.best')) return false;
        return [`${dir}.`, `${dir}-stage`].some(
            (prefix) => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length, -'.best'.length))
        );
    });

/**
 * Removes every best record of `dirs` from `storage`. A record that cannot be removed is left as it is.
 * Embedded in the page as-is (via toString); it uses `isBestKey` only.
 */
export const clearBests = (storage, dirs) => {
    let keys;
    try {
        // Listed first: removing while walking the indexes would skip keys.
        keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => isBestKey(k, dirs));
    } catch {
        return;
    }
    for (const key of keys) {
        try {
            storage.removeItem(key);
        } catch {
            // Keep going: the redraw shows what is still saved.
        }
    }
};

/**
 * Draws every card's badge from storage, hiding the ones that have no record.
 * Embedded in the page as-is (via toString); it uses `readBest` and `formatBest` only.
 */
export const showBests = (doc, getItem, year) => {
    for (const li of doc.querySelectorAll('li[data-best-key]')) {
        const badge = li.querySelector('.best');
        if (!badge) continue;
        const best = readBest(getItem, li.dataset.bestKey);
        badge.textContent = best === null ? '' : '🏆 ' + formatBest(best, year);
        badge.hidden = best === null;
    }
};

/**
 * Shows the reset button when storage can be used. A confirmed press removes the records and calls `redraw`,
 * also when some removals failed, so the badges match what is still saved. `confirmText` is `{ ja, en }`; the
 * question follows the page's current `lang` attribute (set by the language script).
 * Embedded in the page as-is (via toString); it uses `clearBests` only.
 */
export const setupReset = (doc, getStorage, ask, dirs, redraw, confirmText) => {
    let storage = null;
    try {
        storage = getStorage();
    } catch {
        // Blocked: leave the button hidden.
    }
    const button = doc.querySelector('.reset');
    if (!storage || !button) return;
    button.addEventListener('click', () => {
        const lang = doc.documentElement.lang === 'ja' ? 'ja' : 'en';
        const message = confirmText[lang] ?? confirmText.ja;
        if (!ask(message)) return;
        clearBests(storage, dirs);
        redraw();
    });
    button.hidden = false;
};

/**
 * The fixed text of the listing pages. Each entry is `{ ja, en }`; the page shows `ja` by default and the
 * language script swaps it for `en`. `switchLabel` is what the switch button says in each language (the
 * language it switches to, not the current one).
 */
export const UI_TEXT = {
    filterLabel: { ja: 'タグで絞り込み', en: 'Filter by tag' },
    all: { ja: 'すべて', en: 'All' },
    empty: { ja: '条件に合うゲームはありません。', en: 'No games match.' },
    reset: { ja: '記録をすべて消す', en: 'Clear all records' },
    confirm: {
        ja: 'すべてのゲームのベスト記録を消します。元に戻せません。よろしいですか？',
        en: "This clears every game's best record. It cannot be undone. Continue?",
    },
    switchLabel: { ja: 'EN', en: '日本語' },
    switchAria: { ja: 'Switch to English', en: '日本語に切り替える' },
};

/** `data-ja` / `data-en` attributes for a `{ ja, en }` text (Japanese when `en` is missing). */
const textAttrs = (text) =>
    `data-ja="${escapeHtml(text.ja ?? '')}" data-en="${escapeHtml(text.en ?? text.ja ?? '')}"`;

/** `data-aria-ja` / `data-aria-en` attributes for a `{ ja, en }` aria-label. */
const ariaAttrs = (text) =>
    `data-aria-ja="${escapeHtml(text.ja ?? '')}" data-aria-en="${escapeHtml(text.en ?? text.ja ?? '')}"`;

const enOf = (card, field) => (typeof card.en?.[field] === 'string' && card.en[field] !== '' ? card.en[field] : card[field]);

const cardTagEn = (card, tag, i) => (typeof card.en?.tags?.[i] === 'string' && card.en.tags[i] !== '' ? card.en.tags[i] : tag);

const cardHtml = (card) => {
    const nameEn = enOf(card, 'name');
    const titleEn = enOf(card, 'title');
    const summaryEn = enOf(card, 'summary');
    const subtitle = card.title || titleEn
        ? `\n          <span class="subtitle" ${textAttrs({ ja: card.title, en: titleEn })}>${escapeHtml(card.title)}</span>`
        : '';
    const tags = card.tags
        .map((t, i) => {
            const en = cardTagEn(card, t, i);
            return `<span class="tag" data-tag="${escapeHtml(t)}" ${textAttrs({ ja: t, en })}>${escapeHtml(t)}</span>`;
        })
        .join('');
    return `      <li data-tags="${escapeHtml(JSON.stringify(card.tags))}" data-best-key="${escapeHtml(card.dir)}.best">
        <a href="${escapeHtml(card.dir)}/">
          <span class="head">
            <span class="name" ${textAttrs({ ja: card.name, en: nameEn })}>${escapeHtml(card.name)}</span>
            <span class="path">/${escapeHtml(card.dir)}/</span>
          </span>${subtitle}
          <span class="best" hidden></span>
          <span class="summary" ${textAttrs({ ja: card.summary, en: summaryEn })}>${escapeHtml(card.summary)}</span>
          <span class="tags">${tags}</span>
        </a>
      </li>`;
};

const STYLE = `
    :root {
      --bg-1: #e7f5ff;
      --bg-2: #fff4e6;
      --card: #ffffffcc;
      --text: #1f2937;
      --muted: #6b7280;
      --accent: #0f766e;
      --ring: #99f6e4;
      --radius: 16px;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      color: var(--text);
      background:
        radial-gradient(circle at 20% 10%, #ffffff 0%, transparent 35%),
        radial-gradient(circle at 90% 90%, #fff 0%, transparent 30%),
        linear-gradient(135deg, var(--bg-1), var(--bg-2));
      font-family: "Avenir Next", "Hiragino Sans", "Yu Gothic", sans-serif;
    }

    .page {
      width: min(920px, calc(100% - 2rem));
      margin: 3rem auto;
      padding: 2rem;
      border-radius: calc(var(--radius) + 6px);
      background: var(--card);
      border: 1px solid #ffffff;
      box-shadow: 0 20px 50px #0f172a1f;
      backdrop-filter: blur(8px);
    }

    h1 {
      margin: 0 0 0.5rem;
      font-size: clamp(1.6rem, 3vw, 2.2rem);
      letter-spacing: 0.01em;
    }

    .lead {
      margin: 0 0 1.4rem;
      color: var(--muted);
      font-size: 0.98rem;
    }

    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 0.85rem;
    }

    li {
      display: flex;
    }

    a {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 100%;
      text-decoration: none;
      color: inherit;
      padding: 0.95rem 1rem;
      border-radius: var(--radius);
      border: 1px solid #e5e7eb;
      background: #fff;
      transition: transform 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
    }

    a:hover {
      transform: translateY(-1px);
      border-color: var(--ring);
      box-shadow: 0 10px 22px #0f766e22;
    }

    a:focus-visible {
      outline: 3px solid var(--ring);
      outline-offset: 2px;
    }

    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .name {
      font-weight: 700;
      font-size: 1.1rem;
    }

    .subtitle {
      color: var(--accent);
      font-size: 0.92rem;
      font-weight: 700;
      line-height: 1.4;
    }

    .path {
      color: var(--muted);
      font-size: 0.8rem;
    }

    .best {
      align-self: flex-start;
      padding: 0.1rem 0.55rem;
      border-radius: 999px;
      background: var(--accent);
      color: #fff;
      font-size: 0.8rem;
      font-weight: 700;
    }

    .summary {
      font-size: 0.92rem;
      line-height: 1.55;
    }

    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: auto;
    }

    .tag {
      padding: 0.1rem 0.55rem;
      border-radius: 999px;
      background: #f0fdfa;
      border: 1px solid var(--ring);
      color: var(--accent);
      font-size: 0.78rem;
    }

    .toolbar {
      display: flex;
      justify-content: flex-end;
      margin: -0.5rem 0 0.25rem;
    }

    .lang {
      min-height: 44px;
      min-width: 44px;
      padding: 0.25rem 0.9rem;
    }

    .filter {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin: 0 0 1.2rem;
    }

    .chip {
      padding: 0.25rem 0.8rem;
      border-radius: 999px;
      border: 1px solid var(--ring);
      background: #fff;
      color: var(--accent);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
    }

    .chip[aria-pressed="true"] {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }

    .chip:focus-visible {
      outline: 3px solid var(--ring);
      outline-offset: 2px;
    }

    [hidden] {
      display: none !important;
    }

    .empty {
      color: var(--muted);
    }

    .danger {
      margin: 1.4rem 0 0;
    }

    .reset {
      min-height: 44px;
      border-color: #fca5a5;
      color: #b91c1c;
    }

    .nav {
      margin: 1.4rem 0 0;
      font-size: 0.92rem;
    }

    .nav a {
      display: inline;
      width: auto;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent);
      text-decoration: underline;
    }

    .nav a:hover {
      transform: none;
      box-shadow: none;
    }

    @media (max-width: 640px) {
      .page {
        margin: 1.25rem auto;
        padding: 1.2rem;
      }
    }
`;

/** The distinct tags of `cards`, in order of first appearance. */
export const tagsOf = (cards) => [...new Set(cards.flatMap((card) => card.tags))];

// Shows each card's saved best record (localStorage `<game-dir>.best`, see shared/best-store) and wires the
// reset button. Cards without a record, and environments where localStorage cannot be read, show nothing.
// Badges are redrawn on pageshow (back/forward cache) and storage (another tab).
const bestScript = (dirs) => `
    const readBest = ${readBest.toString()};
    const formatBest = ${formatBest.toString()};
    const showBests = ${showBests.toString()};
    const isBestKey = ${isBestKey.toString()};
    const clearBests = ${clearBests.toString()};
    const setupReset = ${setupReset.toString()};
    (() => {
      let storage = null;
      try { storage = window.localStorage; } catch { /* blocked: show nothing */ }
      if (!storage) return;
      const redraw = () => showBests(document, (k) => storage.getItem(k), new Date().getFullYear());
      redraw();
      window.addEventListener('pageshow', redraw);
      window.addEventListener('storage', redraw);
      setupReset(document, () => storage, (message) => window.confirm(message), ${JSON.stringify(dirs)}, redraw, ${JSON.stringify(UI_TEXT.confirm)});
    })();
`;

// Narrows the cards to the ones that have every selected tag. The selection is kept in the URL hash
// (`#tag=a,b`). Without JavaScript the filter bar stays hidden and every card is shown.
const SCRIPT = `
    (() => {
      const bar = document.querySelector('.filter');
      const items = [...document.querySelectorAll('li[data-tags]')];
      const empty = document.querySelector('.empty');
      const chips = [...bar.querySelectorAll('.chip[data-tag]')];
      const known = new Set(chips.map((chip) => chip.dataset.tag));
      const selected = new Set();
      const fromHash = () => {
        const m = /^#tag=(.*)$/.exec(location.hash);
        selected.clear();
        if (!m) return;
        let value = '';
        try { value = decodeURIComponent(m[1]); } catch { /* unreadable (hand-edited or cut off): no filter */ }
        value.split(',').filter((t) => known.has(t)).forEach((t) => selected.add(t));
      };
      const render = () => {
        let shown = 0;
        for (const li of items) {
          const tags = JSON.parse(li.dataset.tags);
          const ok = [...selected].every((t) => tags.includes(t));
          li.hidden = !ok;
          if (ok) shown += 1;
        }
        for (const chip of chips) chip.setAttribute('aria-pressed', String(selected.has(chip.dataset.tag)));
        bar.querySelector('.chip-all').setAttribute('aria-pressed', String(selected.size === 0));
        empty.hidden = shown > 0;
      };
      const save = () => {
        const hash = selected.size ? '#tag=' + encodeURIComponent([...selected].join(',')) : location.pathname + location.search;
        history.replaceState(null, '', hash);
      };
      bar.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        if (chip.dataset.tag === undefined) selected.clear();
        else if (selected.has(chip.dataset.tag)) selected.delete(chip.dataset.tag);
        else selected.add(chip.dataset.tag);
        save();
        render();
      });
      window.addEventListener('hashchange', () => { fromHash(); render(); });
      bar.hidden = false;
      fromHash();
      render();
    })();
`;

/**
 * The language to show first: a saved `ja` / `en` wins; otherwise Japanese when the browser's first
 * preferred language starts with `ja`, English for anything else.
 * Embedded in the page as-is (via toString); it uses nothing outside itself.
 */
export const initialLang = (saved, languages) => {
    if (saved === 'ja' || saved === 'en') return saved;
    const first = Array.isArray(languages) && typeof languages[0] === 'string' ? languages[0] : '';
    return /^ja(?:-|$)/i.test(first) ? 'ja' : 'en';
};

/**
 * Applies `lang` to the page: sets `<html lang>`, swaps every `[data-ja]` element's text to its
 * `data-ja` / `data-en` attribute (which reaches `<title>` too), and every `[data-aria-ja]`
 * element's `aria-label`. `data-ja` / `data-en` hold the text shown while the page is in Japanese /
 * English. Tag keys (`data-tag`, `#tag=`) are never touched, only the text shown.
 * Embedded in the page as-is (via toString); it uses nothing outside itself.
 */
export const applyLang = (doc, lang) => {
    doc.documentElement.lang = lang;
    for (const el of doc.querySelectorAll('[data-ja]')) {
        const text = el.getAttribute(lang === 'ja' ? 'data-ja' : 'data-en');
        if (text !== null) el.textContent = text;
    }
    for (const el of doc.querySelectorAll('[data-aria-ja]')) {
        const label = el.getAttribute(lang === 'ja' ? 'data-aria-ja' : 'data-aria-en');
        if (label !== null) el.setAttribute('aria-label', label);
    }
};

/**
 * Shows the saved language (or the browser's), wires the switch button, and saves each choice in
 * `localStorage` (`index.lang`). Without storage the page still switches; the choice just lasts
 * for this page. The button stays hidden without the script (it could not switch anything).
 * Embedded in the page as-is (via toString); it uses `initialLang` and `applyLang` only.
 */
export const setupLang = (doc, storage, languages) => {
    const key = 'index.lang';
    let saved = null;
    try {
        saved = storage === null ? null : storage.getItem(key);
    } catch {
        // Storage is blocked: start from the browser language and do not save.
    }
    let lang = initialLang(saved, languages);
    const set = (next) => {
        lang = next;
        applyLang(doc, lang);
    };
    set(lang);
    const button = doc.querySelector('.lang');
    if (!button) return;
    button.hidden = false;
    button.addEventListener('click', () => {
        set(lang === 'ja' ? 'en' : 'ja');
        try {
            if (storage !== null) storage.setItem(key, lang);
        } catch {
            // Not saved: the choice lasts for this page.
        }
    });
};

const langScript = `
    const initialLang = ${initialLang.toString()};
    const applyLang = ${applyLang.toString()};
    const setupLang = ${setupLang.toString()};
    (() => {
      let storage = null;
      try { storage = window.localStorage; } catch { /* blocked: choose from the browser language */ }
      const languages = Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
      setupLang(document, storage, languages);
    })();
`;

const filterHtml = (cards) => {
    const tags = tagsOf(cards);
    if (tags.length === 0) return '';
    const enTags = new Map();
    for (const card of cards) {
        card.tags.forEach((tag, i) => {
            const en = cardTagEn(card, tag, i);
            if (en !== tag && !enTags.has(tag)) enTags.set(tag, en);
        });
    }
    const label = UI_TEXT.filterLabel;
    const all = UI_TEXT.all;
    return `    <div class="filter" role="group" aria-label="${escapeHtml(label.ja)}" ${ariaAttrs(label)} hidden>
      <button type="button" class="chip chip-all" aria-pressed="true" ${textAttrs(all)}>${escapeHtml(all.ja)}</button>
${tags.map((t) => `      <button type="button" class="chip" data-tag="${escapeHtml(t)}" ${textAttrs({ ja: t, en: enTags.get(t) ?? t })} aria-pressed="false">${escapeHtml(t)}</button>`).join('\n')}
    </div>
`;
};

/**
 * One listing page for `cards`, with both Japanese and English text (Japanese by default; the
 * language script switches it).
 * `page` is { title, lead, link } where title and lead are `{ ja, en }` and `link` is
 * ({ href, text: { ja, en } } or null); `link` is shown below the list.
 * `resetDirs` are the games whose records the reset button removes: the games of every page.
 */
export const pageHtml = (cards, page, resetDirs = cards.map((card) => card.dir)) => `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title ${textAttrs(page.title)}>${escapeHtml(page.title.ja)}</title>
  <style>${STYLE}  </style>
</head>
<body>
  <main class="page">
    <div class="toolbar"><button type="button" class="chip lang" hidden ${textAttrs(UI_TEXT.switchLabel)} ${ariaAttrs(UI_TEXT.switchAria)}>${escapeHtml(UI_TEXT.switchLabel.ja)}</button></div>
    <h1 ${textAttrs(page.title)}>${escapeHtml(page.title.ja)}</h1>
    <p class="lead" ${textAttrs(page.lead)}>${escapeHtml(page.lead.ja)}</p>
${filterHtml(cards)}    <ul>
${cards.map(cardHtml).join('\n')}
    </ul>
    <p class="empty" hidden ${textAttrs(UI_TEXT.empty)}>${escapeHtml(UI_TEXT.empty.ja)}</p>
${page.link ? `    <p class="nav"><a href="${escapeHtml(page.link.href)}" ${textAttrs(page.link.text)}>${escapeHtml(page.link.text.ja)}</a></p>\n` : ''}    <p class="danger"><button type="button" class="chip reset" hidden ${textAttrs(UI_TEXT.reset)}>${escapeHtml(UI_TEXT.reset.ja)}</button></p>
  </main>
  <script>${bestScript(resetDirs)}  </script>
  <script>${SCRIPT}  </script>
  <script>${langScript}  </script>
</body>
</html>
`;

export const TOP_PAGE = {
    title: { ja: 'test 123', en: 'test 123' },
    lead: {
        ja: '公開中のゲーム一覧。カードを選ぶと、そのゲームのページを開けます。',
        en: 'Published games. Pick a card to open its page.',
    },
    link: { href: 'labs.html', text: { ja: '試作・実験作はこちら', en: 'Work in progress and experiments' } },
};

export const LABS_PAGE = {
    title: { ja: 'test 123 / 試作・実験作', en: 'test 123 / Labs' },
    lead: {
        ja: 'まだ作りこみの途中のゲーム。遊べますが、挙動やバランスは変わるかもしれません。',
        en: 'Games still in progress. You can play them, but behavior and balance may change.',
    },
    link: { href: './', text: { ja: '公開中のゲーム一覧へ戻る', en: 'Back to the game list' } },
};

/**
 * Splits CLI arguments (oldest first) into the top-page games and the labs games (those after `--labs`),
 * each newest first.
 */
export const splitArgs = (args) => {
    const i = args.indexOf('--labs');
    const games = i < 0 ? args : args.slice(0, i);
    const labs = i < 0 ? [] : args.slice(i + 1);
    return { games: [...games].reverse(), labs: [...labs].reverse() };
};

const [out, ...rest] = process.argv.slice(2);
if (out && rest.length > 0) {
    const { games, labs } = splitArgs(rest);
    mkdirSync(out, { recursive: true });
    const top = labs.length > 0 ? TOP_PAGE : { ...TOP_PAGE, link: null };
    const all = [...games, ...labs];
    writeFileSync(join(out, 'index.html'), pageHtml(games.map((d) => cardOf(d)), top, all));
    if (labs.length > 0) {
        writeFileSync(join(out, 'labs.html'), pageHtml(labs.map((d) => cardOf(d)), LABS_PAGE, all));
    }
}
