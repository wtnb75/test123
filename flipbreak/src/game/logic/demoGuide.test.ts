import { describe, expect, it } from 'vitest';
import {
    DEMO_FINGER_LEFT,
    DEMO_FINGER_R,
    DEMO_FINGER_RIGHT,
    DEMO_RELEASE_PULSE,
    DEMO_RELEASE_RING_MAX_R,
    DEMO_RELEASE_RING_MIN_R,
    DEMO_RUN_SECONDS,
    H,
    W,
} from '../params';
import { decideDemoInput, demoRunParams, newDemoBotState } from './demoBot';
import { demoGuideFrame, newDemoGuideState, PLUNGER_FINGER, stepDemoGuide, type DemoGuideView } from './demoGuide';
import { GameSession, type FrameInput } from './session';

const view = (part: Partial<DemoGuideView> = {}): DemoGuideView => ({
    left: false,
    right: false,
    ready: false,
    charge: false,
    phase: 'playing',
    ...part,
});

describe('demoGuide: the bot holding the plunger', () => {
    it('holds while the ball is ready and the bot charges, with no release ring yet', () => {
        const state = newDemoGuideState();
        const hold = view({ ready: true, charge: true });
        stepDemoGuide(state, hold, 1 / 60);
        expect(state).toEqual({ holding: true, releaseT: -1 });
        expect(demoGuideFrame(state, hold).plunger).toBe('hold');
        stepDemoGuide(state, hold, 1 / 60);
        expect(state).toEqual({ holding: true, releaseT: -1 });
        expect(demoGuideFrame(state, hold).plunger).toBe('hold');
    });

    it('starts a release ring on the step after letting go and fades it out over DEMO_RELEASE_PULSE', () => {
        const state = newDemoGuideState();
        stepDemoGuide(state, view({ ready: true, charge: true }), 1 / 60);
        const released = view({ ready: false, charge: false });
        stepDemoGuide(state, released, 1 / 60);
        expect(state.releaseT).toBe(0);
        const first = demoGuideFrame(state, released);
        expect(first.plunger).toBe('release');
        expect(first.releaseRadius).toBeCloseTo(DEMO_RELEASE_RING_MIN_R, 9);
        expect(first.releaseAlpha).toBeCloseTo(1, 9);

        stepDemoGuide(state, released, DEMO_RELEASE_PULSE / 2);
        const half = demoGuideFrame(state, released);
        expect(half.plunger).toBe('release');
        expect(half.releaseRadius).toBeCloseTo((DEMO_RELEASE_RING_MIN_R + DEMO_RELEASE_RING_MAX_R) / 2, 9);
        expect(half.releaseAlpha).toBeCloseTo(0.5, 9);

        stepDemoGuide(state, released, DEMO_RELEASE_PULSE);
        expect(state.releaseT).toBe(-1);
        const done = demoGuideFrame(state, released);
        expect(done.plunger).toBe('none');
        expect(done.releaseRadius).toBe(0);
        expect(done.releaseAlpha).toBe(0);
    });

    it('does not show a release ring when the bot never held the plunger', () => {
        const state = newDemoGuideState();
        stepDemoGuide(state, view({ ready: true, charge: false }), 1 / 60);
        expect(state).toEqual({ holding: false, releaseT: -1 });
        expect(demoGuideFrame(state, view()).plunger).toBe('none');
    });

    it('only charges while playing with the ball ready', () => {
        for (const part of [
            { ready: false, charge: true },
            { ready: true, charge: true, phase: 'stageClear' as const },
            { ready: true, charge: true, phase: 'ending' as const },
        ]) {
            const state = newDemoGuideState();
            stepDemoGuide(state, view(part), 1 / 60);
            expect(state.holding).toBe(false);
            expect(demoGuideFrame(state, view(part)).plunger).toBe('none');
        }
    });

    it('shows the ring again when the bot lets go of a second launch', () => {
        const state = newDemoGuideState();
        const hold = view({ ready: true, charge: true });
        const released = view({ ready: false });
        for (let launch = 0; launch < 2; launch++) {
            stepDemoGuide(state, hold, 1 / 60);
            stepDemoGuide(state, released, 1 / 60);
            expect(demoGuideFrame(state, released).plunger).toBe('release');
            stepDemoGuide(state, released, DEMO_RELEASE_PULSE);
            expect(demoGuideFrame(state, released).plunger).toBe('none');
        }
    });
});

