// The Title Scene's demo follows the selected mode (docs/spec/title-demo.md "モードとデモのルール"): the mode
// buttons switch through setMode -> buildDemo -> demoPartners, and the old demo view is destroyed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diagonalPartners, knightPartners, swapPartners } from '../logic/board';
import type { Mode } from '../logic/daily';
import type { Round } from '../logic/round';

interface DemoViewStub {
    destroyed: boolean;
    busy: boolean;
    redraw(): void;
    destroy(): void;
    play(): void;
    cancel(): void;
    setOpacity(): void;
}

interface ButtonStub {
    refresh: ReturnType<typeof vi.fn>;
    reset: ReturnType<typeof vi.fn>;
}

const calls = vi.hoisted(() => {
    (globalThis as { window?: unknown }).window = { location: { search: '' } };
    return {
        views: [] as DemoViewStub[],
        buttons: [] as ButtonStub[],
    };
});

vi.mock('phaser', () => ({
    Scene: class {},
    Scale: { Events: { RESIZE: 'resize' } },
}));
vi.mock('./demoView', () => ({
    TITLE_TEXT_DEPTH: 4,
    DemoView: class {
        destroyed = false;
        busy = false;
        constructor() {
            calls.views.push(this);
        }
        redraw() {}
        destroy() {
            this.destroyed = true;
        }
        play() {}
        cancel() {}
        setOpacity() {}
    },
}));
vi.mock('./ui', () => {
    const label = () => {
        const text = {
            setText: () => text,
            setDepth: () => text,
        };
        return text;
    };
    const button = () => {
        const b = { refresh: vi.fn(), reset: vi.fn() };
        calls.buttons.push(b);
        return b;
    };
    return {
        COLOR: { sub: '', accent: '' },
        bestStore: { load: () => 0 },
        addLabel: label,
        addButton: button,
        addModeButton: button,
        applyScreenSize: () => ({ width: 390, height: 844 }),
        RotateGuard: class {
            active = false;
        },
        screenSizeChanged: () => false,
        setClockPaused: () => {},
    };
});
vi.mock('./gemTextures', () => ({ makeGemTextures: () => {} }));
vi.mock('scene', () => ({ SceneExit: class {} }));
vi.mock('input', () => ({ onKeyDown: () => {} }));
vi.mock('dev-stage', () => ({ stageFromQuery: () => null }));
vi.mock('game-list-link', () => ({ showGameListLink: () => {} }));

import { Title } from './Title';

interface TitleInternals {
    mode: Mode;
    modeButtons: ButtonStub[];
    runner: { state: { round: Round } } | null;
    view: DemoViewStub | null;
    create(data?: { mode?: unknown }): void;
    setMode(mode: Mode): void;
}

/** A Title Scene on a 390 x 844 screen, with the drawing replaced by stubs (only the demo wiring is real). */
function makeTitle(data: { mode?: unknown } = {}): TitleInternals {
    const scene = Object.assign(new Title(), {
        scale: {
            gameSize: { width: 390, height: 844 },
            on: vi.fn(),
            off: vi.fn(),
        },
        events: { once: vi.fn() },
    });
    const title = scene as unknown as TitleInternals;
    title.create(data);
    return title;
}

beforeEach(() => {
    calls.views.length = 0;
    calls.buttons.length = 0;
});

afterEach(() => {
    vi.useRealTimers();
});

describe('the Title demo follows the selected mode (docs/spec/title-demo.md "モードとデモのルール")', () => {
    it('switches to the day rule on DAILY and back to the basic demo on STAGE, destroying the old view', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2027, 1, 2, 12, 0, 0)); // a diagonal day
        const title = makeTitle();
        expect(title.mode).toBe('stage');
        expect(calls.views).toHaveLength(1);
        expect(title.runner?.state.round.partners).toBe(swapPartners);

        title.setMode('daily');
        expect(title.mode).toBe('daily');
        expect(calls.views).toHaveLength(2);
        expect(calls.views[0].destroyed).toBe(true);
        expect(calls.views[1].destroyed).toBe(false);
        expect(title.view).toBe(calls.views[1]);
        expect(title.runner?.state.round.partners).toBe(diagonalPartners);
        expect(title.modeButtons.every((b) => b.refresh.mock.calls.length === 1)).toBe(true);

        title.setMode('stage');
        expect(calls.views).toHaveLength(3);
        expect(calls.views[1].destroyed).toBe(true);
        expect(calls.views[2].destroyed).toBe(false);
        expect(title.runner?.state.round.partners).toBe(swapPartners);
        expect(title.modeButtons.every((b) => b.refresh.mock.calls.length === 2)).toBe(true);

        // Choosing the mode that is already selected does not rebuild the demo.
        title.setMode('stage');
        expect(calls.views).toHaveLength(3);
        expect(calls.views[2].destroyed).toBe(false);
    });

    it.each([
        { when: 'before the start date', now: new Date(2027, 0, 20, 12, 0, 0), partners: swapPartners },
        { when: 'on the start date', now: new Date(2027, 1, 1, 12, 0, 0), partners: swapPartners },
        { when: 'the day after the start date', now: new Date(2027, 1, 2, 12, 0, 0), partners: diagonalPartners },
        { when: 'two days after the start date', now: new Date(2027, 1, 3, 12, 0, 0), partners: knightPartners },
    ])('starts the demo with the day rule when Title opens in DAILY $when', ({ now, partners }) => {
        vi.useFakeTimers();
        vi.setSystemTime(now);
        const title = makeTitle({ mode: 'daily' });
        expect(title.mode).toBe('daily');
        expect(calls.views).toHaveLength(1);
        expect(title.runner?.state.round.partners).toBe(partners);
    });
});
