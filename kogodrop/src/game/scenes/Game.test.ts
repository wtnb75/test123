import { describe, expect, it, vi } from 'vitest';
import { kogoList } from '../data/kogoList';
import { initialStreak, recordStreak, type StreakState } from '../logic/streak';
import type { GameConfig } from '../logic/types';

// Vitest runs without a DOM and Phaser cannot load there: both are replaced by the little the Scene uses.
vi.mock('phaser', () => ({
    Scene: class {},
    Geom: { Rectangle: class {} },
    Input: {},
}));

import { Game } from './Game';

const config: GameConfig = {
    langMode: { tile: 'kogo', slot: 'jp' },
    difficulty: 'normal',
    questionCount: 10,
};

type GameInternals = {
    streak: StreakState;
    isRetry: boolean;
};

const internals = (game: Game) => game as unknown as GameInternals;

const startRoundWithStreak = () => {
    const game = new Game();
    game.init(config);
    internals(game).streak = recordStreak(recordStreak(initialStreak(), true), true);
    return game;
};

describe('Game round start', () => {
    it('resets the streak to 0 when "もう一度" starts the next round', () => {
        const game = startRoundWithStreak();
        expect(internals(game).streak).toEqual({ current: 2, max: 2 });
        game.init(config);
        expect(internals(game).streak).toEqual({ current: 0, max: 0 });
    });

    it('resets the streak to 0 when a retry round ("再挑戦") starts', () => {
        const game = startRoundWithStreak();
        game.init({ ...config, retryEntries: [kogoList[0]] });
        expect(internals(game).isRetry).toBe(true);
        expect(internals(game).streak).toEqual({ current: 0, max: 0 });
    });
});
