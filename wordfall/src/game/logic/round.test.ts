import { describe, expect, it } from 'vitest';
import { pickLetter } from './letters';
import { Round } from './round';
import { bonusFor, scoreFor } from './scoring';
import { seeded, seq } from './testing';

const zero = seq(0); // targets CAT, DOG, SUN; replacements are the first words not on screen

const w = (en: string) => ({ en, ja: '' });
const pickAll = (round: Round, letters: string) => [...letters].map((c) => round.pick(c));

describe('Round start', () => {
    it('begins with 3 targets, an empty tray, 60 seconds and no score', () => {
        const r = new Round(zero);
        expect(r.targets.map((t) => t.en)).toEqual(['CAT', 'DOG', 'SUN']);
        expect(r.appeared.map((t) => t.en)).toEqual(['CAT', 'DOG', 'SUN']);
        expect(r.tray).toEqual([]);
        expect(r.timeLeft).toBe(60);
        expect(r.timeShown).toBe(60);
        expect(r.score).toBe(0);
        expect(r.phase).toBe('playing');
        expect(r.isOver).toBe(false);
    });
});

describe('Round.pick', () => {
    it('puts a letter in the tray without completing anything', () => {
        const r = new Round(zero);
        expect(r.pick('C')).toEqual({ kind: 'picked', completed: [], rows: [] });
        expect(r.tray).toEqual(['C']);
    });

    it('completes CAT when its third letter arrives: +30 score, +3 seconds, a new target in the row', () => {
        const r = new Round(zero);
        pickAll(r, 'CA');
        const res = r.pick('T');
        expect(res.kind).toBe('picked');
        if (res.kind === 'picked') expect(res.completed.map((x) => x.en)).toEqual(['CAT']);
        expect(r.score).toBe(30);
        expect(r.timeLeft).toBe(63);
        expect(r.completedCount).toBe(1);
        expect(r.completedWords).toEqual(['CAT']);
        expect(r.tray).toEqual([]);
        expect(r.targets.map((t) => t.en)).toEqual(['SKY', 'DOG', 'SUN']);
        expect(r.appeared.map((t) => t.en)).toEqual(['CAT', 'DOG', 'SUN', 'SKY']);
    });

    it('hands on the row each completed word was in: SUN (third row) gives [2]; a chain in one row gives [0, 0]', () => {
        const a = new Round(zero);
        pickAll(a, 'NU');
        const sun = a.pick('S');
        expect(sun.kind === 'picked' && sun.rows).toEqual([2]);
        expect(sun.kind === 'picked' && sun.completed.map((x) => x.en)).toEqual(['SUN']);
        const b = new Round(zero);
        pickAll(b, 'SKYTA');
        const chain = b.pick('C'); // CAT (row 0) completes, its row becomes SKY, which the leftover S K Y spell
        expect(chain.kind === 'picked' && chain.rows).toEqual([0, 0]);
        expect(chain.kind === 'picked' && chain.completed.map((x) => x.en)).toEqual(['CAT', 'SKY']);
    });

    it('adds up several completions from one pick, and records the word drawn in between', () => {
        const r = new Round(zero);
        pickAll(r, 'SKYTA'); // S K Y T A: nothing completes yet
        expect(r.completedCount).toBe(0);
        r.pick('C'); // CAT completes, its row becomes SKY, which the leftover S K Y spell at once
        expect(r.completedWords).toEqual(['CAT', 'SKY']);
        // two words at once: the two word scores and times plus the multi bonus (+100, +5 s)
        expect(r.score).toBe(scoreFor(3) + scoreFor(3) + 100);
        expect(r.timeLeft).toBe(60 + bonusFor(3) + bonusFor(3) + 5);
        expect(r.completedCount).toBe(2);
        expect(r.appeared.map((t) => t.en)).toEqual(['CAT', 'DOG', 'SUN', 'SKY', 'CAT']);
    });

    it('gives the multi bonus once for a shared letter: C completes CAT and CUP together (+30 +30 +100, +3 +3 +5 s)', () => {
        const r = new Round(zero);
        r.targets = [{ en: 'CAT', ja: '' }, { en: 'CUP', ja: '' }, { en: 'DOG', ja: '' }];
        r.tray = [...'ATUP'];
        const res = r.pick('C');
        expect(res.kind === 'picked' && res.completed.map((x) => x.en)).toEqual(['CAT', 'CUP']);
        expect(r.score).toBe(160);
        expect(r.timeLeft).toBe(71);
        expect(r.completedCount).toBe(2); // WORDS counts words, not the bonus
        expect(r.completedWords).toEqual(['CAT', 'CUP']);
    });

    it('completes another on-screen word when a completion removes the panel that was blocking it', () => {
        const r = new Round(zero);
        r.targets = [w('CAT'), w('HAT'), w('DOG')];
        r.tray = ['AT', 'HA', 'T']; // AT sits in CAT first; in HAT it blocks HA, so HAT is not complete yet
        const res = r.pick('C');
        expect(res.kind === 'picked' && res.completed.map((x) => x.en)).toEqual(['CAT', 'HAT']);
        expect(res.kind === 'picked' && res.rows).toEqual([0, 1]);
        expect(r.score).toBe(scoreFor(3) + scoreFor(3) + 100);
        expect(r.timeLeft).toBe(60 + bonusFor(3) + bonusFor(3) + 5);
        expect(r.completedCount).toBe(2);
        expect(r.completedWords).toEqual(['CAT', 'HAT']);
        expect(r.tray).toEqual([]);
        expect(r.targets.map((t) => t.en)).toEqual(['SUN', 'CAT', 'DOG']);
    });

    it('adds no multi bonus for a single completion', () => {
        const r = new Round(zero);
        pickAll(r, 'CAT');
        expect(r.score).toBe(30);
        expect(r.timeLeft).toBe(63);
    });

    it('counts the multi bonus of a pick that reaches the frame where time runs out (0.2 s left, then a 0.5 s tick)', () => {
        const r = new Round(zero);
        r.targets = [{ en: 'CAT', ja: '' }, { en: 'CUP', ja: '' }, { en: 'DOG', ja: '' }];
        r.tray = [...'ATUP'];
        r.timeLeft = 0.2;
        r.pick('C');
        r.tick(0.5);
        expect(r.timeLeft).toBeCloseTo(0.2 + 3 + 3 + 5 - 0.5, 10);
        expect(r.phase).toBe('playing');
    });

    it('scores longer words more: a completed 8-letter word gives 230 and 8 seconds', () => {
        const r = new Round(seq(0.999999, 0)); // first draws are the last words: AIRPLANE, ...
        const target = r.targets[0];
        expect(target.en).toBe('AIRPLANE');
        pickAll(r, target.en);
        expect(r.score).toBe(230);
        expect(r.timeLeft).toBe(68);
    });

    it('refuses a letter when the tray is full and changes nothing', () => {
        const r = new Round(zero);
        r.tray = [...'ZZZZZZZZZZ'];
        expect(r.pick('C')).toEqual({ kind: 'full' });
        expect(r.tray).toHaveLength(10);
        expect(r.score).toBe(0);
    });

    it('accepts the 10th letter (the tray holds 9)', () => {
        const r = new Round(zero);
        r.tray = [...'ZZZZZZZZZ'];
        expect(r.pick('Z').kind).toBe('picked');
        expect(r.tray).toHaveLength(10);
    });

    it('can complete a word at the 10th letter even though the tray is then full', () => {
        const r = new Round(zero);
        r.tray = [...'CAZZZZZZZ']; // 9 letters
        const res = r.pick('T');
        expect(res.kind).toBe('picked');
        expect(r.completedWords).toEqual(['CAT']);
        expect(r.tray).toEqual([...'ZZZZZZZ']);
    });

    it('is ignored once the play has ended', () => {
        const r = new Round(zero);
        r.tick(60);
        expect(r.pick('C')).toEqual({ kind: 'ignored' });
        expect(r.tray).toEqual([]);
    });
});

