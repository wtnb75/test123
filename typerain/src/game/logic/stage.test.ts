import { describe, expect, it } from 'vitest';
import { WORD_MAX_LEN_START } from '../params';
import { createPause } from './pause';
import { StageBanner, stageLevel, stageText } from './stage';

const SPACE_CODE = 32;
const FRAME_MS = 16;

describe('stageLevel and stageText', () => {
    it('numbers the max word lengths from the starting 4 (level 1) up to 8 (level 5)', () => {
        expect(stageLevel(WORD_MAX_LEN_START)).toBe(1);
        expect(stageLevel(5)).toBe(2);
        expect(stageLevel(8)).toBe(5);
        expect(stageText(2)).toBe('LEVEL 2');
        expect(stageText(5)).toBe('LEVEL 5');
    });
});

describe('StageBanner', () => {
    it('shows nothing before the max word length rises', () => {
        const b = new StageBanner();
        expect(b.level).toBeNull();
        expect(b.remaining).toBe(0);
        expect(b.alpha).toBe(0);
        expect(b.step(0.1, 0)).toBeNull();
        expect(b.step(0.1, 19.9)).toBeNull();
        expect(b.level).toBeNull();
        expect(b.alpha).toBe(0);
    });

    it('returns LEVEL 2 once at t = 20 and not on the frames after it', () => {
        const b = new StageBanner();
        expect(b.step(0.1, 19.9)).toBeNull();
        expect(b.step(0.1, 20)).toBe(2);
        expect(b.level).toBe(2);
        expect(b.step(0.1, 20.1)).toBeNull();
        expect(b.step(0.1, 39.9)).toBeNull();
        expect(b.level).toBe(2);
    });

    it('goes on to LEVEL 3, 4 and 5 at 40, 60 and 80 s and stops there', () => {
        const b = new StageBanner();
        expect(b.step(0.1, 20)).toBe(2);
        expect(b.step(0.1, 40)).toBe(3);
        expect(b.step(0.1, 60)).toBe(4);
        expect(b.step(0.1, 80)).toBe(5);
        expect(b.step(0.1, 100)).toBeNull();
        expect(b.step(0.1, 1000)).toBeNull();
        expect(b.level).toBe(5);
    });

    it('reports one level when the elapsed time jumps over several rises', () => {
        const b = new StageBanner();
        expect(b.step(0.1, 80)).toBe(5);
        expect(b.level).toBe(5);
    });

    it('fades from 1 to 0 over 1.2 s and hides exactly at 1.2 s', () => {
        const b = new StageBanner();
        expect(b.step(0.1, 20)).toBe(2);
        expect(b.remaining).toBeCloseTo(1.2, 10);
        expect(b.alpha).toBe(1);

        expect(b.step(0.5, 20.5)).toBeNull();
        expect(b.remaining).toBeCloseTo(0.7, 10);
        expect(b.alpha).toBeCloseTo(0.7 / 1.2, 10);

        expect(b.step(0.5, 21)).toBeNull();
        expect(b.remaining).toBeCloseTo(0.2, 10);
        expect(b.alpha).toBeCloseTo(0.2 / 1.2, 10);

        expect(b.step(0.19, 21.19)).toBeNull();
        expect(b.level).toBe(2);
        expect(b.alpha).toBeGreaterThan(0);

        expect(b.step(0.01, 21.2)).toBeNull();
        expect(b.level).toBeNull();
        expect(b.remaining).toBe(0);
        expect(b.alpha).toBe(0);
    });

    it('keeps the banner time still while the game is paused and continues after a resume', () => {
        const pause = createPause();
        const banner = new StageBanner();
        let elapsed = 0;
        const frame = () => {
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) return;
            elapsed += dt;
            banner.step(dt, elapsed);
        };
        while (elapsed < 19.9) frame();
        while (banner.level === null) frame();
        expect(banner.level).toBe(2);
        expect(banner.remaining).toBeGreaterThan(1.1);
        const remaining = banner.remaining;
        const alpha = banner.alpha;

        pause.trigger();
        for (let i = 0; i < 100; i++) frame(); // 1.6 s of paused frames
        expect(banner.level).toBe(2);
        expect(banner.remaining).toBe(remaining);
        expect(banner.alpha).toBe(alpha);

        expect(pause.acceptKeyDown(SPACE_CODE, false)).toBe(false);
        frame();
        expect(banner.level).toBe(2);
        expect(banner.remaining).toBeCloseTo(remaining - FRAME_MS / 1000, 10);
        expect(banner.alpha).toBeLessThan(alpha);
    });
});
