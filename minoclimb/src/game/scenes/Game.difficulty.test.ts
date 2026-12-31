// Game difficulty wiring (docs/spec.md "難易度"): Game builds its Round with the saved difficulty's values;
// Demo always plays normal. Phaser, the view and the Round are replaced by recording stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const created = vi.hoisted(() => ({ options: [] as unknown[] }));

vi.mock('phaser', () => ({
    Scene: class {
        constructor(_key?: string) {}
    },
    GameObjects: {},
    Core: { Events: { BLUR: 'blur', HIDDEN: 'hidden' } },
}));
vi.mock('pause', () => ({
    PauseState: class {
        isPaused = false;
        pausedThisFrame = false;
    },
    bindPauseTriggers: () => undefined,
    createPauseOverlay: () => ({ setVisible: () => undefined }),
}));
vi.mock('./BoardView', () => ({
    BoardView: class {
        draw(): void {}
        clearEffects(): void {}
    },
}));
vi.mock('./SceneInput', () => ({
    SceneInput: class {
        read() {
            return {
                keys: new Set(), pointers: [], pressedKeys: new Set(), pointerPressed: false,
                pressPoints: [], quickTaps: [], cancelled: new Set(),
            };
        }
    },
}));
vi.mock('../logic/round', () => ({
    Round: class {
        status = 'playing';
        flow = { kind: 'wait', timer: 0 };
        constructor(_rng: unknown, options: unknown) {
            created.options.push(options);
        }
    },
}));

import { Demo } from './Demo';
import { Game } from './Game';

const data = new Map<string, string>();

beforeEach(() => {
    created.options.length = 0;
    data.clear();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

const lastOptions = (): unknown => created.options[created.options.length - 1];

/** Runs the Scene's create with only what it touches stubbed (the Demo's camera is the one extra). */
function createScene<T extends Game>(scene: T): T {
    const cameras = { main: { setViewport: vi.fn(), setZoom: vi.fn(), centerOn: vi.fn() } };
    Object.assign(scene, { cameras });
    (scene as unknown as { create(): void }).create();
    return scene;
}

describe('Game: the round uses the saved difficulty', () => {
    it('starts with the normal values when nothing is saved', () => {
        const game = createScene(new Game());
        expect(lastOptions()).toMatchObject({ telegraphTime: 0.9, aiMistakeRate: 0.2 });
        expect((game as unknown as { difficulty: string }).difficulty).toBe('normal');
    });

    it('starts with the slow values when slow was saved', () => {
        data.set('minoclimb.difficulty', JSON.stringify({ level: 'slow' }));
        const game = createScene(new Game());
        expect(lastOptions()).toMatchObject({ telegraphTime: 1.3, aiMistakeRate: 0.35 });
        expect((game as unknown as { difficulty: string }).difficulty).toBe('slow');
    });

    it('falls back to normal for a broken saved value', () => {
        data.set('minoclimb.difficulty', 'not json');
        createScene(new Game());
        expect(lastOptions()).toMatchObject({ telegraphTime: 0.9, aiMistakeRate: 0.2 });
    });

    it('plays the demo behind the Title with the normal values even when slow is saved', () => {
        data.set('minoclimb.difficulty', JSON.stringify({ level: 'slow' }));
        const demo = createScene(new Demo());
        expect(lastOptions()).toMatchObject({ telegraphTime: 0.9, aiMistakeRate: 0.2 });
        expect((demo as unknown as { difficulty: string }).difficulty).toBe('normal');
    });
});
