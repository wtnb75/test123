import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
    LABS_PAGE,
    TOP_PAGE,
    UI_TEXT,
    applyLang,
    cardOf,
    clearBests,
    formatBest,
    initialLang,
    isBestKey,
    pageHtml,
    readBest,
    setupLang,
    setupReset,
    showBests,
    splitArgs,
    tagsOf,
} from './build-index.mjs';

const card = (dir, tags, summary = '') => ({ dir, name: dir, title: '', summary, tags });

test('pageHtml shows the name as the heading and the title as the subtitle', () => {
    const html = pageHtml([{ ...card('a', []), name: 'ゲーム名', title: '歩「やあ」' }], TOP_PAGE);
    assert.match(html, /class="name"[^>]*>ゲーム名</);
    assert.match(html, /class="subtitle"[^>]*>歩「やあ」</);
});

test('pageHtml omits the subtitle when the card has no title', () => {
    assert.ok(!pageHtml([card('a', [])], TOP_PAGE).includes('<span class="subtitle">'));
});

test('tagsOf collects distinct tags in order of first appearance', () => {
    const cards = [card('a', ['パズル', 'タッチ']), card('b', ['タッチ', 'キーボード'])];
    assert.deepEqual(tagsOf(cards), ['パズル', 'タッチ', 'キーボード']);
});

test('splitArgs lists the newest game first and separates the labs games after --labs', () => {
    assert.deepEqual(splitArgs(['a', 'b', '--labs', 'c', 'd']), { games: ['b', 'a'], labs: ['d', 'c'] });
});

test('splitArgs without --labs has no labs games', () => {
    assert.deepEqual(splitArgs(['a', 'b']), { games: ['b', 'a'], labs: [] });
});

test('pageHtml keeps the given card order and links to the other page', () => {
    const html = pageHtml([card('new', ['x']), card('old', ['x'])], TOP_PAGE);
    assert.ok(html.indexOf('href="new/"') < html.indexOf('href="old/"'));
    assert.match(html, /href="labs\.html"/);
});

test('pageHtml renders one filter chip per tag and tags every card', () => {
    const html = pageHtml([card('a', ['パズル']), card('b', ['パズル', 'タッチ'])], LABS_PAGE);
    assert.equal(html.match(/class="chip" data-tag=/g).length, 2);
    assert.match(html, /data-tags="\[&quot;パズル&quot;,&quot;タッチ&quot;\]"/);
});

test('pageHtml escapes summaries', () => {
    const html = pageHtml([card('a', [], '<b>x</b>')], TOP_PAGE);
    assert.ok(!html.includes('<b>x</b>'));
    assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
});

const getter = (value) => () => value;

test('readBest returns the label and date of a best-store value', () => {
    assert.deepEqual(readBest(getter('{"score":8,"label":"WAVE 8","date":"2026-11-03"}'), 'a.best'), {
        label: 'WAVE 8',
        date: '2026-11-03',
    });
});

test('readBest returns a null date for a record saved before the date existed', () => {
    assert.deepEqual(readBest(getter('{"score":8,"label":"WAVE 8"}'), 'a.best'), { label: 'WAVE 8', date: null });
});

test('readBest drops a malformed date but keeps the record', () => {
    for (const date of ['20261103', '"yesterday"', '"2026-11-03T10:00"', 'null']) {
        const raw = `{"score":8,"label":"WAVE 8","date":${date}}`;
        assert.deepEqual(readBest(getter(raw), 'a.best'), { label: 'WAVE 8', date: null }, date);
    }
});

test('readBest passes the key to the getter', () => {
    const seen = [];
    readBest((k) => (seen.push(k), null), 'a.best');
    assert.deepEqual(seen, ['a.best']);
});

test('readBest treats a missing, broken or wrongly shaped value as no record', () => {
    for (const raw of [null, '', 'x{', '5', 'null', '{"score":"8","label":"x"}', '{"score":null,"label":"x"}', '{"score":1}', '{"score":1,"label":3}', '{"score":1,"label":""}']) {
        assert.equal(readBest(getter(raw), 'a.best'), null, String(raw));
    }
});

test('readBest returns null when reading throws', () => {
    const boom = () => {
        throw new Error('denied');
    };
    assert.equal(readBest(boom, 'a.best'), null);
});

test('formatBest shows the label alone when there is no date', () => {
    assert.equal(formatBest({ label: 'WAVE 8', date: null }, 2026), 'WAVE 8');
});

