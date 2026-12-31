// The COPY LOG button as the Result scene drives it. Phaser and the Scene helpers are replaced by stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
    const trace: { enabled: boolean; toJson: () => string; entries: unknown[] } = {
        enabled: false,
        toJson: () => '',
        entries: [],
    };
    return {
        buttons: [] as { label: string; onPress: () => void }[],
        copyText: vi.fn(),
        trace,
    };
});

vi.mock('phaser', () => ({
    Scene: class {},
    Scale: { Events: { RESIZE: 'resize' } },
}));

vi.mock('../logic/best', () => ({
    formatBest: () => 'BEST 0',
    recordBest: () => ({ best: 0, isNew: false }),
}));

vi.mock('../logic/clipboard', () => ({ copyText: state.copyText }));

vi.mock('./typingInput', () => ({
    inputTrace: () => state.trace,
    typingInput: () => ({ focus: vi.fn() }),
}));

vi.mock('./ui', () => ({
    addLabel: () => ({ setPosition: vi.fn() }),
    addButton: (_scene: unknown, _x: number, _y: number, label: string, onPress: () => void) => {
        state.buttons.push({ label, onPress });
        return { moveTo: vi.fn(), reset: vi.fn(), refresh: vi.fn() };
    },
    bestStore: {},
    COLOR: { sub: '#ccd6e0', accent: '#ffd166' },
    onEnter: vi.fn(),
    RotateGuard: class {
        active = false;
    },
}));

vi.mock('./render', () => ({
    logicalSize: () => ({ width: 360, height: 528 }),
    RenderScaleSync: class {},
}));

import { Result } from './Result';

function openResult(): void {
    const result = new Result();
    Object.assign(result, {
        scale: { on: vi.fn(), off: vi.fn() },
        events: { once: vi.fn() },
        scene: { start: vi.fn() },
    });
    result.init({ score: 1230, cleared: 3, maxCombo: 2, hits: 4, keystrokes: 5 });
    result.create();
}

describe('Result COPY LOG button', () => {
    beforeEach(() => {
        state.buttons.length = 0;
        state.copyText.mockReset();
        vi.stubGlobal('window', {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('shows COPY LOG only when the trace is on', () => {
        state.trace = { enabled: false, toJson: () => '', entries: [] };
        openResult();
        expect(state.buttons.map((b) => b.label)).toEqual(['RETRY', 'TITLE']);

        state.buttons.length = 0;
        state.trace = { enabled: true, toJson: () => '{"entries":[]}', entries: [] };
        openResult();
        expect(state.buttons.map((b) => b.label)).toEqual(['RETRY', 'COPY LOG', 'TITLE']);
    });

    it('copies the trace JSON when COPY LOG is pressed', () => {
        const json = '{"entries":[{"t":0,"kind":"keydown","key":"a","code":"KeyA","isComposing":false}]}';
        state.trace = { enabled: true, toJson: () => json, entries: [] };
        openResult();

        const copyLog = state.buttons.find((b) => b.label === 'COPY LOG');
        expect(copyLog).toBeDefined();
        copyLog!.onPress();

        expect(state.copyText).toHaveBeenCalledTimes(1);
        expect(state.copyText).toHaveBeenCalledWith(json);
    });
});
