import { RESULT_INPUT_MS } from 'input';
// The clear celebration as the Result scene drives it. Phaser is replaced by recording stubs.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RawInput } from '../logic/input';
import { P } from '../params';
import { Result, type ResultData } from './Result';

vi.mock('phaser', () => ({ Scene: class {} }));
// The Scene writes its QA global in dev builds, and tests run as one.
vi.stubGlobal('window', {});

const input = vi.hoisted(() => ({ keys: new Set<string>() }));

vi.mock('./SceneInput', () => ({
    SceneInput: class {
        read(): RawInput {
            const pressedKeys = new Set(input.keys);
            input.keys.clear();
            return {
                keys: new Set(), pointers: [], pressedKeys, pointerPressed: false, pressPoints: [],
                quickTaps: [], cancelled: new Set(),
            };
        }
    },
}));

/** A display object that accepts every call and remembers the latest scale. */
const stub = () => {
    const object = {
        width: 100,
        scale: 1,
        fills: 0,
        destroyed: false,
        setOrigin: () => object,
        setVisible: () => object,
        setFontSize: () => object,
        setScale: (scale: number) => { object.scale = scale; return object; },
        fillStyle: () => object,
        lineStyle: () => object,
        fillRect: () => { object.fills++; return object; },
        strokeRect: () => object,
        fillCircle: () => object,
        strokeCircle: () => object,
        fillTriangle: () => object,
        lineBetween: () => object,
        fillRoundedRect: () => object,
        strokeRoundedRect: () => object,
        clear: () => { object.fills = 0; return object; },
        destroy: () => { object.destroyed = true; },
    };
    return object;
};

const setup = () => {
    const result = new Result();
    let graphics: ReturnType<typeof stub>[] = [];
    let texts: ReturnType<typeof stub>[] = [];
    let order: string[] = [];
    const record = <T>(kind: string, list: T[], item: T): T => {
        order.push(kind);
        list.push(item);
        return item;
    };
    const start = vi.fn();
    let cleared = false;
    Object.assign(result, {
        add: {
            rectangle: () => record('rectangle', [], stub()),
            graphics: () => record('graphics', graphics, stub()),
            text: () => record('text', texts, stub()),
            container: () => stub(),
        },
        scene: { start, stop: vi.fn() },
    });
    /** Opens the Result like Phaser does on every launch: the scene instance is reused. */
    const open = (status: ResultData['status']): void => {
        graphics = [];
        texts = [];
        order = [];
        cleared = status === 'cleared';
        result.init({ status, reason: status === 'lost' ? 'crushed' : null, maxHeight: 3, stage: 1 });
        result.create();
    };
    const run = (seconds: number): void => result.update(0, seconds * 1000);
    return {
        open,
        run,
        start,
        /** The confetti layer: made first on a clear, right after the dimmer. */
        confetti: () => (cleared ? graphics[0] : null),
        heading: () => texts[0],
        order: () => order,
    };
};

describe('Result: clear celebration', () => {
    beforeEach(() => input.keys.clear());

    it('starts on a clear: confetti between the dimmer and the texts, and a small heading', () => {
        const t = setup();
        t.open('cleared');

        expect(t.order().slice(0, 3)).toEqual(['rectangle', 'graphics', 'text']);
        expect(t.confetti()!.fills).toBe(P.CLEAR_CONFETTI_COUNT);
        expect(t.heading().scale).toBe(P.CLEAR_POP_FROM);
    });

    it('moves on during the retry lockout', () => {
        const t = setup();
        t.open('cleared');
        t.run(RESULT_INPUT_MS / 1000 / 2);

        expect(t.heading().scale).toBeGreaterThan(P.CLEAR_POP_FROM);
    });

    it('does not start on a game over', () => {
        const t = setup();
        t.open('lost');
        t.run(0.1);

        expect(t.confetti()).toBeNull();
        expect(t.heading().scale).toBe(1);
    });

    it('ends at CLEAR_CONFETTI_TIME, leaving nothing on screen', () => {
        const t = setup();
        t.open('cleared');
        const confetti = t.confetti()!;
        t.run(P.CLEAR_CONFETTI_TIME - 0.01);
        expect(confetti.destroyed).toBe(false);
        t.run(0.02);

        expect(confetti.destroyed).toBe(true);
        expect(t.heading().scale).toBe(1);
    });

    it.each([['Space', 'Game'], ['KeyR', 'Game'], ['KeyT', 'Title']])(
        'leaves nothing for a later result after %s (to %s)',
        (key, target) => {
            const t = setup();
            t.open('cleared');
            t.run(RESULT_INPUT_MS / 1000);
            input.keys.add(key);
            t.run(0.01);
            // Starting a scene from the Result shuts the Result down, and its display list with it.
            expect(t.start.mock.calls[0][0]).toBe(target);

            t.open('lost');
            t.run(0.01);
            expect(t.confetti()).toBeNull();
            expect(t.heading().scale).toBe(1);
        },
    );

    it('starts over from the beginning on the next clear', () => {
        const t = setup();
        t.open('cleared');
        t.run(1);
        t.open('cleared');

        expect(t.heading().scale).toBe(P.CLEAR_POP_FROM);
        expect(t.confetti()!.destroyed).toBe(false);
    });
});
