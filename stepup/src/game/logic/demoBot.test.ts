import { describe, expect, it } from 'vitest';
import { DEMO_BUILD_Y_RATIO, DEMO_DODGE_REACH, SCREEN_WIDTH } from '../params';
import { decideDemoInput } from './demoBot';
import { createSim, stepSim, type Sim } from './sim';

const idle = () => 0;

/** A sim with no warnings or bullets unless a test adds them. */
const quietSim = (height = 528): Sim => {
    const s = createSim(height);
    s.field.spawnTimer = 1e9;
    return s;
};

/** A sim with the player in mid-air at (180, 100) and the view top at 0. */
const airSim = (): Sim => {
    const s = quietSim();
    s.viewTop = 0;
    s.player.x = 180;
    s.player.y = 100;
    s.player.vy = 0;
    s.player.lock = 0;
    s.player.onGround = false;
    return s;
};

describe('decideDemoInput: the button press', () => {
    it('jumps on the ground', () => {
        const s = quietSim();
        expect(s.player.onGround).toBe(true);
        expect(decideDemoInput(s, 0).actions).toBe(1);
    });

    it('presses nothing while rising after the jump', () => {
        const s = quietSim();
        stepSim(s, 0, 1, 1 / 60, idle);
        expect(s.player.vy).toBeLessThan(0);
        expect(decideDemoInput(s, 0).actions).toBe(0);
    });

    it('does not build at the top of a jump that is high on the screen', () => {
        const s = quietSim();
        stepSim(s, 0, 1, 1 / 60, idle);
        for (let i = 0; i < 60 && s.player.vy < 0; i++) stepSim(s, 0, 0, 1 / 60, idle);
        expect(s.player.vy).toBeGreaterThanOrEqual(0);
        expect(s.player.lock).toBeLessThanOrEqual(0);
        expect(decideDemoInput(s, 0).actions).toBe(0);
    });

    it('builds once the feet are at the build line, not one pixel above it (boundary)', () => {
        expect(DEMO_BUILD_Y_RATIO).toBe(0.65);
        const s = airSim();
        s.player.y = 528 * DEMO_BUILD_Y_RATIO;
        expect(decideDemoInput(s, 0).actions).toBe(1);
        s.player.y -= 1;
        expect(decideDemoInput(s, 0).actions).toBe(0);
    });

    it('does not build while still rising, even below the build line', () => {
        const s = airSim();
        s.player.y = 400;
        s.player.vy = -10;
        expect(decideDemoInput(s, 0).actions).toBe(0);
    });

    it('measures the build line from the view top, not from the world origin', () => {
        const s = airSim();
        s.viewTop = -1000;
        s.player.y = -1000 + 528 * DEMO_BUILD_Y_RATIO + 1;
        expect(decideDemoInput(s, 0).actions).toBe(1);
        s.player.y -= 2;
        expect(decideDemoInput(s, 0).actions).toBe(0);
    });

    it('does not build while the jump lock still runs, even when vy >= 0 (boundary at 0)', () => {
        const s = airSim();
        s.player.y = 400; // below the build line
        s.player.vy = 10;
        s.player.lock = 0.1;
        expect(decideDemoInput(s, 0).actions).toBe(0);
        s.player.lock = 0;
        expect(decideDemoInput(s, 0).actions).toBe(1);
    });

    it('a press in the air builds a platform and lands on it, then the next press jumps', () => {
        const s = airSim();
        s.player.y = 400; // below the build line
        const input = decideDemoInput(s, 0);
        expect(input).toEqual({ dir: 0, actions: 1 });
        stepSim(s, input.dir, input.actions, 1 / 60, idle);
        expect(s.platforms.filter((p) => p.kind === 'built')).toHaveLength(1);
        expect(s.player.onGround).toBe(true);
        expect(decideDemoInput(s, 0).actions).toBe(1);
    });
});