describe('Round discards', () => {
    it('removes the tray letter at an index and the later ones move forward', () => {
        const r = new Round(zero);
        pickAll(r, 'XYZ');
        expect(r.discardAt(1).kind).toBe('discarded');
        expect(r.tray).toEqual(['X', 'Z']);
    });

    it('discards the last picked letter with discardLast, and does nothing for an empty tray', () => {
        const r = new Round(zero);
        expect(r.discardLast().kind).toBe('ignored');
        pickAll(r, 'XY');
        expect(r.discardLast().kind).toBe('discarded');
        expect(r.tray).toEqual(['X']);
    });

    it('does nothing for an index with no letter, and costs no score or time', () => {
        const r = new Round(zero);
        r.pick('X');
        expect(r.discardAt(1).kind).toBe('ignored');
        expect(r.discardAt(-1).kind).toBe('ignored');
        r.discardAt(0);
        expect(r.score).toBe(0);
        expect(r.timeLeft).toBe(60);
    });

    it('does nothing after the play has ended', () => {
        const r = new Round(zero);
        r.pick('X');
        r.tick(60);
        expect(r.discardAt(0).kind).toBe('ignored');
        expect(r.tray).toEqual(['X']);
    });
});

describe('Round discards that complete words (docs/spec.md "完成", letter-panel.md "完成の判定")', () => {
    const teaRound = (tray: string[]) => {
        const r = new Round(zero);
        r.targets = [w('TEA'), w('DOG'), w('SUN')];
        r.tray = [...tray];
        return r;
    };

    it('discarding the panel TE completes TEA and gives the same score, time, counts and records as picking', () => {
        const picked = teaRound(['EA']);
        picked.pick('T');

        const byTap = teaRound(['TE', 'EA', 'T']);
        const tapRes = byTap.discardAt(0);
        expect(tapRes.kind).toBe('discarded');
        if (tapRes.kind === 'discarded') {
            expect(tapRes.completed.map((x) => x.en)).toEqual(['TEA']);
            expect(tapRes.rows).toEqual([0]);
        }
        expect(byTap.score).toBe(picked.score);
        expect(byTap.score).toBe(30);
        expect(byTap.timeLeft).toBe(picked.timeLeft);
        expect(byTap.timeLeft).toBe(63);
        expect(byTap.completedCount).toBe(picked.completedCount);
        expect(byTap.completedCount).toBe(1);
        expect(byTap.completedWords).toEqual(picked.completedWords);
        expect(byTap.completedWords).toEqual(['TEA']);
        expect(byTap.targets.map((t) => t.en)).toEqual(picked.targets.map((t) => t.en));
        expect(byTap.appeared.map((t) => t.en)).toEqual(picked.appeared.map((t) => t.en));
        expect(byTap.tray).toEqual(picked.tray);

        const byKey = teaRound(['EA', 'T', 'TE']);
        const lastRes = byKey.discardLast();
        expect(lastRes.kind).toBe('discarded');
        if (lastRes.kind === 'discarded') {
            expect(lastRes.completed.map((x) => x.en)).toEqual(['TEA']);
            expect(lastRes.rows).toEqual([0]);
        }
        expect(byKey.score).toBe(30);
        expect(byKey.timeLeft).toBe(63);
        expect(byKey.completedCount).toBe(1);
        expect(byKey.completedWords).toEqual(['TEA']);
        expect(byKey.targets.map((t) => t.en)).toEqual(picked.targets.map((t) => t.en));
        expect(byKey.appeared.map((t) => t.en)).toEqual(picked.appeared.map((t) => t.en));
        expect(byKey.tray).toEqual(picked.tray);
    });

    it('gives the multi bonus and chains a newly drawn word when a discard completes several words', () => {
        const r = new Round(zero); // targets CAT, DOG, SUN; next draws are SKY, then CAT
        r.tray = ['AT', 'CA', 'S', 'K', 'Y', 'T']; // AT blocks CA until it is discarded
        const res = r.discardAt(0);
        expect(res.kind).toBe('discarded');
        if (res.kind === 'discarded') {
            expect(res.completed.map((x) => x.en)).toEqual(['CAT', 'SKY']);
            expect(res.rows).toEqual([0, 0]);
        }
        expect(r.completedWords).toEqual(['CAT', 'SKY']);
        expect(r.completedCount).toBe(2);
        expect(r.score).toBe(scoreFor(3) + scoreFor(3) + 100);
        expect(r.timeLeft).toBe(60 + bonusFor(3) + bonusFor(3) + 5);
        expect(r.tray).toEqual(['S']); // S stays because SUN still needs it
        expect(r.targets.map((t) => t.en)).toEqual(['CAT', 'DOG', 'SUN']);
    });

    it('discarding a single letter never completes a word and leaves score and time unchanged', () => {
        const r = teaRound(['EA', 'N', 'X']);
        const res = r.discardAt(1);
        expect(res).toEqual({ kind: 'discarded', completed: [], rows: [] });
        expect(r.tray).toEqual(['EA', 'X']);
        expect(r.score).toBe(0);
        expect(r.timeLeft).toBe(60);
        expect(r.completedCount).toBe(0);
        expect(r.completedWords).toEqual([]);
    });
});

