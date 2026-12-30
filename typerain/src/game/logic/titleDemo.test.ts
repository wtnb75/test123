import { describe, expect, it } from 'vitest';
import { DemoDirector, type DemoEvent } from 'title-demo';
import {
    CHAR_W,
    DEMO_HEART_STEP,
    DEMO_KEY_H,
    DEMO_KEY_W,
    DEMO_SIDE_W,
    MARGIN,
    SCREEN_WIDTH,
    WORD_H,
} from '../params';
import {
    createTitleDemoGame,
    DEMO_CLEAR_WORD,
    DEMO_FADE_MS,
    DEMO_FALL_MS,
    DEMO_FLOOR_WORD,
    DEMO_GOLD_WORD,
    DEMO_ROUNDS,
    DEMO_STEP_MS,
    DEMO_WAIT_MS,
    demoFallProgress,
    demoLayout,
    demoWordX,
    demoWordY,
    TITLE_DEMO_OPTIONS,
    type DemoAction,
    type DemoDetail,
    type TitleDemoState,
} from './titleDemo';
import { titleLayout } from './layout';

const W = SCREEN_WIDTH;
const H = 240;
const L = demoLayout(W, H); // hand-worked in docs/spec/title-demo.md

describe('demoLayout (H = 240)', () => {
    it('splits the Title demo region into the field on the left and the side column on the right', () => {
        expect(L.demoTop).toBe(70);
        expect(L.demoBottom).toBe(141);
        expect(L.floorY).toBe(141);
        expect(L.wordTop).toBe(72);
        expect(L.fallDistance).toBe(43); // 141 - 72 - 26
        expect(L.fieldLeft).toBe(8);
        expect(L.fieldRight).toBe(256); // 360 - 8 - 88 - 8
        expect(L.fieldWidth).toBe(248);
        expect(L.fieldCenterX).toBe(132);
        expect(L.sideX).toBe(308); // 360 - 8 - 44
        expect(L.heartsY).toBe(82); // 70 + 12
        expect(L.heartX).toEqual([292, 308, 324]);
        expect(L.keyX).toBe(308);
        expect(L.keyY).toBe(115); // 141 - 8 - 18
        expect([L.keyW, L.keyH]).toEqual([DEMO_KEY_W, DEMO_KEY_H]);
    });

    it('keeps the word centred in the field and inside its margins', () => {
        expect(demoWordX(L, 3)).toBe(112.5); // 8 + (248 - 39) / 2
        expect(demoWordX(L, 8)).toBe(80); // 8 + (248 - 104) / 2
        expect(demoWordX(L, 8)).toBeGreaterThanOrEqual(MARGIN);
        expect(demoWordX(L, 8) + 8 * CHAR_W).toBeLessThanOrEqual(L.fieldRight);
    });

    it('falls from the top of the field to the floor', () => {
        expect(demoWordY(L, 0)).toBe(72);
        expect(demoWordY(L, 0.5)).toBe(93.5);
        expect(demoWordY(L, 1)).toBe(115); // bottom = 141 = the floor
        expect(demoWordY(L, 1) + WORD_H).toBe(L.floorY);
        expect(demoWordY(L, 0.75)).toBeCloseTo(104.25, 9);
    });
});

describe('demoLayout across screen heights', () => {
    it('fits the demo between the name and BEST, the side column inside the screen', () => {
        for (const h of [240, 321, 528, 779, 800]) {
            const l = demoLayout(W, h);
            const title = titleLayout(h);
            expect(l.demoTop).toBe(title.demoTop);
            expect(l.demoBottom).toBe(title.demoBottom);
            expect(l.demoBottom).toBeLessThan(title.bestY - 8);
            expect(l.fallDistance).toBeGreaterThan(0);
            expect(l.floorY).toBe(l.demoBottom);
            expect(l.keyX + DEMO_KEY_W / 2).toBeLessThanOrEqual(W - MARGIN);
            expect(l.keyX - DEMO_KEY_W / 2).toBeGreaterThan(l.fieldRight);
            expect(l.keyY + DEMO_KEY_H / 2).toBeLessThanOrEqual(l.demoBottom);
            expect(l.keyY - DEMO_KEY_H / 2).toBeGreaterThan(l.heartsY + 8);
            expect(l.heartX[0] - DEMO_HEART_STEP / 2).toBeGreaterThan(l.fieldRight);
            expect(l.heartX[2] + DEMO_HEART_STEP / 2).toBeLessThanOrEqual(W);
            expect(l.fieldWidth).toBeGreaterThanOrEqual(8 * CHAR_W + 2 * MARGIN);
            expect(demoWordX(l, 8) + 8 * CHAR_W).toBeLessThanOrEqual(l.fieldRight);
            expect(l.sideX).toBe(W - MARGIN - DEMO_SIDE_W / 2);
        }
    });
});