test('formatBest shows month/day without leading zeros for this year', () => {
    assert.equal(formatBest({ label: 'WAVE 8', date: '2026-01-05' }, 2026), 'WAVE 8 · 1/5');
    assert.equal(formatBest({ label: 'WAVE 8', date: '2026-11-03' }, 2026), 'WAVE 8 · 11/3');
});

test('formatBest adds the year when the record is from another year', () => {
    assert.equal(formatBest({ label: 'WAVE 8', date: '2025-12-31' }, 2026), 'WAVE 8 · 2025/12/31');
});

test('pageHtml gives every card its best key and an empty hidden badge, and embeds the reader', () => {
    const html = pageHtml([card('bouncewave', [])], TOP_PAGE);
    assert.match(html, /data-best-key="bouncewave\.best"/);
    assert.match(html, /<span class="best" hidden><\/span>/);
    assert.match(html, /const readBest = /);
    assert.match(html, /const formatBest = /);
});

test('pageHtml omits the filter bar and link when there are none', () => {
    const html = pageHtml([card('a', [])], { ...TOP_PAGE, link: null });
    assert.ok(!html.includes('class="filter"'));
    assert.ok(!html.includes('class="nav"'));
});

const DIRS = ['mazetd', 'moleroll', 'digdle', 'first-game', 'kogodrop', 'primtris', 'wordfall'];
const BEST_KEYS = ['mazetd.best', 'mazetd.best.meadow', 'moleroll.best', 'moleroll.best.stage1', 'moleroll.best.stage12', 'moleroll-stage1.best', 'moleroll-stage12.best', 'digdle.best', 'first-game.best', 'kogodrop.best', 'kogodrop.best.easy', 'kogodrop.best.normal', 'kogodrop.best.hard', 'primtris.best', 'primtris.3.best', 'wordfall.best', 'wordfall.best.spell', 'wordfall-spell.best'];
const KEPT_KEYS = [
    'digdle.stats',
    'digdle.daily',
    'kogodrop.records',
    'kogodrop.weakWords',
    'minefield-rogue-pad',
    'unlisted.best',
    'mazetd.bestiary',
    'mazetd.best-pad',
    'moleroll-stage.best',
    'moleroll-stage1.best.x',
    'xmazetd.best',
    'mazetd-stageX.best',
    'primtris.x.best',
    'primtris..best',
    'wordfall-other.best',
    'wordfall.words',
];

test('isBestKey accepts only the best-record keys of the listed games', () => {
    for (const key of BEST_KEYS) assert.ok(isBestKey(key, DIRS), key);
    for (const key of KEPT_KEYS) assert.ok(!isBestKey(key, DIRS), key);
});

const memoryStorage = (keys) => {
    const map = new Map(keys.map((k) => [k, '{}']));
    return {
        map,
        get length() {
            return map.size;
        },
        key: (i) => [...map.keys()][i] ?? null,
        removeItem: (k) => void map.delete(k),
    };
};

test('clearBests removes every best key and keeps the others', () => {
    const storage = memoryStorage([...BEST_KEYS, ...KEPT_KEYS]);
    clearBests(storage, DIRS);
    assert.deepEqual([...storage.map.keys()], KEPT_KEYS);
});

test('clearBests goes on when one removal throws', () => {
    const storage = memoryStorage(['mazetd.best', 'digdle.best']);
    const remove = storage.removeItem;
    storage.removeItem = (k) => {
        if (k === 'mazetd.best') throw new Error('denied');
        remove(k);
    };
    clearBests(storage, DIRS);
    assert.deepEqual([...storage.map.keys()], ['mazetd.best']);
});

test('clearBests does nothing when the keys cannot be listed', () => {
    const storage = {
        get length() {
            throw new Error('denied');
        },
    };
    assert.doesNotThrow(() => clearBests(storage, DIRS));
});

const fakePage = (keys = []) => {
    const listeners = [];
    const button = { hidden: true, addEventListener: (type, fn) => type === 'click' && listeners.push(fn) };
    const cards = keys.map((key) => {
        const badge = { hidden: true, textContent: '' };
        return { dataset: { bestKey: key }, badge, querySelector: () => badge };
    });
    const doc = {
        documentElement: { lang: 'ja' },
        querySelector: (selector) => (selector === '.reset' ? button : null),
        querySelectorAll: (selector) => (selector === 'li[data-best-key]' ? cards : []),
    };
    return { doc, button, badges: cards.map((c) => c.badge), click: () => listeners.forEach((fn) => fn()) };
};