describe('Round.tick (docs/spec.md "同じフレームの順序")', () => {
    it('counts the clock down and shows the seconds rounded up', () => {
        const r = new Round(zero);
        r.tick(0.4);
        expect(r.timeLeft).toBeCloseTo(59.6, 10);
        expect(r.timeShown).toBe(60);
        r.tick(59);
        expect(r.timeLeft).toBeCloseTo(0.6, 10);
        expect(r.timeShown).toBe(1);
        expect(r.phase).toBe('playing');
    });

    it('rounds the shown seconds up, not to the nearest: 59.4 s left shows 60, 0.4 s left shows 1', () => {
        const a = new Round(zero);
        a.tick(0.6);
        expect(a.timeLeft).toBeCloseTo(59.4, 10);
        expect(a.timeShown).toBe(60);
        const b = new Round(zero);
        b.tick(59.6);
        expect(b.timeLeft).toBeCloseTo(0.4, 10);
        expect(b.timeShown).toBe(1);
    });

    it('ends the play when the time reaches exactly 0, and shows 0', () => {
        const r = new Round(zero);
        r.tick(60);
        expect(r.phase).toBe('ending');
        expect(r.isOver).toBe(true);
        expect(r.timeLeft).toBe(0);
        expect(r.timeShown).toBe(0);
    });

    it('ends the play when a frame overshoots 0, with the time clamped to 0', () => {
        const r = new Round(zero);
        r.tick(75);
        expect(r.timeLeft).toBe(0);
        expect(r.phase).toBe('ending');
    });

    it('does nothing more after the end', () => {
        const r = new Round(zero);
        r.tick(60);
        r.tick(5);
        expect(r.elapsed).toBe(60);
        expect(r.timeLeft).toBe(0);
    });

    it('lets a completion in the last frame extend the play: the pick is applied before the clock', () => {
        const r = new Round(zero);
        r.tick(59.9); // 0.1 s left
        pickAll(r, 'CAT'); // +3 s, applied before this frame's tick
        r.tick(0.2);
        expect(r.phase).toBe('playing');
        expect(r.timeLeft).toBeCloseTo(2.9, 10);
    });

    it('speeds up the fall as play time passes (0.25, then 0.4 after 60 s)', () => {
        const r = new Round(zero);
        expect(r.fallSpeed).toBeCloseTo(0.25, 10);
        r.tick(30);
        r.tick(30); // timeLeft would be 0 at 60 s: the play ends, elapsed still counts
        expect(r.elapsed).toBe(60);
        expect(r.fallSpeed).toBeCloseTo(0.4, 10);
    });
});

