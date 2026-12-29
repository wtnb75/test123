import { describe, expect, it } from 'vitest';
import { points } from './fixtures';
import { CPU, type Line, PLAYER } from './rules';
import { clearFrame, clearTimeline } from './timeline';

describe('clearTimeline', () => {
    const row: Line = { owner: PLAYER, cells: [0, 1, 2] };
    const column: Line = { owner: PLAYER, cells: [0, 3, 6] };

    it('starts the orbs at 225 ms, lands them at 675 ms and ends at 720 ms', () => {
        const timeline = clearTimeline([row], points(0, 0));
        expect(timeline.orbDelayMs).toBe(225);
        expect(timeline.orbDelayMs + timeline.orbMs).toBe(675);
        expect(timeline.endMs).toBe(720);
    });

    it('flies from the middle of the line to the next free slot', () => {
        expect(clearTimeline([column], points(1, 0)).orbs).toEqual([{ owner: PLAYER, from: 3, slot: 1 }]);
    });

    it('fills consecutive slots for two lines of one owner and counts each owner apart', () => {
        const cpu: Line = { owner: CPU, cells: [6, 7, 8] };
        expect(clearTimeline([row, column, cpu], points(0, 2)).orbs.map((orb) => orb.slot)).toEqual([0, 1, 2]);
    });

    it('sends points beyond the goal to the last slot', () => {
        expect(clearTimeline([row, column], points(2, 0)).orbs.map((orb) => orb.slot)).toEqual([2, 2]);
    });
});

describe('vanishing stones', () => {
    it('starts at 450 ms so that the stones are gone at 720 ms, a shared stone once', () => {
        const lines: Line[] = [
            { owner: PLAYER, cells: [0, 1, 2] },
            { owner: PLAYER, cells: [0, 3, 6] },
        ];
        const timeline = clearTimeline(lines, { [PLAYER]: 0, [CPU]: 0 });
        expect(timeline.vanishDelayMs).toBe(450);
        expect(timeline.endMs).toBe(720);
        expect(timeline.cells).toEqual([0, 1, 2, 3, 6]);
    });
});

describe('the clearing effect on one clock', () => {
    const timeline = clearTimeline([{ owner: PLAYER, cells: [0, 1, 2] }], { [PLAYER]: 0, [CPU]: 0 });

    it('shows the orb from 225 ms and lands it at 675 ms', () => {
        expect(clearFrame(timeline, 224)).toMatchObject({ orbShown: false, orbProgress: 0 });
        expect(clearFrame(timeline, 225)).toMatchObject({ orbShown: true, orbProgress: 0 });
        expect(clearFrame(timeline, 450).orbProgress).toBe(0.125);
        expect(clearFrame(timeline, 674).orbArrived).toBe(false);
        expect(clearFrame(timeline, 675)).toMatchObject({ orbArrived: true, orbProgress: 1 });
    });

    it('shrinks the stones from 450 ms to nothing at 720 ms', () => {
        expect(clearFrame(timeline, 450)).toMatchObject({ vanishing: false, stoneScale: 1 });
        expect(clearFrame(timeline, 585).stoneScale).toBe(0.75);
        expect(clearFrame(timeline, 720)).toMatchObject({ vanishing: true, stoneScale: 0 });
    });

    it('has landed the orb and removed the stones however late the last frame is', () => {
        expect(clearFrame(timeline, 5000)).toMatchObject({ orbArrived: true, orbProgress: 1, stoneScale: 0 });
    });
});