const RECORD = '{"score":8,"label":"WAVE 8"}';

test('showBests shows a saved record and hides the badge once the record is gone', () => {
    const { doc, badges } = fakePage(['a.best', 'b.best']);
    const saved = new Map([['a.best', RECORD]]);
    showBests(doc, (k) => saved.get(k) ?? null, 2026);
    assert.deepEqual(badges.map((b) => b.hidden), [false, true]);
    assert.equal(badges[0].textContent, '🏆 WAVE 8');
    saved.clear();
    showBests(doc, (k) => saved.get(k) ?? null, 2026);
    assert.deepEqual(badges.map((b) => b.hidden), [true, true]);
});

test('setupReset removes nothing when the confirmation is cancelled', () => {
    const { doc, button, click } = fakePage();
    const storage = memoryStorage(['mazetd.best']);
    const asked = [];
    let redrawn = 0;
    setupReset(doc, () => storage, (message) => (asked.push(message), false), DIRS, () => (redrawn += 1), UI_TEXT.confirm);
    assert.equal(button.hidden, false);
    click();
    assert.equal(asked.length, 1);
    assert.deepEqual([...storage.map.keys()], ['mazetd.best']);
    assert.equal(redrawn, 0);
});

test('setupReset removes the records and redraws the badges once confirmed', () => {
    const { doc, click } = fakePage();
    const storage = memoryStorage(['mazetd.best', 'digdle.stats']);
    let redrawn = 0;
    setupReset(doc, () => storage, () => true, DIRS, () => (redrawn += 1), UI_TEXT.confirm);
    click();
    assert.deepEqual([...storage.map.keys()], ['digdle.stats']);
    assert.equal(redrawn, 1);
});

test('setupReset still redraws when some records could not be removed', () => {
    const { doc, click } = fakePage();
    const storage = memoryStorage(['mazetd.best']);
    storage.removeItem = () => {
        throw new Error('denied');
    };
    let redrawn = 0;
    setupReset(doc, () => storage, () => true, DIRS, () => (redrawn += 1), UI_TEXT.confirm);
    click();
    assert.equal(redrawn, 1);
});

test('setupReset leaves the button hidden when storage cannot be used', () => {
    for (const getStorage of [() => null, () => { throw new Error('blocked'); }]) {
        const { doc, button } = fakePage();
        setupReset(doc, getStorage, () => true, DIRS, () => {}, UI_TEXT.confirm);
        assert.equal(button.hidden, true);
    }
});

test('pageHtml has a hidden reset button that covers the games of every page', () => {
    for (const page of [TOP_PAGE, LABS_PAGE]) {
        const html = pageHtml([card('a', [])], page, ['a', 'b']);
        assert.match(html, /<button type="button" class="chip reset" hidden data-ja="記録をすべて消す" data-en="Clear all records">記録をすべて消す<\/button>/);
        assert.match(html, /setupReset\(document, [^\n]*\["a","b"\], redraw, [^\n]*\)/);
    }
});

test('the record script embedded in the page runs on its own and redraws on pageshow and storage', () => {
    const html = pageHtml([card('mazetd', [])], TOP_PAGE, DIRS);
    // The page is our own output with bare <script> tags, so plain splitting is enough.
    const script = html.split('<script>').map((part) => part.split('</script>')[0]).find((t) => t.startsWith('\n    const readBest'));
    const { doc, badges, click } = fakePage(['mazetd.best']);
    const storage = memoryStorage(['mazetd.best.meadow', 'digdle.daily']);
    storage.map.set('mazetd.best', RECORD);
    storage.getItem = (k) => storage.map.get(k) ?? null;
    const listeners = {};
    const win = {
        localStorage: storage,
        confirm: () => true,
        addEventListener: (type, fn) => (listeners[type] = fn),
    };
    new Function('document', 'window', script)(doc, win);
    assert.equal(badges[0].hidden, false);
    click();
    assert.deepEqual([...storage.map.keys()], ['digdle.daily']);
    assert.equal(badges[0].hidden, true);
    for (const type of ['pageshow', 'storage']) {
        storage.map.set('mazetd.best', RECORD);
        listeners[type]();
        assert.equal(badges[0].hidden, false, type);
        storage.map.delete('mazetd.best');
        listeners[type]();
        assert.equal(badges[0].hidden, true, type);
    }
});

