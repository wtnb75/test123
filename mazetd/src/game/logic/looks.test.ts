import { describe, expect, it } from 'vitest';
import { BOSS_RADIUS, ENEMY_RADIUS, FAST_RADIUS, FLYER_RADIUS, TANK_RADIUS } from './config';
import { BUILDING_LOOK, ENEMY_LOOK, SELL_LABEL, TERRAIN_LOOK, toolLabel } from './looks';

describe('neon terrain looks', () => {
    it('defines a look for every terrain kind', () => {
        expect(Object.keys(TERRAIN_LOOK).sort()).toEqual(['plain', 'rock', 'swamp']);
    });

    it('tells each terrain kind apart by shape and colour', () => {
        const looks = Object.values(TERRAIN_LOOK);
        expect(new Set(looks.map((l) => l.shape)).size).toBe(looks.length);
        expect(new Set(looks.map((l) => l.color)).size).toBe(looks.length);
        expect(new Set(looks.map((l) => `${l.shape}:${l.color}`)).size).toBe(looks.length);
    });
});

describe('neon building looks', () => {
    it('defines a look for every building kind', () => {
        expect(Object.keys(BUILDING_LOOK).sort()).toEqual(['slow', 'splash', 'turret', 'wall']);
    });

    it('tells each building kind apart by shape and colour without relying on colour alone', () => {
        const looks = Object.values(BUILDING_LOOK);
        expect(new Set(looks.map((l) => l.shape)).size).toBe(looks.length);
        expect(new Set(looks.map((l) => l.color)).size).toBe(looks.length);
        expect(new Set(looks.map((l) => `${l.shape}:${l.color}`)).size).toBe(looks.length);
    });

    it('draws a clear pictogram for each building kind', () => {
        expect(Object.fromEntries(Object.entries(BUILDING_LOOK).map(([kind, look]) => [kind, look.shape]))).toEqual({
            wall: 'bricks',
            turret: 'cannon',
            slow: 'snowflake',
            splash: 'burst'
        });
    });

    it('gives every tool its documented short English label, distinct from the others', () => {
        expect(Object.fromEntries(Object.entries(BUILDING_LOOK).map(([kind, look]) => [kind, look.label]))).toEqual({
            wall: 'WALL',
            turret: 'SHOT',
            slow: 'SLOW',
            splash: 'BLAST'
        });
        expect(SELL_LABEL).toBe('SELL');
        expect(toolLabel('wall')).toBe('WALL');
        expect(toolLabel('turret')).toBe('SHOT');
        expect(toolLabel('slow')).toBe('SLOW');
        expect(toolLabel('splash')).toBe('BLAST');
        expect(toolLabel('sell')).toBe('SELL');
        const labels = ['wall', 'turret', 'slow', 'splash', 'sell'].map((kind) => toolLabel(kind as Parameters<typeof toolLabel>[0]));
        expect(new Set(labels).size).toBe(labels.length);
        expect(labels.every((label) => /^[A-Z]+$/.test(label))).toBe(true);
    });
});

describe('neon enemy looks', () => {
    it('defines a look for every enemy kind', () => {
        expect(Object.keys(ENEMY_LOOK).sort()).toEqual(['boss', 'fast', 'flyer', 'normal', 'tank']);
    });

    it('keeps the spec radii and shapes (flyers are the only diamonds)', () => {
        expect(ENEMY_LOOK.normal).toMatchObject({ shape: 'circle', radius: ENEMY_RADIUS });
        expect(ENEMY_LOOK.fast).toMatchObject({ shape: 'circle', radius: FAST_RADIUS });
        expect(ENEMY_LOOK.tank).toMatchObject({ shape: 'circle', radius: TANK_RADIUS });
        expect(ENEMY_LOOK.flyer).toMatchObject({ shape: 'diamond', radius: FLYER_RADIUS });
        expect(ENEMY_LOOK.boss).toMatchObject({ shape: 'circle', radius: BOSS_RADIUS });
    });

    it('tells every pair of enemy kinds apart by shape, radius or colour', () => {
        const entries = Object.values(ENEMY_LOOK);
        expect(new Set(entries.map((l) => `${l.shape}:${l.radius}:${l.color}`)).size).toBe(entries.length);
        expect(new Set(entries.map((l) => l.color)).size).toBe(entries.length);
    });
});
