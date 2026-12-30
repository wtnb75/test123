import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    LABS_PAGE,
    TOP_PAGE,
    clearBests,
    formatBest,
    isBestKey,
    pageHtml,
    readBest,
    setupReset,
    showBests,
    splitArgs,
    tagsOf,
} from './build-index.mjs';

const card = (dir, tags, summary = '') => ({ dir, name: dir, title: '', summary, tags });

test('pageHtml shows the name as the heading and the title as the subtitle', () => {
    const html = pageHtml([{ ...card('a', []), name: 'ゲーム名', title: '歩「やあ」' }], TOP_PAGE);
    assert.match(html, /class="name">ゲーム名</);
    assert.match(html, /class="subtitle">歩「やあ」</);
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
    setupReset(doc, () => storage, (message) => (asked.push(message), false), DIRS, () => (redrawn += 1));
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
    setupReset(doc, () => storage, () => true, DIRS, () => (redrawn += 1));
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
    setupReset(doc, () => storage, () => true, DIRS, () => (redrawn += 1));
    click();
    assert.equal(redrawn, 1);
});

test('setupReset leaves the button hidden when storage cannot be used', () => {
    for (const getStorage of [() => null, () => { throw new Error('blocked'); }]) {
        const { doc, button } = fakePage();
        setupReset(doc, getStorage, () => true, DIRS, () => {});
        assert.equal(button.hidden, true);
    }
});

test('pageHtml has a hidden reset button that covers the games of every page', () => {
    for (const page of [TOP_PAGE, LABS_PAGE]) {
        const html = pageHtml([card('a', [])], page, ['a', 'b']);
        assert.match(html, /<button type="button" class="chip reset" hidden>記録をすべて消す<\/button>/);
        assert.match(html, /setupReset\(document, [^\n]*\["a","b"\], redraw\)/);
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