/** Runs the filter script of a page with two cards (tags x / y) against a minimal fake DOM, opened at `hash`. */
const runFilter = (hash) => {
    const html = pageHtml([card('a', ['x']), card('b', ['y'])], TOP_PAGE);
    const script = html.split('<script>').map((part) => part.split('</script>')[0]).find((t) => t.includes('fromHash'));
    const chip = (tag) => {
        const el = { dataset: tag === undefined ? {} : { tag }, pressed: null, setAttribute: (_, v) => (el.pressed = v) };
        el.closest = () => el;
        return el;
    };
    const all = chip(undefined);
    const chips = [chip('x'), chip('y')];
    let onClick = null;
    const bar = {
        hidden: true,
        querySelectorAll: () => chips,
        querySelector: () => all,
        addEventListener: (_, fn) => (onClick = fn),
    };
    const items = [['x'], ['y']].map((tags) => ({ dataset: { tags: JSON.stringify(tags) }, hidden: false }));
    const doc = {
        querySelector: (selector) => (selector === '.filter' ? bar : { hidden: true }),
        querySelectorAll: () => items,
    };
    const location = { hash, pathname: '/', search: '' };
    const listeners = {};
    const win = { addEventListener: (type, fn) => (listeners[type] = fn) };
    const history = { replaceState: () => {} };
    new Function('document', 'window', 'location', 'history', script)(doc, win, location, history);
    return {
        bar,
        shown: () => items.map((li) => !li.hidden),
        allPressed: () => all.pressed,
        click: (i) => onClick({ target: chips[i] }),
        goTo: (next) => {
            location.hash = next;
            listeners.hashchange();
        },
    };
};

test('the filter shows every card for an unreadable #tag= and stays usable', () => {
    for (const hash of ['#tag=%E0%A4%A', '#tag=%']) {
        const page = runFilter(hash);
        assert.equal(page.bar.hidden, false, hash);
        assert.deepEqual(page.shown(), [true, true], hash);
        assert.equal(page.allPressed(), 'true', hash);
        page.click(1);
        assert.deepEqual(page.shown(), [false, true], hash);
    }
});

test('the filter drops the selection when the hash changes to an unreadable value', () => {
    const page = runFilter('#tag=x');
    assert.deepEqual(page.shown(), [true, false]);
    page.goTo('#tag=%');
    assert.deepEqual(page.shown(), [true, true]);
    assert.equal(page.allPressed(), 'true');
});

test('cardOf reads index.en and falls back to Japanese for a missing card or field', () => {
    const root = mkdtempSync(join(tmpdir(), 'build-index-'));
    mkdirSync(join(root, 'en-card'));
    writeFileSync(
        join(root, 'en-card', 'package.json'),
        JSON.stringify({
            description: 'desc ja',
            index: {
                name: '名前',
                title: '副題',
                summary: '説明',
                tags: ['パズル', 'タッチ'],
                en: { name: 'Name', title: '', summary: 'Summary', tags: ['Puzzle', ''] },
            },
        })
    );
    mkdirSync(join(root, 'ja-card'));
    writeFileSync(
        join(root, 'ja-card', 'package.json'),
        JSON.stringify({ description: '日本語だけ', index: { name: '名前だけ' } })
    );
    const full = cardOf('en-card', root);
    assert.deepEqual(
        { name: full.name, title: full.title, summary: full.summary, tags: full.tags },
        { name: '名前', title: '副題', summary: '説明', tags: ['パズル', 'タッチ'] }
    );
    assert.deepEqual(full.en, { name: 'Name', title: '副題', summary: 'Summary', tags: ['Puzzle', 'タッチ'] });
    const ja = cardOf('ja-card', root);
    assert.equal(ja.name, '名前だけ');
    assert.equal(ja.title, '');
    assert.equal(ja.summary, '日本語だけ');
    assert.deepEqual(ja.en, { name: '名前だけ', title: '', summary: '日本語だけ', tags: [] });
});