describe('demoFallProgress', () => {
    it('goes from 0 at spawn to 1 at DEMO_FALL_MS and clamps outside', () => {
        expect(DEMO_FALL_MS).toBe(4 * DEMO_STEP_MS);
        expect(demoFallProgress(0)).toBe(0);
        expect(demoFallProgress(DEMO_FALL_MS / 2)).toBe(0.5);
        expect(demoFallProgress(DEMO_FALL_MS)).toBe(1);
        expect(demoFallProgress(DEMO_FALL_MS + 500)).toBe(1);
        expect(demoFallProgress(-100)).toBe(0);
    });
});

interface TimedEvent {
    t: number;
    event: DemoEvent<DemoDetail>;
}

/** Runs the demo from t = 0 to `untilMs`, ticking every 50 ms, and collects the events. */
function runDemo(untilMs: number): { director: DemoDirector<TitleDemoState, DemoAction, DemoDetail>; events: TimedEvent[] } {
    const director = new DemoDirector(createTitleDemoGame(), TITLE_DEMO_OPTIONS, 0);
    const events: TimedEvent[] = [];
    for (let t = 0; t <= untilMs; t += 50) {
        const event = director.tick(t);
        if (event) events.push({ t, event });
    }
    return { director, events };
}

const actions = (events: TimedEvent[]): DemoDetail[] =>
    events.flatMap((e) => (e.event.kind === 'action' ? [e.event.detail] : []));
const actionDetail = (e: TimedEvent): DemoDetail | null => (e.event.kind === 'action' ? e.event.detail : null);

