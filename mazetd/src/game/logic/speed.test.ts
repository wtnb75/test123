import { describe, expect, it } from 'vitest';
import { setCell } from './board';
import { DT_MAX, SPEED_RATE } from './config';
import { createGame, type GameState, runFrame, startWave, toggleSpeed, update } from './world';

/** A wave-1 game with two turrets near the path, started and ready to run. */
function startedGame(): GameState {
    const s = createGame();
    setCell(s.board, 3, 2, 'turret');
    setCell(s.board, 5, 6, 'turret');
    startWave(s);
    return s;
}

function snapshot(s: GameState) {
    return {
        phase: s.phase,
        wave: s.wave,
        lives: s.lives,
        coins: s.coins,
        kills: s.kills,
        spawned: s.spawned,
        spawnClock: s.spawnClock,
        enemies: s.enemies.map((e) => ({ id: e.id, hp: e.hp, traveled: e.traveled })),
        charges: s.turrets.map((t) => t.charge)
    };
}

describe('toggleSpeed', () => {
    it('is ignored while building: the speed stays 1x and false is returned', () => {
        const s = createGame();
        expect(toggleSpeed(s)).toBe(false);
        expect(s.speed).toBe(1);
    });

    it('switches 1x to 2x and back to 1x on each call during a wave', () => {
        const s = startedGame();
        expect(s.speed).toBe(1);
        expect(toggleSpeed(s)).toBe(true);
        expect(s.speed).toBe(SPEED_RATE);
        expect(toggleSpeed(s)).toBe(true);
        expect(s.speed).toBe(1);
    });

    it('goes back to 1x when the wave ends, and the next wave starts at 1x', () => {
        const s = startedGame();
        toggleSpeed(s);
        let guard = 0;
        while (s.phase === 'wave' && guard++ < 5000) runFrame(s, 0.05);
        expect(s.phase).toBe('build');
        expect(s.speed).toBe(1);
        startWave(s);
        expect(s.speed).toBe(1);
    });

    it('goes back to 1x on game over', () => {
        const s = createGame();
        startWave(s);
        s.lives = 1;
        toggleSpeed(s);
        let guard = 0;
        while (s.phase === 'wave' && guard++ < 5000) runFrame(s, 0.1);
        expect(s.phase).toBe('gameover');
        expect(s.speed).toBe(1);
    });

    it('goes back to 1x on a clear', () => {
        const s = startedGame();
        s.wave = 10;
        s.spawned = 0;
        toggleSpeed(s);
        s.lives = 1000;
        let guard = 0;
        while (s.phase === 'wave' && guard++ < 20000) runFrame(s, 0.1);
        expect(s.phase).toBe('cleared');
        expect(s.speed).toBe(1);
    });
});

describe('runFrame', () => {
    it('runs one update at 1x', () => {
        const s = startedGame();
        const calls: string[] = [];
        runFrame(s, 0.05, (p) => calls.push(p));
        expect(calls).toEqual(['wave']);
        expect(s.spawnClock).toBeCloseTo(0.05, 10);
    });

    it('runs two updates of the same dt at 2x', () => {
        const s = startedGame();
        toggleSpeed(s);
        const calls: string[] = [];
        runFrame(s, 0.05, (p) => calls.push(p));
        expect(calls).toEqual(['wave', 'wave']);
        expect(s.spawnClock).toBeCloseTo(0.1, 10);
    });

    it('caps each of the 2x updates at DT_MAX, so a huge dt never moves time past two DT_MAX', () => {
        const s = startedGame();
        toggleSpeed(s);
        runFrame(s, 5);
        expect(s.spawnClock).toBeCloseTo(2 * DT_MAX, 10);
    });

    it('returns the phase after the last update that ran', () => {
        const s = createGame();
        expect(runFrame(s, 0.1)).toBe('build');
    });

    it('stops the remaining updates once the phase leaves wave, and the second call is not made', () => {
        const s = startedGame();
        toggleSpeed(s);
        s.lives = 1;
        // An enemy one pixel before G leaves in the first update of the frame.
        s.enemies.push({ id: 99, hp: 3, maxHp: 3, traveled: 12 * 56 - 1, x: 0, y: 0 });
        const calls: string[] = [];
        runFrame(s, 0.1, (p) => calls.push(p));
        expect(calls).toEqual(['gameover']);
    });

    it('reports every update of the frame through the callback while the phase stays wave', () => {
        const s = startedGame();
        toggleSpeed(s);
        let count = 0;
        runFrame(s, 0.02, () => count++);
        expect(count).toBe(SPEED_RATE);
    });
});

describe('2x gives the same result as 1x', () => {
    it('matches after N frames at 2x and 2N frames at 1x with the same dt', () => {
        for (const dt of [0.05, 0.0167, 0.1]) {
            const slow = startedGame();
            const fast = startedGame();
            toggleSpeed(fast);
            for (let i = 0; i < 400; i++) {
                runFrame(slow, dt);
                runFrame(slow, dt);
                runFrame(fast, dt);
                expect(snapshot(fast)).toEqual(snapshot(slow));
            }
        }
    });

    it('ends wave 1 with the same kills, lives and coins at 1x and 2x', () => {
        const slow = startedGame();
        const fast = startedGame();
        toggleSpeed(fast);
        let frames = 0;
        while ((slow.phase === 'wave' || fast.phase === 'wave') && frames++ < 20000) {
            runFrame(slow, 0.05);
            runFrame(slow, 0.05);
            runFrame(fast, 0.05);
        }
        expect(fast.phase).toBe('build');
        expect(slow.phase).toBe('build');
        expect(fast.kills).toBe(slow.kills);
        expect(fast.lives).toBe(slow.lives);
        expect(fast.coins).toBe(slow.coins);
        expect(fast.wave).toBe(slow.wave);
    });

    it('a 2x frame equals two plain update calls of the capped dt', () => {
        const a = startedGame();
        const b = startedGame();
        toggleSpeed(a);
        for (let i = 0; i < 50; i++) {
            runFrame(a, 0.3);
            update(b, 0.3);
            update(b, 0.3);
        }
        expect(snapshot(a)).toEqual(snapshot(b));
    });
});