test('initialLang: a saved choice wins, otherwise Japanese for a ja browser language and English for anything else', () => {
    assert.equal(initialLang('en', ['ja-JP']), 'en');
    assert.equal(initialLang('ja', ['en-US']), 'ja');
    for (const saved of [null, undefined, '', 'fr', 1]) {
        assert.equal(initialLang(saved, ['ja']), 'ja');
        assert.equal(initialLang(saved, ['ja-JP']), 'ja');
        assert.equal(initialLang(saved, ['JA-jp']), 'ja');
        assert.equal(initialLang(saved, ['en-US']), 'en');
        assert.equal(initialLang(saved, ['fr-FR']), 'en');
        assert.equal(initialLang(saved, ['japanese']), 'en');
        assert.equal(initialLang(saved, []), 'en');
        assert.equal(initialLang(saved, undefined), 'en');
        assert.equal(initialLang(saved, [null]), 'en');
    }
});

const langEnv = () => {
    const textEl = (ja, en) => ({
        attrs: { 'data-ja': ja, 'data-en': en },
        textContent: ja,
        getAttribute(name) {
            return this.attrs[name] ?? null;
        },
        setAttribute(name, value) {
            this.attrs[name] = String(value);
        },
    });
    const title = textEl('ページ ja', 'Page en');
    const name = textEl('カード ja', 'Card en');
    const chip = textEl('パズル', 'Puzzle');
    chip.attrs['data-tag'] = 'パズル';
    const ariaEl = {
        attrs: { 'data-aria-ja': 'ラベル ja', 'data-aria-en': 'Label en' },
        getAttribute(name) {
            return this.attrs[name] ?? null;
        },
        setAttribute(name, value) {
            this.attrs[name] = String(value);
        },
    };
    const texts = [title, name, chip];
    const arias = [ariaEl];
    const doc = {
        documentElement: { lang: 'ja' },
        querySelectorAll: (sel) => (sel === '[data-ja]' ? texts : sel === '[data-aria-ja]' ? arias : []),
    };
    return { doc, title, name, chip, ariaEl };
};

test('applyLang swaps text, aria-label and html lang, keeping the tag key', () => {
    const { doc, title, name, chip, ariaEl } = langEnv();
    applyLang(doc, 'en');
    assert.equal(doc.documentElement.lang, 'en');
    assert.equal(title.textContent, 'Page en');
    assert.equal(name.textContent, 'Card en');
    assert.equal(chip.textContent, 'Puzzle');
    assert.equal(chip.attrs['data-tag'], 'パズル');
    assert.equal(ariaEl.attrs['aria-label'], 'Label en');
    applyLang(doc, 'ja');
    assert.equal(doc.documentElement.lang, 'ja');
    assert.equal(title.textContent, 'ページ ja');
    assert.equal(chip.textContent, 'パズル');
    assert.equal(chip.attrs['data-tag'], 'パズル');
    assert.equal(ariaEl.attrs['aria-label'], 'ラベル ja');
});

const langSetup = (opts = {}) => {
    const env = langEnv();
    const button = {
        hidden: true,
        listeners: [],
        addEventListener(type, fn) {
            if (type === 'click') this.listeners.push(fn);
        },
        click() {
            this.listeners.forEach((fn) => fn());
        },
    };
    env.doc.querySelector = (sel) => (sel === '.lang' ? (opts.noButton ? null : button) : null);
    const map = new Map(Object.entries(opts.saved ?? {}));
    const storage = {
        map,
        getItem: (k) => {
            if (opts.getThrows) throw new Error('denied');
            return map.get(k) ?? null;
        },
        setItem: (k, v) => {
            if (opts.setThrows) throw new Error('denied');
            map.set(k, v);
        },
    };
    return { ...env, button, storage };
};

test('setupLang starts from the browser language and switches with the button, saving the choice', () => {
    const env = langSetup();
    setupLang(env.doc, env.storage, ['ja-JP']);
    assert.equal(env.doc.documentElement.lang, 'ja');
    assert.equal(env.button.hidden, false);
    env.button.click();
    assert.equal(env.doc.documentElement.lang, 'en');
    assert.equal(env.name.textContent, 'Card en');
    assert.equal(env.storage.map.get('index.lang'), 'en');
    env.button.click();
    assert.equal(env.doc.documentElement.lang, 'ja');
    assert.equal(env.storage.map.get('index.lang'), 'ja');
});

