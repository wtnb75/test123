import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from 'best-store';
import { WORDS } from './words';
import { formatWordbookCount, parseWordbook, WORDBOOK_KEY, Wordbook, wordbookRows } from './wordbook';

/** An in-memory Storage that can be told to fail. */
function fakeStorage(initial: Record<string, string> = {}, opts: { failRead?: boolean; failWrite?: boolean } = {}) {
    const data = new Map<string, string>(Object.entries(initial));
    const storage: KeyValueStorage = {
        getItem(key) {
            if (opts.failRead) throw new Error('read denied');
            return data.get(key) ?? null;
        },
        setItem(key, value) {
            if (opts.failWrite) throw new Error('quota');
            data.set(key, value);
        },
    };
    return { storage, data };
}

const bookOf = (storage: KeyValueStorage | null) => new Wordbook(() => storage);
const saved = (data: Map<string, string>) => JSON.parse(data.get(WORDBOOK_KEY) ?? 'null') as unknown;

describe('Wordbook (docs/spec/wordbook.md "記録")', () => {
    it('stores completed words under wordfall.wordbook in order of first completion, without duplicates', () => {
        const { storage, data } = fakeStorage();
        const book = bookOf(storage);
        expect(WORDBOOK_KEY).toBe('wordfall.wordbook');
        expect(book.load()).toEqual([]);
        book.add(['CAT', 'DOG']);
        expect(saved(data)).toEqual({ words: ['CAT', 'DOG'] });
        book.add(['DOG', 'SUN']);
        expect(saved(data)).toEqual({ words: ['CAT', 'DOG', 'SUN'] });
        expect(book.load()).toEqual(['CAT', 'DOG', 'SUN']);
    });

    it('drops duplicates inside one call', () => {
        const { storage, data } = fakeStorage();
        bookOf(storage).add(['CAT', 'CAT', 'DOG']);
        expect(saved(data)).toEqual({ words: ['CAT', 'DOG'] });
    });

    it('writes nothing when there is nothing new', () => {
        const { storage, data } = fakeStorage();
        const book = bookOf(storage);
        book.add([]);
        expect(data.size).toBe(0);
        book.add(['CAT']);
        const before = data.get(WORDBOOK_KEY);
        book.add(['CAT']);
        expect(data.get(WORDBOOK_KEY)).toBe(before);
    });

    it('is read again after a reload (a new store on the same storage)', () => {
        const { storage } = fakeStorage();
        bookOf(storage).add(['CAT']);
        expect(bookOf(storage).load()).toEqual(['CAT']);
    });
});

describe('parseWordbook', () => {
    it.each([null, '', 'abc', 'null', '5', '"x"', '[]', '{}', '{"words":"CAT"}', '{"words":null}', '{"words":{}}'])(
        'treats %j as no record',
        (raw) => {
            expect(parseWordbook(raw)).toEqual([]);
        },
    );

    it('keeps only strings and removes duplicates, in order', () => {
        expect(parseWordbook('{"words":["CAT",1,null,"DOG","CAT",{"a":1},"SUN"]}')).toEqual(['CAT', 'DOG', 'SUN']);
    });
});

describe('Wordbook with bad or unavailable storage', () => {
    it('does not stop and keeps the words in memory when reading throws', () => {
        const { storage } = fakeStorage({ [WORDBOOK_KEY]: '{"words":["BED"]}' }, { failRead: true });
        const book = bookOf(storage);
        expect(book.load()).toEqual([]);
        book.add(['CAT']);
        expect(book.load()).toEqual(['CAT']);
        book.add(['CAT', 'DOG']);
        expect(book.load()).toEqual(['CAT', 'DOG']);
    });

    it('keeps the words in memory when writing throws, on top of the saved words', () => {
        const { storage, data } = fakeStorage({ [WORDBOOK_KEY]: '{"words":["BED"]}' }, { failWrite: true });
        const book = bookOf(storage);
        book.add(['CAT']);
        expect(book.load()).toEqual(['BED', 'CAT']);
        expect(saved(data)).toEqual({ words: ['BED'] });
    });

    it('works when there is no storage at all', () => {
        const book = bookOf(null);
        expect(book.load()).toEqual([]);
        book.add(['SUN', 'SKY']);
        expect(book.load()).toEqual(['SUN', 'SKY']);
    });

    it('overwrites a corrupt value on the next record', () => {
        const { storage, data } = fakeStorage({ [WORDBOOK_KEY]: 'abc' });
        const book = bookOf(storage);
        expect(book.load()).toEqual([]);
        book.add(['CAT']);
        expect(saved(data)).toEqual({ words: ['CAT'] });
    });

    it('reads the storage on every call, so a storage that disappears later does not throw', () => {
        const { storage } = fakeStorage();
        let current: KeyValueStorage | null = storage;
        const book = new Wordbook(() => current);
        book.add(['CAT']);
        current = null;
        expect(book.load()).toEqual(['CAT']);
        book.add(['DOG']);
        expect(book.load()).toEqual(['CAT', 'DOG']);
    });

    it('writes the words held in memory once the storage works again', () => {
        const flaky = fakeStorage({}, { failWrite: true });
        const ok = fakeStorage();
        let current: KeyValueStorage | null = flaky.storage;
        const book = new Wordbook(() => current);
        book.add(['CAT']);
        current = ok.storage;
        book.add(['DOG']);
        expect(saved(ok.data)).toEqual({ words: ['CAT', 'DOG'] });
    });
});

describe('wordbookRows / formatWordbookCount', () => {
    it('lists the newest first, with the meaning from WORDS', () => {
        expect(wordbookRows(['CAT', 'DOG', 'SUN'])).toEqual([
            { en: 'SUN', ja: '太陽' },
            { en: 'DOG', ja: 'いぬ' },
            { en: 'CAT', ja: 'ねこ' },
        ]);
    });

    it('leaves out words that are not in the word list', () => {
        expect(wordbookRows(['CAT', 'NOPE'])).toEqual([{ en: 'CAT', ja: 'ねこ' }]);
        expect(wordbookRows([])).toEqual([]);
    });

    it('counts the completed words out of the word list size', () => {
        expect(WORDS.length).toBe(108);
        expect(formatWordbookCount(3)).toBe('完成 3 / 108');
        expect(formatWordbookCount(0)).toBe('完成 0 / 108');
    });
});