describe('simulated plays keep the rules intact (seeded)', () => {
    it('never breaks the tray limit, the 3 distinct targets, or the score and clock books', () => {
        let plays = 0;
        let completions = 0;
        let fulls = 0;
        let discards = 0;
        let multiPicks = 0;
        for (let seed = 1; seed <= 60; seed++) {
            const rng = seeded(seed);
            const r = new Round(rng);
            let bonus = 0;
            let multiScore = 0;
            let time = 0;
            for (let step = 0; step < 250 && !r.isOver; step++) {
                const roll = rng();
                if (roll < 0.15 && r.tray.length > 0) {
                    const res = r.discardAt(Math.floor(rng() * r.tray.length));
                    discards++;
                    if (res.kind === 'discarded') {
                        completions += res.completed.length;
                        for (const c of res.completed) bonus += bonusFor(c.en.length);
                        bonus += 5 * Math.max(0, res.completed.length - 1);
                        multiScore += 100 * Math.max(0, res.completed.length - 1);
                        if (res.completed.length >= 2) multiPicks++;
                    }
                } else {
                    const res = r.pick(pickLetter(rng, r.tray, r.targets));
                    if (res.kind === 'full') fulls++;
                    if (res.kind === 'picked') {
                        completions += res.completed.length;
                        for (const c of res.completed) bonus += bonusFor(c.en.length);
                        bonus += 5 * Math.max(0, res.completed.length - 1); // the multi bonus, from the spec
                        multiScore += 100 * Math.max(0, res.completed.length - 1);
                        if (res.completed.length >= 2) multiPicks++;
                    }
                }
                const dt = 0.1;
                time += dt;
                r.tick(dt);
                if (r.tray.length > 10) expect.fail(`tray over capacity (seed ${seed})`);
                if (new Set(r.targets.map((t) => t.en)).size !== 3) expect.fail(`duplicate targets (seed ${seed})`);
            }
            const expectedScore = r.completedWords.reduce((s, en) => s + scoreFor(en.length), 0) + multiScore;
            if (r.score !== expectedScore) expect.fail(`score books (seed ${seed})`);
            if (!r.isOver && Math.abs(r.timeLeft - (60 + bonus - time)) > 1e-6) expect.fail(`clock books (seed ${seed})`);
            if (r.completedCount !== r.completedWords.length) expect.fail(`count books (seed ${seed})`);
            plays++;
        }
        expect(plays).toBe(60);
        // the loop really exercised completions, full trays and discards
        expect(completions).toBeGreaterThan(0);
        expect(fulls).toBeGreaterThan(0);
        expect(discards).toBeGreaterThan(0);
        expect(multiPicks).toBeGreaterThan(0); // the multi bonus terms of the books were really exercised
    });
});