test('setupLang uses a saved language, ignores an invalid saved value, and works when storage fails', () => {
    const saved = langSetup({ saved: { 'index.lang': 'en' } });
    setupLang(saved.doc, saved.storage, ['ja-JP']);
    assert.equal(saved.doc.documentElement.lang, 'en');
    const invalid = langSetup({ saved: { 'index.lang': 'fr' } });
    setupLang(invalid.doc, invalid.storage, ['ja-JP']);
    assert.equal(invalid.doc.documentElement.lang, 'ja');
    const blocked = langSetup({ getThrows: true, setThrows: true });
    setupLang(blocked.doc, blocked.storage, ['en-US']);
    assert.equal(blocked.doc.documentElement.lang, 'en');
    assert.equal(blocked.button.hidden, false);
    blocked.button.click();
    assert.equal(blocked.doc.documentElement.lang, 'ja');
    const none = langSetup();
    setupLang(none.doc, null, ['en-US']);
    assert.equal(none.doc.documentElement.lang, 'en');
    none.button.click();
    assert.equal(none.doc.documentElement.lang, 'ja');
});

test('setupLang leaves the switch hidden when the button is missing', () => {
    const env = langSetup({ noButton: true });
    assert.doesNotThrow(() => setupLang(env.doc, env.storage, ['ja']));
    assert.equal(env.doc.documentElement.lang, 'ja');
});

test('pageHtml has every fixed text in both languages, Japanese as the static default, and the switch above the heading', () => {
    for (const page of [TOP_PAGE, LABS_PAGE]) {
        const html = pageHtml([card('a', ['タグ'])], page);
        assert.match(html, /<html lang="ja">/);
        assert.ok(html.indexOf('class="chip lang"') < html.indexOf('<h1'));
        assert.ok(html.includes(`class="chip lang" hidden data-ja="${UI_TEXT.switchLabel.ja}" data-en="${UI_TEXT.switchLabel.en}"`));
        for (const text of [page.title, page.lead, page.link.text, UI_TEXT.all, UI_TEXT.empty, UI_TEXT.reset, UI_TEXT.switchLabel]) {
            assert.ok(html.includes(`data-ja="${text.ja}"`), `${text.ja} ja`);
            assert.ok(html.includes(`data-en="${text.en}"`), `${text.en} en`);
        }
        for (const text of [UI_TEXT.filterLabel, UI_TEXT.switchAria]) {
            assert.ok(html.includes(`data-aria-ja="${text.ja}"`), `${text.ja} ja`);
            assert.ok(html.includes(`data-aria-en="${text.en}"`), `${text.en} en`);
        }
        assert.ok(html.includes(`<title data-ja="${page.title.ja}" data-en="${page.title.en}">${page.title.ja}</title>`));
        assert.ok(html.includes(`<h1 data-ja="${page.title.ja}" data-en="${page.title.en}">${page.title.ja}</h1>`));
        assert.ok(html.includes(`data-ja="${page.lead.ja}" data-en="${page.lead.en}">${page.lead.ja}</p>`));
        assert.ok(html.includes(`data-aria-ja="${UI_TEXT.filterLabel.ja}" data-aria-en="${UI_TEXT.filterLabel.en}"`));
        assert.ok(html.includes(UI_TEXT.confirm.ja) && html.includes(UI_TEXT.confirm.en));
    }
});

test('pageHtml shows English card text when present and Japanese otherwise, in the same HTML', () => {
    const bilingual = {
        ...card('bi', ['パズル']),
        name: '名前',
        title: '副題',
        summary: '説明',
        en: { name: 'Name', title: 'Subtitle', summary: 'Summary', tags: ['Puzzle'] },
    };
    const html = pageHtml([bilingual, card('ja', ['パズル'])], TOP_PAGE);
    assert.match(html, /class="name" data-ja="名前" data-en="Name">名前</);
    assert.match(html, /class="subtitle" data-ja="副題" data-en="Subtitle">副題</);
    assert.match(html, /class="summary" data-ja="説明" data-en="Summary">説明</);
    assert.match(html, /class="tag" data-tag="パズル" data-ja="パズル" data-en="Puzzle">パズル</);
    assert.match(html, /class="chip" data-tag="パズル" data-ja="パズル" data-en="Puzzle" aria-pressed="false">パズル</);
    assert.match(html, /class="name" data-ja="ja" data-en="ja">ja</);
    assert.match(html, /class="tag" data-tag="パズル" data-ja="パズル" data-en="パズル">パズル</);
});