describe('demoGuide: the flipper fingers and positions', () => {
    it('mirrors the bot input for the left and right flippers', () => {
        const state = newDemoGuideState();
        expect(demoGuideFrame(state, view({ left: true })).left).toBe(true);
        expect(demoGuideFrame(state, view({ left: true })).right).toBe(false);
        expect(demoGuideFrame(state, view({ right: true })).right).toBe(true);
        expect(demoGuideFrame(state, view({ left: true, right: true }))).toMatchObject({ left: true, right: true });
    });

    it('keeps the fingers on the screen: left and right pointing down, the plunger pointing left at the ball', () => {
        // Hand size: the hand reaches about 4.3 × the size from the fingertip, half as wide as that bound.
        const reach = DEMO_FINGER_R * 4.3;
        const half = DEMO_FINGER_R * 1.5;
        for (const p of [DEMO_FINGER_LEFT, DEMO_FINGER_RIGHT]) {
            expect(p.x - half).toBeGreaterThanOrEqual(0);
            expect(p.x + half).toBeLessThanOrEqual(W);
            expect(p.y - DEMO_FINGER_R).toBeGreaterThanOrEqual(0);
            expect(p.y + reach).toBeLessThanOrEqual(H);
        }
        expect(DEMO_FINGER_LEFT.x).toBeLessThan(DEMO_FINGER_RIGHT.x);
        // The plunger finger is rotated a quarter turn, so its hand extends left from the ball.
        expect(PLUNGER_FINGER.x - reach).toBeGreaterThanOrEqual(0);
        expect(PLUNGER_FINGER.x + DEMO_FINGER_R).toBeLessThanOrEqual(W);
        expect(PLUNGER_FINGER.y - half).toBeGreaterThanOrEqual(0);
        expect(PLUNGER_FINGER.y + half).toBeLessThanOrEqual(H);
        // The release ring at its widest, with its 2 px line, still fits the screen.
        expect(PLUNGER_FINGER.x + DEMO_RELEASE_RING_MAX_R + 1).toBeLessThanOrEqual(W);
        expect(PLUNGER_FINGER.y + DEMO_RELEASE_RING_MAX_R + 1).toBeLessThanOrEqual(H);
    });
});

describe('the Title demo shows flipper presses and a hold-then-release launch', () => {
    const DT = 1000 / 60;

    it('produces both flipper fingers, plunger hold frames and release rings that match launches', () => {
        const s = new GameSession();
        const params = demoRunParams(0);
        const bot = newDemoBotState(0);
        const input: FrameInput = { left: false, right: false, charge: false };
        const state = newDemoGuideState();
        const frames = Math.round((DEMO_RUN_SECONDS * 1000) / DT);
        let leftFrames = 0;
        let rightFrames = 0;
        let holdFrames = 0;
        let releaseFrames = 0;
        let launches = 0;
        for (let f = 0; f < frames; f++) {
            decideDemoInput(s, params, bot, DT / 1000, input);
            const ev = s.frame(input, DT);
            const v: DemoGuideView = {
                left: input.left,
                right: input.right,
                ready: s.ready,
                charge: input.charge,
                phase: s.phase,
            };
            stepDemoGuide(state, v, DT / 1000);
            const frame = demoGuideFrame(state, v);
            if (frame.left) leftFrames++;
            if (frame.right) rightFrames++;
            if (frame.plunger === 'hold') holdFrames++;
            if (frame.plunger === 'release') releaseFrames++;
            if (ev.launched) launches++;
        }
        expect(launches).toBeGreaterThan(0);
        expect(leftFrames).toBeGreaterThan(0);
        expect(rightFrames).toBeGreaterThan(0);
        expect(holdFrames).toBeGreaterThan(0);
        expect(releaseFrames).toBeGreaterThan(0);
        // The ring is shorter than a frame count of launches: one ring per launch (it lasts DEMO_RELEASE_PULSE).
        expect(releaseFrames).toBeLessThanOrEqual(Math.ceil((launches * DEMO_RELEASE_PULSE * 1000) / DT) + launches);
    });
});
