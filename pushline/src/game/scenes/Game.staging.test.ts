// The Scene's wiring of the board effects: which inputs complete them and which exits drop them.
import { describe, expect, it, vi } from 'vitest';
import { PORTRAIT } from '../logic/layout';
import type { PointerAction } from '../logic/flow';
import type { State } from '../logic/types';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

const rules = vi.hoisted(() => ({ canUndo: true, tap: 'fail', hint: 'lit' }));
vi.mock('../logic/rules', async (original) => ({
    ...(await original<typeof import('../logic/rules')>()),
    canUndo: () => rules.canUndo,
    undo: () => {},
    tapOutcome: () => ({ kind: rules.tap }),
}));

/** The private members the tests drive, with everything they touch stubbed (`create` is not run). */
interface Driven {
    handle(action: PointerAction): void;
    quitNow(): void;
    pump(now: number): void;
    [member: string]: unknown;
}

function setup() {
    const log: string[] = [];
    const game = new Game() as unknown as Driven;
    const tick = { ended: false, walkStep: null };
    Object.assign(game, {
        view: {
            completeStaging: () => log.push('complete'),
            discardEffects: () => log.push('discard'),
            dropStalePops: () => {},
        },
        scene: { start: (key: string) => log.push(`start ${key}`) },
        flow: { phase: 'playing', cancelWalk: () => {}, tick: () => tick },
        layout: PORTRAIT,
        state: { grid: Array.from({ length: 6 }, () => Array(5).fill(0)), score: 0, bonusCount: 0 } as unknown as State,
        deps: { now: () => 0 },
        best: { update: () => 0 },
        hint: { onUndone: () => false, press: () => ({ kind: rules.hint }) },
        cameras: { main: { shake: () => {} } },
        render: () => {},
        step: () => true,
        drawHint: () => {},
        playTapMark: () => {},
    });
    return { game, log, tick };
}

const tap: PointerAction = { kind: 'tap', x: PORTRAIT.boardX + 1, y: PORTRAIT.boardY + 1 };

describe('Game and the board effects', () => {
    it('drops the effects before quitting to the title', () => {
        const { game, log } = setup();
        game.quitNow();
        expect(log).toEqual(['discard', 'start Title']);
    });

    it('drops the effects before moving to the result', () => {
        const { game, log, tick } = setup();
        tick.ended = true;
        game.pump(0);
        expect(log).toEqual(['discard', 'start Result']);
    });

    it.each<[string, PointerAction, Partial<typeof rules>]>([
        ['an undo', { kind: 'undo' }, {}],
        ['a swipe or a direction key', { kind: 'swipe', dir: 'up' }, {}],
        ['a failing tap', tap, { tap: 'fail' }],
        ['a tap that walks', tap, { tap: 'walk' }],
        ['a tap that pushes', tap, { tap: 'push' }],
        ['a used hint', { kind: 'hint' }, {}],
    ])('completes the staging on %s', (_, action, set) => {
        Object.assign(rules, { canUndo: true, tap: 'fail', hint: 'lit' }, set);
        const { game, log } = setup();
        Object.assign((game.flow as object), { startWalk: () => {} });
        game.handle(action);
        expect(log).toEqual(['complete']);
    });

    it.each<[string, PointerAction, Partial<typeof rules>]>([
        ['an undo with no history', { kind: 'undo' }, { canUndo: false }],
        ['a tap on the own cell', tap, { tap: 'none' }],
        ['an unusable hint', { kind: 'hint' }, { hint: 'shake' }],
    ])('leaves the staging playing on %s', (_, action, set) => {
        Object.assign(rules, { canUndo: true, tap: 'fail', hint: 'lit' }, set);
        const { game, log } = setup();
        game.handle(action);
        expect(log).toEqual([]);
    });
});