describe('Title demo script through DemoDirector', () => {
    // With stepMs 450 and waitMs 600: the first word spawns at 600; keys every 450 ms; a clear word is
    // typed out at 1350 ms (0.75 of the fall); a floor word lands at 1800 ms (the full fall).
    const { events, director } = runDemo(9000);
    const details = actions(events);

    it('shows a word being typed out and cleared first', () => {
        const first = details.slice(0, 4);
        expect(first).toEqual([
            { kind: 'spawn', word: { text: DEMO_CLEAR_WORD, gold: false, typed: 0 } },
            { kind: 'key', word: { text: 'cat', gold: false, typed: 1 }, ch: 'c' },
            { kind: 'key', word: { text: 'cat', gold: false, typed: 2 }, ch: 'a' },
            {
                kind: 'clear',
                word: { text: 'cat', gold: false, typed: 3 },
                ch: 't',
                points: 30,
                heal: 0,
                livesBefore: 3,
                livesAfter: 3,
                score: 30,
            },
        ]);
        const spawnAt = events[0].t;
        const clearAt = events.find((e) => actionDetail(e)?.kind === 'clear')?.t;
        expect(spawnAt).toBe(DEMO_WAIT_MS);
        expect(clearAt).toBe(DEMO_WAIT_MS + 3 * DEMO_STEP_MS);
        expect(clearAt! - spawnAt).toBeLessThan(DEMO_FALL_MS);
    });

    it('then lets a word fall to the floor and lose a life', () => {
        const floor = details.slice(4, 9);
        expect(floor.map((d) => d.kind)).toEqual(['spawn', 'hold', 'hold', 'hold', 'land']);
        expect(floor[0]).toEqual({ kind: 'spawn', word: { text: DEMO_FLOOR_WORD, gold: false, typed: 0 } });
        expect(floor[4]).toEqual({
            kind: 'land',
            word: { text: DEMO_FLOOR_WORD, gold: false, typed: 0 },
            livesBefore: 3,
            livesAfter: 2,
            score: 30,
        });
        const spawnAt = events.find((e) => {
            const d = actionDetail(e);
            return d?.kind === 'spawn' && d.word.text === DEMO_FLOOR_WORD;
        })?.t;
        const landAt = events.find((e) => actionDetail(e)?.kind === 'land')?.t;
        expect(landAt! - spawnAt!).toBe(DEMO_FALL_MS);
    });

    it('then shows a gold word being typed out and giving the life back', () => {
        const gold = details.slice(9, 13);
        expect(gold[0]).toEqual({ kind: 'spawn', word: { text: DEMO_GOLD_WORD, gold: true, typed: 0 } });
        expect(gold.slice(1, 3)).toEqual([
            { kind: 'key', word: { text: 'key', gold: true, typed: 1 }, ch: 'k' },
            { kind: 'key', word: { text: 'key', gold: true, typed: 2 }, ch: 'e' },
        ]);
        expect(gold[3]).toEqual({
            kind: 'clear',
            word: { text: 'key', gold: true, typed: 3 },
            ch: 'y',
            points: 30,
            heal: 1,
            livesBefore: 2,
            livesAfter: 3,
            score: 60,
        });
    });

    it('fades out after the third word, rebuilds a fresh run and starts the script again', () => {
        const fadeOut = events.find((e) => e.event.kind === 'fade-out');
        const fadeIn = events.find((e) => e.event.kind === 'fade-in');
        expect(fadeOut?.t).toBe(DEMO_WAIT_MS + (3 * DEMO_STEP_MS + DEMO_WAIT_MS) + (DEMO_FALL_MS + DEMO_WAIT_MS) + (3 * DEMO_STEP_MS + DEMO_WAIT_MS));
        expect(fadeIn?.t).toBe(fadeOut!.t + DEMO_FADE_MS);
        // The rebuilt run waits out the fade-in, then waits DEMO_WAIT_MS again: the next spawn is at 8200.
        expect(details.slice(13, 15)).toEqual([
            { kind: 'spawn', word: { text: DEMO_CLEAR_WORD, gold: false, typed: 0 } },
            { kind: 'key', word: { text: 'cat', gold: false, typed: 1 }, ch: 'c' },
        ]);
        expect(details.length).toBe(15); // one full script (13 actions) plus the start of the next run
        expect(events.find((e) => e.t === 8200 && e.event.kind === 'action')).toBeDefined();
        expect(TITLE_DEMO_OPTIONS.rounds).toBe(DEMO_ROUNDS);

        const counting = new DemoDirector(createTitleDemoGame(), TITLE_DEMO_OPTIONS, 0);
        for (let t = 0; t <= fadeOut!.t; t += 50) counting.tick(t);
        expect(counting.rounds).toBe(DEMO_ROUNDS);
        counting.tick(fadeIn!.t);
        expect(counting.rounds).toBe(0);
        expect(counting.state).toEqual({ beat: 0, word: null, lives: 3, score: 0, combo: 0, cleared: 0 });
        expect(director.rounds).toBe(0); // the rebuilt run has just started
    });
});

describe('Title demo model edge cases', () => {
    const game = createTitleDemoGame();

    it('starts from three lives, score 0 and the first beat; any beat past the script has no actions', () => {
        expect(game.start()).toEqual({ beat: 0, word: null, lives: 3, score: 0, combo: 0, cleared: 0 });
        expect(game.plan({ beat: 7, word: null, lives: 3, score: 0, combo: 0, cleared: 0 })).toEqual([]);
    });

    it('ignores a key or a landing without a word, and a wrong key without moving on', () => {
        const state = game.start();
        expect(game.play(state, { kind: 'key', ch: 'c' })).toMatchObject({ moved: false, roundDone: false });
        expect(game.play(state, { kind: 'land' })).toMatchObject({ moved: false, roundDone: false });
        expect(game.play(state, { kind: 'hold' })).toEqual({
            moved: true,
            roundDone: false,
            detail: { kind: 'hold', word: null },
        });
        game.play(state, { kind: 'spawn', text: 'cat', gold: false });
        expect(game.play(state, { kind: 'key', ch: 'x' })).toMatchObject({ moved: false, roundDone: false });
        expect(state.beat).toBe(0);
    });
});
