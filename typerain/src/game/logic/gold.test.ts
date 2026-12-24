// Gold words (docs/spec.md "金の単語").
import { describe, expect, it } from 'vitest';
import { Round, type Word } from './round';
import { GOLD_COMBO_INTERVAL, GOLD_HEAL, LIVES } from '../params';
import { seededRng } from './testing';

const D = 136;

const word = (id: number, text: string, p = 0.5, gold?: boolean): Word => ({ id, text, x: 10, p, typed: 0, gold });

function roundWith(...words: Word[]): Round {
    const r = new Round(() => 0);
    r.words.push(...words);
    return r;
}

const typeAll = (r: Round, text: string) => [...text].map((c) => r.typeChar(c));

/** Steps until a word spawns (clearing the board first, so nothing lands or blocks it). */
function nextSpawn(r: Round): Word {
    r.words.length = 0;
    for (let i = 0; i < 100; i++) {
        const s = r.step(0.0625, D);
        if (s.spawned) return s.spawned;
    }
    throw new Error('no spawn');
}

/** A round whose combo stands at `combo`, after clearing "cat". */
function clearedAt(combo: number): Round {
    const r = roundWith(word(100, 'cat'));
    r.combo = combo - 1;
    typeAll(r, 'cat');
    return r;
}

describe('gold word parameters', () => {
    it('books a gold word every 10 combo and heals 1 life', () => {
        expect([GOLD_COMBO_INTERVAL, GOLD_HEAL, LIVES]).toEqual([10, 1, 3]);
    });
});

describe('when a gold word appears', () => {
    it.each([10, 20, 30])('makes the next word gold once the combo reaches %i, and only that one', (combo) => {
        const r = clearedAt(combo);
        expect(nextSpawn(r).gold).toBe(true);
        expect(nextSpawn(r).gold).toBeUndefined();
    });

    it.each([1, 9, 11, 19])('does not make a gold word at combo %i', (combo) => {
        expect(nextSpawn(clearedAt(combo)).gold).toBeUndefined();
    });

    it('does not make the first word of a run gold (combo 0 is not a trigger)', () => {
        expect(nextSpawn(new Round(() => 0)).gold).toBeUndefined();
    });

    it('keeps the booked gold word through a miss that cuts the combo', () => {
        const r = clearedAt(10);
        r.typeChar('x');
        expect(nextSpawn(r).gold).toBe(true);
    });

    it('keeps the booked gold word through a board wipe and spawns it after the pause', () => {
        const r = clearedAt(10);
        r.words.push(word(101, 'dog', 1.2));
        const wipe = r.step(0.0625, D);
        expect(wipe.floorHits).toBe(1);
        expect(wipe.spawned).toBeNull();
        expect(nextSpawn(r).gold).toBe(true);
    });

    it('books it again when the gold word appears in the same step as the wipe (it was never seen)', () => {
        const r = new Round(() => 0);
        r.words.push(word(100, 'zzz'));
        r.combo = 9;
        typeAll(r, 'zzz');
        for (let i = 0; i < 6; i++) r.step(0.0625, D); // 0.375 s: the first word is due on the next step
        r.words.push(word(101, 'dog', 1.5));
        const s = r.step(0.0625, D);
        expect(s.spawned?.gold).toBe(true);
        expect(s.wiped).toEqual([s.spawned]);
        expect(nextSpawn(r).gold).toBe(true);
    });

    it('does not stack: two triggers before a spawn give one gold word', () => {
        const r = roundWith(word(100, 'cat'), word(101, 'dog'));
        r.combo = 9;
        typeAll(r, 'cat');
        r.combo = 19;
        typeAll(r, 'dog');
        expect(nextSpawn(r).gold).toBe(true);
        expect(nextSpawn(r).gold).toBeUndefined();
    });

    it('appears with full lives too', () => {
        const r = clearedAt(10);
        expect(r.lives).toBe(LIVES);
        expect(nextSpawn(r).gold).toBe(true);
    });

    it('does not change which words spawn or where (same random numbers, gold or not)', () => {
        const plain = new Round(seededRng(7));
        const golden = new Round(seededRng(7));
        golden.words.push(word(100, 'zzz'));
        golden.combo = 9;
        typeAll(golden, 'zzz');
        const seen = (r: Round) => [nextSpawn(r), nextSpawn(r), nextSpawn(r)].map((w) => [w.text, w.x, w.p]);
        expect(seen(golden)).toEqual(seen(plain));
    });
});

describe('clearing and missing a gold word', () => {
    it('adds 1 life when typed to the end', () => {
        const r = roundWith(word(1, 'cat', 0.5, true));
        r.lives = 1;
        typeAll(r, 'cat');
        expect(r.lives).toBe(2);
    });

    it('never goes above LIVES', () => {
        const r = roundWith(word(1, 'cat', 0.5, true));
        typeAll(r, 'cat');
        expect(r.lives).toBe(LIVES);
    });

    it('does not heal before the last letter, nor for a normal word', () => {
        const r = roundWith(word(1, 'cat', 0.5, true), word(2, 'dog'));
        r.lives = 1;
        typeAll(r, 'ca');
        expect(r.lives).toBe(1);
        const plain = roundWith(word(2, 'dog'));
        plain.lives = 1;
        typeAll(plain, 'dog');
        expect(plain.lives).toBe(1);
    });

    it('scores and counts exactly like a normal word', () => {
        const play = (gold?: boolean) => {
            const r = roundWith(word(1, 'cat', 0.5, gold));
            r.combo = 5;
            const out = typeAll(r, 'cat')[2];
            return [out.kind === 'clear' ? out.points : -1, r.score, r.combo, r.cleared];
        };
        expect(play(true)).toEqual(play());
    });

    it('books the next gold word when clearing a gold word reaches a multiple of 10', () => {
        const r = roundWith(word(100, 'cat', 0.5, true));
        r.combo = 9;
        typeAll(r, 'cat');
        expect(nextSpawn(r).gold).toBe(true);
    });

    it('costs just 1 life when it reaches the floor, and wipes the board as usual', () => {
        const r = roundWith(word(1, 'cat', 1.2, true), word(2, 'dog', 0.3));
        const s = r.step(0.0625, D);
        expect(r.lives).toBe(LIVES - 1);
        expect(s.wiped.map((w) => w.text)).toEqual(['dog']);
        expect(nextSpawn(r).gold).toBeUndefined();
    });

    it('gives nothing when the board wipe removes it', () => {
        const r = roundWith(word(1, 'cat', 1.2), word(2, 'dog', 0.3, true));
        r.lives = 2;
        r.step(0.0625, D);
        expect(r.lives).toBe(1);
        expect(nextSpawn(r).gold).toBeUndefined();
    });
});
