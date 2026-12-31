// The Game Scene's reservation and delayed release of a sequence combo's pops
// (docs/spec/combo-patterns.md: 枠と穴の確保): the real spawnStep, usedHoles and releasePending.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANDSCAPE } from '../logic/layout';
import type { Pop } from '../logic/pop';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {}, Math: Math }));

interface TestGame {
    elapsedMs: number;
    nextSpawn: number;
    live: { pop: Pop }[];
    pending: Pop[];
    holes: { open: boolean[]; lockedUntil: Map<number, number>; shifts: number };
    usedHoles(): number[];
    releasePending(): void;
    spawnStep(): void;
}

afterEach(() => vi.restoreAllMocks());

function setup(): TestGame {
    const game = new Game() as unknown as TestGame;
    Object.assign(game, {
        phase: 'playing',
        elapsedMs: 0,
        nextSpawn: 0,
        stage: 1,
        score: 0,
        streak: 0,
        bonusMs: 0,
        live: [],
        pending: [],
        layout: LANDSCAPE,
        holes: { open: Array<boolean>(48).fill(true), lockedUntil: new Map(), shifts: 0 },
        add: { ellipse: vi.fn(() => ({ setDepth: () => ({}) })) },
        tweens: { add: vi.fn() },
    });
    return game;
}

describe('Game pending sequence pops', () => {
    it('counts both shown pops and waiting (pending) pops as holes in use', () => {
        const game = setup();
        game.live = [{ pop: { hole: 4, kind: 'mole', spawnedAt: 0 } }];
        game.pending = [
            { hole: 7, kind: 'mole', spawnedAt: 250 },
            { hole: 8, kind: 'mole', spawnedAt: 500 },
        ];
        expect(game.usedHoles()).toEqual([4, 7, 8]);
    });

    it('reserves the three holes on a sequence spawn: first pop live, next two pending at 250 and 500 ms', () => {
        const game = setup();
        vi.spyOn(Math, 'random')
            .mockReturnValueOnce(0.1) // combo roll < comboRate
            .mockReturnValueOnce(0.9) // pattern draw: sequence
            .mockReturnValueOnce(0); // first run (0, 1, 2)
        game.spawnStep();
        expect(game.live.map((v) => v.pop)).toEqual([{ hole: 0, kind: 'mole', spawnedAt: 0, decoy: false }]);
        expect(game.pending).toEqual([
            { hole: 1, kind: 'mole', spawnedAt: 250, decoy: false },
            { hole: 2, kind: 'mole', spawnedAt: 500, decoy: false },
        ]);
        expect(game.nextSpawn).toBe(1200);
    });

    it('keeps the reserved slots: with 3 of 4 slots in use the next check makes a normal spawn, not a combo', () => {
        const game = setup();
        game.live = [{ pop: { hole: 0, kind: 'mole', spawnedAt: 0, decoy: false } }];
        game.pending = [
            { hole: 1, kind: 'mole', spawnedAt: 250, decoy: false },
            { hole: 2, kind: 'mole', spawnedAt: 500, decoy: false },
        ];
        game.elapsedMs = 1200;
        game.nextSpawn = 1200;
        const random = vi.spyOn(Math, 'random')
            .mockReturnValueOnce(0) // hole draw: first free hole is 3
            .mockReturnValueOnce(0.9) // not a cat
            .mockReturnValueOnce(0.99) // not a clock
            .mockReturnValueOnce(0.99) // not a bomb
            .mockReturnValueOnce(0.99); // not a golden mole
        game.spawnStep();
        expect(random).toHaveBeenCalledTimes(5); // no combo or pattern draw
        expect(game.live.map((v) => v.pop)).toEqual([
            { hole: 0, kind: 'mole', spawnedAt: 0, decoy: false },
            { hole: 3, kind: 'mole', spawnedAt: 1200, decoy: false },
        ]);
        expect(game.pending.map((p) => p.hole)).toEqual([1, 2]);
    });

    it('releases the waiting pops into the live list when their start time has come', () => {
        const game = setup();
        game.pending = [
            { hole: 1, kind: 'mole', spawnedAt: 250, decoy: false },
            { hole: 2, kind: 'mole', spawnedAt: 500, decoy: false },
        ];
        game.elapsedMs = 250;
        game.releasePending();
        expect(game.pending).toEqual([{ hole: 2, kind: 'mole', spawnedAt: 500, decoy: false }]);
        expect(game.live.map((v) => v.pop)).toEqual([{ hole: 1, kind: 'mole', spawnedAt: 250, decoy: false }]);
    });
});
