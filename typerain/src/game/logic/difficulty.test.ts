import { describe, expect, it } from 'vitest';
import { fallSpeedAt, maxLenAt, spawnIntervalAt } from './difficulty';

describe('fallSpeedAt', () => {
    it('starts at 0.084 fall distances per second', () => {
        expect(fallSpeedAt(0)).toBeCloseTo(0.084, 10);
    });

    it('grows 0.0014 per second (0.224 at 100 s)', () => {
        expect(fallSpeedAt(100)).toBeCloseTo(0.224, 10);
    });

    it('reaches 0.28 at 140 s and does not change before that', () => {
        expect(fallSpeedAt(139)).toBeLessThan(0.28);
        expect(fallSpeedAt(139.9)).toBeCloseTo(0.084 + 0.0014 * 139.9, 10);
        expect(fallSpeedAt(140)).toBeCloseTo(0.28, 10);
    });

    it('raises the cap linearly from 0.28 at 140 s to 0.40 at 300 s', () => {
        expect(fallSpeedAt(220)).toBeCloseTo(0.34, 10);
        expect(fallSpeedAt(299)).toBeLessThan(0.4);
        expect(fallSpeedAt(300)).toBeCloseTo(0.4, 10);
    });

    it('stays at 0.40 after 300 s and never exceeds it', () => {
        expect(fallSpeedAt(301)).toBeCloseTo(0.4, 10);
        expect(fallSpeedAt(1000)).toBe(0.4);
    });
});

describe('spawnIntervalAt', () => {
    it('is 2.4 s at the start, 1.6 s at 40 s', () => {
        expect(spawnIntervalAt(0)).toBeCloseTo(2.4, 10);
        expect(spawnIntervalAt(40)).toBeCloseTo(1.6, 10);
    });

    it('bottoms out at 0.8 s from 80 s to 140 s', () => {
        expect(spawnIntervalAt(79)).toBeGreaterThan(0.8);
        expect(spawnIntervalAt(80)).toBeCloseTo(0.8, 10);
        expect(spawnIntervalAt(100)).toBeCloseTo(0.8, 10);
        expect(spawnIntervalAt(139.9)).toBeCloseTo(0.8, 10);
        expect(spawnIntervalAt(140)).toBeCloseTo(0.8, 10);
    });

    it('lowers the floor linearly from 0.8 s at 140 s to 0.6 s at 300 s', () => {
        expect(spawnIntervalAt(220)).toBeCloseTo(0.7, 10);
        expect(spawnIntervalAt(299)).toBeGreaterThan(0.6);
        expect(spawnIntervalAt(300)).toBeCloseTo(0.6, 10);
    });

    it('stays at 0.6 s after 300 s and never goes below', () => {
        expect(spawnIntervalAt(301)).toBeCloseTo(0.6, 10);
        expect(spawnIntervalAt(500)).toBe(0.6);
    });
});

describe('maxLenAt', () => {
    it('starts at 4 letters and grows by one every 20 s', () => {
        expect(maxLenAt(0)).toBe(4);
        expect(maxLenAt(19.9)).toBe(4);
        expect(maxLenAt(20)).toBe(5);
        expect(maxLenAt(79.9)).toBe(7);
    });

    it('stops at 8 letters from 80 s on', () => {
        expect(maxLenAt(80)).toBe(8);
        expect(maxLenAt(1000)).toBe(8);
    });
});
