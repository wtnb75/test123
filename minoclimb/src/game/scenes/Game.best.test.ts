// Best record recording (docs/spec.md "記録（ベスト）"): Game records on game over and on clear into the
// store of its difficulty, Demo never does. Phaser and the stores are replaced by recording stubs.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fakeStores = vi.hoisted(() => {
    const make = () => ({
        record: vi.fn((score: number, label: string) => ({ best: { score, label }, isNew: true })),
        load: vi.fn(() => null),
    });
    return { normal: make(), slow: make() };
});

vi.mock('phaser', () => ({
    Scene: class {
        constructor(_key?: string) {}
    },
    GameObjects: {},
    Core: { Events: { BLUR: 'blur', HIDDEN: 'hidden' } },
}));
vi.mock('./bestStore', () => ({
    bestStore: fakeStores.normal,
    bestStoreFor: (difficulty: 'slow' | 'normal') => fakeStores[difficulty],
}));

import { Demo } from './Demo';
import { Game } from './Game';

type RoundLike = { status: 'playing' | 'cleared' | 'lost'; loseReason: 'crushed' | 'toppedOut' | null; maxHeight: number };

/** A Scene instance with only what `onRoundEnd` reads, launched as if the round had just ended. */
const endRound = (
    scene: Game, status: RoundLike['status'], stage: number, maxHeight: number, difficulty: 'slow' | 'normal' = 'normal',
): void => {
    const lost = status === 'lost';
    Object.assign(scene, {
        stage,
        difficulty,
        round: { status, loseReason: lost ? 'crushed' : null, maxHeight } satisfies RoundLike,
        scene: { launch: vi.fn() },
        cameras: { main: { shake: vi.fn() } },
    });
    (scene as unknown as { onRoundEnd(): void }).onRoundEnd();
};

describe('Game: best record on round end', () => {
    beforeEach(() => {
        fakeStores.normal.record.mockClear();
        fakeStores.slow.record.mockClear();
    });

    it('records the stage and the maximum height on a game over (normal)', () => {
        endRound(new Game(), 'lost', 2, 7);
        expect(fakeStores.normal.record).toHaveBeenCalledTimes(1);
        expect(fakeStores.normal.record).toHaveBeenCalledWith(2007, 'STAGE 2  ↑ 7');
        expect(fakeStores.slow.record).not.toHaveBeenCalled();
    });

    it('records the stage and the maximum height on a clear too', () => {
        endRound(new Game(), 'cleared', 1, 15);
        expect(fakeStores.normal.record).toHaveBeenCalledTimes(1);
        expect(fakeStores.normal.record).toHaveBeenCalledWith(1015, 'STAGE 1  ↑ 15');
    });

    it('records a slow run into the slow store only', () => {
        endRound(new Game(), 'lost', 3, 4, 'slow');
        expect(fakeStores.slow.record).toHaveBeenCalledTimes(1);
        expect(fakeStores.slow.record).toHaveBeenCalledWith(3004, 'STAGE 3  ↑ 4');
        expect(fakeStores.normal.record).not.toHaveBeenCalled();
    });

    it('records nothing for the Demo behind the Title', () => {
        endRound(new Demo(), 'lost', 2, 7);
        endRound(new Demo(), 'cleared', 1, 15);
        expect(fakeStores.normal.record).not.toHaveBeenCalled();
        expect(fakeStores.slow.record).not.toHaveBeenCalled();
    });
});