test('the tag filter key stays Japanese in both languages so a #tag= URL shows the same cards', () => {
    const cardA = { ...card('a', ['パズル']), en: { name: 'a', title: '', summary: '', tags: ['Puzzle'] } };
    const cardB = { ...card('b', ['タッチ']), en: { name: 'b', title: '', summary: '', tags: ['Touch'] } };
    const html = pageHtml([cardA, cardB], TOP_PAGE);
    assert.match(html, /data-tags="\[&quot;パズル&quot;\]"/);
    assert.match(html, /data-tags="\[&quot;タッチ&quot;\]"/);
    assert.match(html, /class="chip" data-tag="パズル" data-ja="パズル" data-en="Puzzle"/);
    assert.match(html, /class="chip" data-tag="タッチ" data-ja="タッチ" data-en="Touch"/);
    assert.ok(!html.includes('data-tag="Puzzle"'));
});

const runLangScript = (html, languages, opts = {}) => {
    const script = html
        .split('<script>')
        .map((part) => part.split('</script>')[0])
        .find((t) => t.includes('const initialLang'));
    const env = langEnv();
    const button = {
        hidden: true,
        listeners: [],
        addEventListener(type, fn) {
            if (type === 'click') this.listeners.push(fn);
        },
        click() {
            this.listeners.forEach((fn) => fn());
        },
    };
    env.doc.querySelector = (sel) => (sel === '.lang' ? button : null);
    const map = opts.map ?? new Map();
    const storage = {
        map,
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => map.set(k, v),
    };
    const win = {};
    if (opts.blocked) {
        Object.defineProperty(win, 'localStorage', {
            get() {
                throw new Error('denied');
            },
        });
    } else {
        win.localStorage = storage;
    }
    new Function('document', 'window', 'navigator', script)(env.doc, win, { languages });
    return { ...env, button, storage };
};

test('the embedded language script follows navigator.languages, switches, saves and restores the choice', () => {
    const html = pageHtml([card('a', [])], TOP_PAGE);
    const en = runLangScript(html, ['en-US', 'ja-JP']);
    assert.equal(en.doc.documentElement.lang, 'en');
    assert.equal(en.button.hidden, false);
    assert.equal(en.title.textContent, 'Page en');
    en.button.click();
    assert.equal(en.doc.documentElement.lang, 'ja');
    assert.equal(en.storage.map.get('index.lang'), 'ja');
    assert.equal(en.title.textContent, 'ページ ja');

    const again = runLangScript(html, ['ja-JP'], { map: en.storage.map });
    assert.equal(again.doc.documentElement.lang, 'ja');

    const ja = runLangScript(html, ['ja-JP']);
    assert.equal(ja.doc.documentElement.lang, 'ja');
    ja.button.click();
    assert.equal(ja.doc.documentElement.lang, 'en');
    assert.equal(ja.storage.map.get('index.lang'), 'en');
    assert.equal(runLangScript(html, ['ja-JP'], { map: ja.storage.map }).doc.documentElement.lang, 'en');

    const blocked = runLangScript(html, ['en-US'], { blocked: true });
    assert.equal(blocked.doc.documentElement.lang, 'en');
    blocked.button.click();
    assert.equal(blocked.doc.documentElement.lang, 'ja');
});

test('setupReset asks in the page language at the time of the click', () => {
    const { doc, click } = fakePage();
    const storage = memoryStorage(['mazetd.best']);
    const asked = [];
    setupReset(doc, () => storage, (m) => (asked.push(m), false), DIRS, () => {}, UI_TEXT.confirm);
    click();
    doc.documentElement.lang = 'en';
    click();
    assert.deepEqual(asked, [UI_TEXT.confirm.ja, UI_TEXT.confirm.en]);
});

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LISTED = [
    'kogodrop',
    'primtris',
    'first-game',
    'digdle',
    'calc1',
    'absorb',
    'spotdiff',
    'pushline',
    'minoclimb',
    'bouncewave',
    'moleroam',
    'shoot1',
    'mazetd',
    'wordfall',
    'typerain',
    'match3',
    'stepup',
    'flipbreak',
    'moleroll',
    'shogello',
    'brickdodge',
    'marumatch',
    'matchello',
];
const EN_NAMES = {
    kogodrop: 'KogoDrop',
    primtris: 'Primtris',
    'first-game': 'Minefield Rogue',
    digdle: 'digdle',
    calc1: 'Calc Rush',
    absorb: 'absorb',
    spotdiff: 'SpotDiff',
    pushline: 'pushline',
    minoclimb: 'MINOCLIMB',
    bouncewave: 'Bouncewave',
    moleroam: 'Moleroam',
    shoot1: 'shoot1',
    mazetd: 'Maze TD',
    wordfall: 'WORDFALL',
    typerain: 'TYPE RAIN',
    match3: 'MATCH 3',
    stepup: 'STEPUP',
    flipbreak: 'Flipbreak',
    moleroll: 'Moleroll',
    shogello: 'Shogello',
    brickdodge: 'BRICK DODGE',
    marumatch: 'Maru Match',
    matchello: 'MATCHELLO',
};
const EN_TAGS = {
    学習: 'Learning',
    パズル: 'Puzzle',
    数学: 'Math',
    タッチ: 'Touch',
    マウス: 'Mouse',
    キーボード: 'Keyboard',
    ローグライク: 'Roguelike',
    シューティング: 'Shooter',
    倉庫番: 'Sokoban',
    アクション: 'Action',
    ブロック崩し: 'Breakout',
    戦略: 'Strategy',
    タワーディフェンス: 'Tower Defense',
    ボードゲーム: 'Board Game',
    オセロ: 'Othello',
    CPU対戦: 'vs CPU',
    ピンボール: 'Pinball',
};
// Japanese letters and full-width punctuation.
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]/u;

