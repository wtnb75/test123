import { describe, expect, it } from 'vitest';
import type { RawInput } from './input';
import { titleStart } from './stage';
import { titleDifficultyPick, titleStartStage } from './titleStart';

/** The latched presses of one frame: keys pressed (by `KeyboardEvent.code`) and where each press began. */
const frame = (keys: string[] = [], presses: [number, number][] = []): RawInput => ({
    keys: new Set(),
    pointers: [],
    pressedKeys: new Set(keys),
    pointerPressed: presses.length > 0,
    pressPoints: presses.map(([x, y]) => ({ x, y })),
    quickTaps: [],
    cancelled: new Set(),
});

describe('titleStartStage (docs/spec/title-demo.md "操作仕様")', () => {
    const resumed = titleStart(4);
    const single = titleStart(null);

    it('starts the saved stage from Space or Enter when there is a resume button', () => {
        expect(titleStartStage(frame(['Space']), resumed)).toBe(4);
        expect(titleStartStage(frame(['Enter']), resumed)).toBe(4);
    });

    it('starts the saved stage from a tap anywhere except the STAGE 1 button', () => {
        expect(titleStartStage(frame([], [[180, 660]]), resumed)).toBe(4);
        expect(titleStartStage(frame([], [[180, 100]]), resumed)).toBe(4);
        expect(titleStartStage(frame([], [[185, 660]]), resumed)).toBe(4);
        expect(titleStartStage(frame([], [[350, 660]]), resumed)).toBe(4);
    });

    it('starts STAGE 1 from a tap on the STAGE 1 button', () => {
        expect(titleStartStage(frame([], [[268, 660]]), resumed)).toBe(1);
        expect(titleStartStage(frame([], [[186, 608]]), resumed)).toBe(1);
        expect(titleStartStage(frame([], [[349.9, 711.9]]), resumed)).toBe(1);
    });

    it('ignores other keys and an empty frame', () => {
        expect(titleStartStage(frame(), resumed)).toBeNull();
        expect(titleStartStage(frame(['ArrowLeft', 'KeyT']), resumed)).toBeNull();
        expect(titleStartStage(frame(), resumed)).toBeNull();
    });

    it('keeps the single START behavior (stage 1, tap anywhere) when there is no saved stage', () => {
        expect(single.secondary).toBeNull();
        expect(titleStartStage(frame(['Space']), single)).toBe(1);
        expect(titleStartStage(frame(['Enter']), single)).toBe(1);
        expect(titleStartStage(frame([], [[268, 660]]), single)).toBe(1);
        expect(titleStartStage(frame([], [[180, 672]]), single)).toBe(1);
        expect(titleStartStage(frame(), single)).toBeNull();
    });

    it('picks the difficulty from a tap on its icon and does not start on that tap', () => {
        const slowTap = frame([], [[126, 552]]);
        expect(titleDifficultyPick(slowTap)).toBe('slow');
        expect(titleStartStage(slowTap, resumed)).toBeNull();
        expect(titleStartStage(slowTap, single)).toBeNull();

        const normalTap = frame([], [[234, 552]]);
        expect(titleDifficultyPick(normalTap)).toBe('normal');
        expect(titleStartStage(normalTap, resumed)).toBeNull();

        // Left/top edges belong to the icon, right/bottom edges do not; the gap belongs to neither.
        expect(titleDifficultyPick(frame([], [[74, 500]]))).toBe('slow');
        expect(titleDifficultyPick(frame([], [[177.9, 603.9]]))).toBe('slow');
        expect(titleDifficultyPick(frame([], [[178, 552]]))).toBeNull();
        expect(titleDifficultyPick(frame([], [[180, 552]]))).toBeNull();
        expect(titleDifficultyPick(frame([], [[182, 500]]))).toBe('normal');
        expect(titleDifficultyPick(frame([], [[286, 552]]))).toBeNull();
        expect(titleDifficultyPick(frame([], [[126, 499]]))).toBeNull();
        expect(titleDifficultyPick(frame([], [[126, 604]]))).toBeNull();
        expect(titleDifficultyPick(frame(['Space']))).toBeNull();
    });

    it('still starts when a tap on an icon comes together with a tap elsewhere', () => {
        const both = frame([], [[126, 552], [180, 660]]);
        expect(titleDifficultyPick(both)).toBe('slow');
        expect(titleStartStage(both, resumed)).toBe(4);
        expect(titleStartStage(frame([], [[126, 552], [180, 100]]), single)).toBe(1);
    });

    it('keeps Space and Enter starting the primary stage (icons are tap only)', () => {
        expect(titleDifficultyPick(frame(['Space']))).toBeNull();
        expect(titleStartStage(frame(['Space']), resumed)).toBe(4);
        expect(titleStartStage(frame(['Enter']), single)).toBe(1);
    });
});
