// Best record recording (docs/spec.md "記録（ベスト）"): Game records on game over and on clear, Demo never does.
// Phaser and the store are replaced by recording stubs.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fakeStore = vi.hoisted(() => ({
    record: vi.fn((score: number, label: string) => ({ best: { score, label }, isNew: true })),
    load: vi.fn(() => null),
}));

vi.mock('phaser', () => ({
    Scene: class {
        constructor(_key?: string) {}
    },
    GameObjects: {},
    Core: { Events: { BLUR: 'blur', HIDDEN: 'hidden' } },
}));
vi.mock('./bestStore', () => ({ bestStore: fakeStore }));

import { Demo } from './Demo';
import { Game } from './Game';

type RoundLike = { status: 'playing' | 'cleared' | 'lost'; loseReason: 'crushed' | 'toppedOut' | null; maxHeight: number };

/** A Scene instance with only what `onRoundEnd` reads, launched as if the round had just ended. */
const endRound = (scene: Game, status: RoundLike['status'], stage: number, maxHeight: number): void => {
    const lost = status === 'lost';
    Object.assign(scene, {
        stage,
        round: { status, loseReason: lost ? 'crushed' : null, maxHeight } satisfies RoundLike,
        scene: { launch: vi.fn() },
        cameras: { main: { shake: vi.fn() } },
    });
    (scene as unknown as { onRoundEnd(): void }).onRoundEnd();
};

describe('Game: best record on round end', () => {
    beforeEach(() => {
        fakeStore.record.mockClear();
    });

    it('records the stage and the maximum height on a game over', () => {
        endRound(new Game(), 'lost', 2, 7);
        expect(fakeStore.record).toHaveBeenCalledTimes(1);
        expect(fakeStore.record).toHaveBeenCalledWith(2007, 'STAGE 2  ↑ 7');
    });

    it('records the stage and the maximum height on a clear too', () => {
        endRound(new Game(), 'cleared', 1, 15);
        expect(fakeStore.record).toHaveBeenCalledTimes(1);
        expect(fakeStore.record).toHaveBeenCalledWith(1015, 'STAGE 1  ↑ 15');
    });

    it('records nothing for the Demo behind the Title', () => {
        endRound(new Demo(), 'lost', 2, 7);
        endRound(new Demo(), 'cleared', 1, 15);
        expect(fakeStore.record).not.toHaveBeenCalled();
    });
});
