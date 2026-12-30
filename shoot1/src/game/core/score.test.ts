import { describe, expect, it } from 'vitest';
import { addExplosionScore, createScoreState, explosionPoints, placeKillPopup, totalScore } from './score';

const blast = (enemies: number, bullets: number, chainCount: number) => ({
    removedEnemies: Array.from({ length: enemies }, (_, i) => ({ id: i, x: 0, y: 0, kind: 'formation' as const })),
    removedBulletIds: Array.from({ length: bullets }, (_, i) => i),
    chainCount
});

const toughBlast = (tough: number, normal: number, bullets: number, chainCount: number) => ({
    removedEnemies: [
        ...Array.from({ length: normal }, (_, i) => ({ id: i, x: 0, y: 0, kind: 'formation' as const })),
        ...Array.from({ length: tough }, (_, i) => ({ id: 100 + i, x: 0, y: 0, kind: 'tough' as const }))
    ],
    removedBulletIds: Array.from({ length: bullets }, (_, i) => i),
    chainCount
});

describe('explosionPoints', () => {
    it('gives 50 per enemy and 5 per bullet for the first blast', () => {
        expect(explosionPoints(blast(1, 0, 0))).toBe(50);
        expect(explosionPoints(blast(0, 1, 0))).toBe(5);
        expect(explosionPoints(blast(2, 3, 0))).toBe(115);
    });

    it('multiplies by (1 + chain count)', () => {
        expect(explosionPoints(blast(2, 3, 1))).toBe(230);
        expect(explosionPoints(blast(2, 3, 2))).toBe(345);
    });

    it('gives nothing when the blast removed nothing', () => {
        expect(explosionPoints(blast(0, 0, 3))).toBe(0);
    });

    it('gives 150 for a tough enemy and multiplies it with the chain count like the others', () => {
        expect(explosionPoints(toughBlast(1, 0, 0, 0))).toBe(150);
        expect(explosionPoints(toughBlast(1, 1, 0, 1))).toBe(400);
        expect(explosionPoints(toughBlast(1, 0, 1, 2))).toBe(465);
    });
});

describe('score state', () => {
    it('adds up the explosions on top of the survival score', () => {
        const state = createScoreState();
        expect(addExplosionScore(state, blast(2, 3, 0))).toBe(115);
        expect(addExplosionScore(state, blast(1, 0, 1))).toBe(100);
        // 12.345 s × 10 = 123 (floored), plus 215 from the blasts
        expect(totalScore(state, 12345)).toBe(338);
    });

    it('starts from zero blast points again after a restart', () => {
        const first = createScoreState();
        addExplosionScore(first, blast(3, 0, 0));
        expect(totalScore(createScoreState(), 0)).toBe(0);
        expect(totalScore(createScoreState(), 5000)).toBe(50);
    });
});

describe('placeKillPopup', () => {
    it('starts below the blast center', () => {
        expect(placeKillPopup(240, 300, [])).toEqual({ x: 240, y: 330 });
    });

    it('stays clear of the HUD and inside the screen', () => {
        expect(placeKillPopup(12, 12, [])).toEqual({ x: 60, y: 170 });
        expect(placeKillPopup(468, 708, [])).toEqual({ x: 420, y: 700 });
    });

    it('moves down off a popup it would cover, or up at the bottom edge', () => {
        expect(placeKillPopup(240, 300, [{ x: 250, y: 330 }])).toEqual({ x: 240, y: 368 });
        expect(placeKillPopup(240, 708, [{ x: 240, y: 700 }])).toEqual({ x: 240, y: 662 });
    });

    it('tries further away when the nearest slots are taken', () => {
        const taken = [{ x: 240, y: 330 }, { x: 240, y: 368 }, { x: 240, y: 292 }];
        expect(placeKillPopup(240, 300, taken)).toEqual({ x: 240, y: 406 });
    });

    it('leaves popups that are far apart alone', () => {
        expect(placeKillPopup(240, 300, [{ x: 360, y: 330 }, { x: 240, y: 368 }])).toEqual({ x: 240, y: 330 });
    });

    it('keeps the wanted position when no slot is free', () => {
        const taken = Array.from({ length: 16 }, (_, i) => ({ x: 240, y: 140 + i * 38 }));
        expect(placeKillPopup(240, 300, taken)).toEqual({ x: 240, y: 330 });
    });
});
