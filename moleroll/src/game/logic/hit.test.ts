import { describe, expect, it } from 'vitest';
import { findHit, popScreen } from './hit';
import { IDENTITY, apply, project, rotY, spun } from './math';
import { createPopLayout, layoutPop, popCovers } from './popShape';
import type { Pop } from './pop';
import { popIn } from './testing';

const O = { x: 270, y: 480 };

describe('findHit (identity pose: the +Z face is in front)', () => {
    it('hits the middle +Z Pop (hole 40, fully out) at the screen centre', () => {
        expect(findHit([popIn(40)], IDENTITY, 270, 480, O)).toBe(0);
    });

    it('puts hole 37 about 94.98 px above the centre (lifted 0.3, scale factor 6/4.7)', () => {
        const s = popScreen(popIn(37), IDENTITY, O);
        expect(s.x).toBe(270);
        expect(s.y).toBeCloseTo(480 - 0.62 * 120 * (6 / 4.7), 6);
    });

    it('hits at exactly the hit radius (32 px) and misses just beyond it', () => {
        const s = popScreen(popIn(37), IDENTITY, O);
        expect(findHit([popIn(37)], IDENTITY, s.x + 32, s.y, O)).toBe(0);
        expect(findHit([popIn(37)], IDENTITY, s.x + 32.1, s.y, O)).toBe(-1);
    });

    it('follows the pose: turned by -π/2 about Y, the +X face (hole 4) is in front and +Z is edge-on', () => {
        // Ry(-π/2): x' = -z, z' = x. The lifted point of hole 4 is (1.3, 0, 0) → (0, 0, 1.3): at the centre.
        const turned = rotY(-Math.PI / 2);
        expect(findHit([popIn(4)], turned, 270, 480, O)).toBe(0);
        expect(findHit([popIn(40)], turned, 270, 480, O)).toBe(-1);
        expect(findHit([popIn(4)], IDENTITY, 270, 480, O)).toBe(-1);
    });

    it('misses when there is no Pop', () => {
        expect(findHit([], IDENTITY, 270, 480, O)).toBe(-1);
    });

    it('ignores a Pop on a face that is not seen, even right under the tap', () => {
        // Hole 49 (-Z face) lifted projects behind the centre, to (270, 480) as well.
        expect(findHit([popIn(49)], IDENTITY, 270, 480, O)).toBe(-1);
    });

    it('ignores a Pop that is not out far enough yet', () => {
        expect(findHit([popIn(40, 'mole', 0.05)], IDENTITY, 270, 480, O)).toBe(-1);
    });

    it('takes the Pop nearest the viewer when two overlap on screen', () => {
        const base = popIn(40);
        const near: Pop = { ...base, hole: { ...base.hole, id: 40, center: [0, 0, 1] } };
        const far: Pop = { ...base, hole: { ...base.hole, id: 41, center: [0, 0, 0.5] } };
        expect(findHit([far, near], IDENTITY, 270, 480, O)).toBe(1);
        expect(findHit([near, far], IDENTITY, 270, 480, O)).toBe(0);
    });

    it('takes the smaller hole id when two overlapping Pops are equally near', () => {
        const base = popIn(40);
        const a: Pop = { ...base, hole: { ...base.hole, id: 7 } };
        const b: Pop = { ...base, hole: { ...base.hole, id: 3 } };
        expect(findHit([a, b], IDENTITY, 270, 480, O)).toBe(1);
        expect(findHit([b, a], IDENTITY, 270, 480, O)).toBe(0);
    });
});

describe('findHit on the drawn body, beyond the hit radius', () => {
    // hole 40 turned 1.2 rad about Y: seen at a slant, so the body stretches sideways from its hole
    const slant = spun(IDENTITY, 1.2, 0);
    const root = project(apply(slant, popIn(40).hole.center), O);

    it('hits the root of the body, 38.8 px from the head', () => {
        const head = popScreen(popIn(40), slant, O);
        expect(Math.hypot(root.x - head.x, root.y - head.y)).toBeCloseTo(38.75, 1);
        expect(findHit([popIn(40)], slant, root.x, root.y, O)).toBe(0);
    });

    it('does not hit the body of a Pop that is not out far enough', () => {
        expect(findHit([popIn(40, 'mole', 0.02)], slant, root.x, root.y, O)).toBe(-1);
    });

    it('hits the tip of a cat ear, which a mole does not have', () => {
        const layout = createPopLayout();
        layoutPop(layout, popIn(40, 'cat'), IDENTITY, O);
        const [tip, b1, b2] = layout.ears[0].points;
        // just inside the tip
        const x = tip.x * 0.94 + ((b1.x + b2.x) / 2) * 0.06;
        const y = tip.y * 0.94 + ((b1.y + b2.y) / 2) * 0.06;
        expect(Math.hypot(x - 270, y - 480)).toBeGreaterThan(32);
        expect(findHit([popIn(40, 'cat')], IDENTITY, x, y, O)).toBe(0);
        expect(findHit([popIn(40, 'mole')], IDENTITY, x, y, O)).toBe(-1);
    });

    it('takes the nearer Pop where one body and another radius overlap', () => {
        const base = popIn(40);
        const far: Pop = { ...base, hole: { ...base.hole, id: 41, center: [0, 0, 0.7] } };
        expect(findHit([far], slant, root.x, root.y, O)).toBe(0);
        // the far one is hit within the radius, the near one (larger z) only on its body
        expect(findHit([far, base], slant, root.x, root.y, O)).toBe(1);
        expect(findHit([base, far], slant, root.x, root.y, O)).toBe(0);
    });
});

describe('popCovers', () => {
    it('includes the inside and the edge whichever way round the corners go', () => {
        const layout = createPopLayout();
        layoutPop(layout, popIn(40), IDENTITY, O);
        const square = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
        ];
        for (const hull of [square, [...square].reverse()]) {
            const shaped = { ...layout, hull };
            expect(popCovers(shaped, 'mole', 5, 5)).toBe(true);
            expect(popCovers(shaped, 'mole', 10, 5)).toBe(true);
            expect(popCovers(shaped, 'mole', 10.1, 5)).toBe(false);
        }
    });
});