test('every listed game has an English card (index.en) with no Japanese characters', () => {
    assert.equal(LISTED.length, 23);
    for (const dir of LISTED) {
        // Read the raw package.json: cardOf() falls back to Japanese, which would hide missing English fields.
        const pkg = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'));
        const index = pkg.index;
        assert.ok(index && typeof index === 'object', `${dir} index is missing`);
        assert.ok(index.en && typeof index.en === 'object', `${dir} index.en is missing`);
        const en = index.en;
        assert.equal(en.name, EN_NAMES[dir], `${dir} name`);
        for (const field of ['name', 'title', 'summary']) {
            assert.ok(typeof en[field] === 'string' && en[field].length > 0, `${dir} ${field} is missing`);
            assert.ok(!JAPANESE.test(en[field]), `${dir} ${field} has Japanese: ${en[field]}`);
        }
        assert.ok(Array.isArray(index.tags), `${dir} index.tags is missing`);
        assert.ok(Array.isArray(en.tags), `${dir} index.en.tags is missing`);
        assert.equal(en.tags.length, index.tags.length, `${dir} tag count`);
        for (const [i, tag] of en.tags.entries()) {
            assert.ok(typeof tag === 'string' && tag.length > 0, `${dir} tag ${i} is missing`);
            assert.ok(!JAPANESE.test(tag), `${dir} tag has Japanese: ${tag}`);
            assert.equal(tag, EN_TAGS[index.tags[i]], `${dir} tag ${index.tags[i]}`);
        }
        // The Japanese card text stays Japanese (not overwritten by the English copy).
        assert.ok(JAPANESE.test(index.title), `${dir} ja title`);
        assert.ok(JAPANESE.test(index.summary), `${dir} ja summary`);
        for (const tag of index.tags) assert.ok(JAPANESE.test(tag), `${dir} ja tag ${tag}`);
    }
});

const escapeAttr = (text) =>
    String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

test('a page built from the real cards carries the English card text and keeps tag keys Japanese', () => {
    const cards = LISTED.map((dir) => cardOf(dir, ROOT));
    const html = pageHtml(cards, TOP_PAGE);
    for (const game of cards) {
        for (const field of ['name', 'title', 'summary']) {
            const pair = `data-ja="${escapeAttr(game[field])}" data-en="${escapeAttr(game.en[field])}"`;
            assert.ok(html.includes(pair), `${game.dir} ${field}`);
        }
        assert.ok(html.includes(`data-tags="${escapeAttr(JSON.stringify(game.tags))}"`), `${game.dir} tags`);
    }
    for (const [ja, en] of Object.entries(EN_TAGS)) {
        assert.ok(html.includes(`data-tag="${ja}"`), `tag key ${ja}`);
        assert.ok(html.includes(`data-ja="${ja}" data-en="${en}"`), `tag text ${ja} -> ${en}`);
        assert.ok(!html.includes(`data-tag="${en}"`), `tag key must stay Japanese: ${en}`);
    }
    // The cards stay filterable by the Japanese tag keys in both languages.
    assert.ok(html.includes('data-tags="[&quot;アクション&quot;,&quot;学習&quot;'));
});
