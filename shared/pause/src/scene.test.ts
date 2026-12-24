import { describe, expect, it, vi } from 'vitest';
import { PauseState } from './pause';
import { bindPauseTriggers, createPauseOverlay, type PauseOverlayOptions } from './scene';

type Fn = () => void;

class Emitter {
    private readonly listeners = new Map<string, Set<Fn>>();

    on(event: string, fn: Fn): void {
        const set = this.listeners.get(event) ?? new Set<Fn>();
        this.listeners.set(event, set.add(fn));
    }

    once(event: string, fn: Fn): void {
        const wrapper = () => {
            this.off(event, wrapper);
            fn();
        };
        this.on(event, wrapper);
    }

    off(event: string, fn: Fn): void {
        this.listeners.get(event)?.delete(fn);
    }

    emit(event: string): void {
        for (const fn of [...(this.listeners.get(event) ?? [])]) fn();
    }

    count(event: string): number {
        return this.listeners.get(event)?.size ?? 0;
    }
}

const fakeScene = () => ({ events: new Emitter(), game: { events: new Emitter() } });

const paused = (pause: PauseState): boolean => {
    pause.frame(16);
    return pause.isPaused;
};

describe('bindPauseTriggers', () => {
    it.each(['hidden', 'blur'])('pauses from the next frame when the game emits %s', (event) => {
        const scene = fakeScene();
        const pause = new PauseState();
        bindPauseTriggers(scene, pause);
        scene.game.events.emit(event);
        expect(paused(pause)).toBe(true);
    });

    it('removes its listeners when the scene shuts down', () => {
        const scene = fakeScene();
        const pause = new PauseState();
        bindPauseTriggers(scene, pause);
        scene.events.emit('shutdown');
        scene.game.events.emit('hidden');
        scene.game.events.emit('blur');
        expect(paused(pause)).toBe(false);
        expect(scene.game.events.count('hidden') + scene.game.events.count('blur')).toBe(0);
    });

    it('does not stack listeners when a scene is run again', () => {
        const scene = fakeScene();
        bindPauseTriggers(scene, new PauseState());
        scene.events.emit('shutdown');
        bindPauseTriggers(scene, new PauseState());
        expect(scene.game.events.count('blur')).toBe(1);
    });
});

describe('createPauseOverlay', () => {
    const chain = () => {
        const object = { setOrigin: vi.fn(), setScrollFactor: vi.fn(), setDepth: vi.fn(), setVisible: vi.fn() };
        for (const fn of Object.values(object)) fn.mockReturnValue(object);
        return object;
    };
    const options: PauseOverlayOptions = {
        width: 360,
        height: 640,
        dimAlpha: 0.6,
        depth: 7,
        title: { x: 180, y: 300, text: 'PAUSED', style: { fontSize: '40px' } },
        hint: { x: 180, y: 340, text: 'tap', style: { fontSize: '18px' } },
    };

    it('builds a hidden, screen-fixed layer: a black veil over the whole size, then the two centred texts', () => {
        const veil = chain();
        const texts = [chain(), chain()];
        const layer = chain();
        const add = {
            rectangle: vi.fn().mockReturnValue(veil),
            text: vi.fn().mockReturnValueOnce(texts[0]).mockReturnValueOnce(texts[1]),
            container: vi.fn().mockReturnValue(layer),
        };

        const result = createPauseOverlay({ add } as never, options);

        expect(result).toBe(layer);
        expect(add.rectangle).toHaveBeenCalledWith(180, 320, 360, 640, 0x000000, 0.6);
        expect(add.text).toHaveBeenNthCalledWith(1, 180, 300, 'PAUSED', { fontSize: '40px' });
        expect(add.text).toHaveBeenNthCalledWith(2, 180, 340, 'tap', { fontSize: '18px' });
        for (const text of texts) expect(text.setOrigin).toHaveBeenCalledWith(0.5);
        expect(add.container).toHaveBeenCalledWith(0, 0, [veil, ...texts]);
        expect(layer.setScrollFactor).toHaveBeenCalledWith(0);
        expect(layer.setDepth).toHaveBeenCalledWith(7);
        expect(layer.setVisible).toHaveBeenCalledWith(false);
    });
});