describe('decideDemoInput: where it moves', () => {
    it('wanders towards the target x: right at a quarter period, left at three quarters', () => {
        const s = quietSim();
        // DEMO_ROAM_X_PERIOD = 8: at 2 s the target is 180 + 360 x 0.25 = 270; at 6 s it is 90.
        expect(decideDemoInput(s, 2).dir).toBe(1);
        expect(decideDemoInput(s, 6).dir).toBe(-1);
    });

    it('stays put when the target is within the deadzone', () => {
        const s = quietSim();
        s.player.x = 270; // the target x at 2 s
        expect(decideDemoInput(s, 2).dir).toBe(0);
    });

    it('moves away from the screen edge', () => {
        const s = quietSim();
        s.player.x = 10; // against the left edge; the target at 2 s is 270
        expect(decideDemoInput(s, 2).dir).toBe(1);
    });

    it('moves away from a straight warning that will pass over the player', () => {
        const s = airSim();
        s.field.warns.push({ x: 210, vx: 0, vy: 200, t: 0.8 });
        expect(decideDemoInput(s, 0).dir).toBe(-1);
        const right = airSim();
        right.field.warns.push({ x: 150, vx: 0, vy: 200, t: 0.8 });
        expect(decideDemoInput(right, 0).dir).toBe(1);
    });

    it('predicts where a diagonal warning crosses the player (260, vx -110 crosses at about 209)', () => {
        const s = airSim();
        s.field.warns.push({ x: 260, vx: -110, vy: 200, t: 0.8 });
        expect(decideDemoInput(s, 0).dir).toBe(-1);
        // Far enough right that the crossing x is clear: stay on the roam target.
        const clear = airSim();
        clear.field.warns.push({ x: 340, vx: -110, vy: 200, t: 0.8 });
        expect(decideDemoInput(clear, 0).dir).toBe(0);
    });

    it('treats a homing warning as aiming at the player: any clear side over staying put', () => {
        const s = airSim();
        s.field.warns.push({ x: 50, vx: 0, vy: 200, t: 0.8, homing: true });
        const { dir } = decideDemoInput(s, 0);
        expect(Math.abs(dir)).toBe(1);
    });

    it('moves away from a bullet above that will cross at the player', () => {
        const s = airSim();
        s.field.bullets.push({ x: 200, y: 40, vx: 0, vy: 200 });
        expect(decideDemoInput(s, 0).dir).toBe(-1);
    });

    it('ignores a bullet already below the feet', () => {
        const s = airSim();
        s.field.bullets.push({ x: 180, y: 100 + 20, vx: 0, vy: 200 });
        expect(decideDemoInput(s, 0).dir).toBe(0);
    });

    it('treats a homing bullet above as aiming at the player', () => {
        const s = airSim();
        s.field.bullets.push({ x: 50, y: 40, vx: 0, vy: 200, homingLeft: 0.4 });
        const { dir } = decideDemoInput(s, 0);
        expect(Math.abs(dir)).toBe(1);
    });

    it('treats exactly DEMO_DODGE_REACH as safe and one pixel closer as dangerous', () => {
        const s = airSim();
        // xPred = 180 + DEMO_DODGE_REACH: candidate 180 is exactly at the reach; stay on the target.
        s.field.bullets.push({ x: 180 + DEMO_DODGE_REACH, y: 40, vx: 0, vy: 200 });
        expect(decideDemoInput(s, 0).dir).toBe(0);
        s.field.bullets[0].x -= 1;
        expect(decideDemoInput(s, 0).dir).toBe(-1);
    });

    it('is a pure function: the same state gives the same input and the sim is not changed', () => {
        const s = airSim();
        s.field.warns.push({ x: 200, vx: 20, vy: 200, t: 0.6 });
        s.field.bullets.push({ x: 120, y: 30, vx: -40, vy: 200 });
        const before = JSON.stringify(s);
        const first = decideDemoInput(s, 1.25);
        expect(decideDemoInput(s, 1.25)).toEqual(first);
        expect(JSON.stringify(s)).toBe(before);
    });

    it('moves inside the screen width even when a threat pushes it towards an edge', () => {
        const s = airSim();
        s.player.x = 15;
        s.field.warns.push({ x: 30, vx: 0, vy: 200, t: 0.8 });
        const { dir } = decideDemoInput(s, 0);
        expect(dir).toBe(1);
        expect(SCREEN_WIDTH).toBeGreaterThan(0);
    });
});
