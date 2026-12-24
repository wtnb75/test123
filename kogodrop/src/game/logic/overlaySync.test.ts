import { describe, expect, it } from 'vitest';
import { followCanvas } from './overlaySync';

const createResizeSource = () => {
    const listeners: Array<() => void> = [];
    return {
        listeners,
        on: (_event: string, fn: () => void) => {
            listeners.push(fn);
        },
        off: (_event: string, fn: () => void) => {
            const idx = listeners.indexOf(fn);
            if (idx >= 0) listeners.splice(idx, 1);
        },
        emit: () => [...listeners].forEach((fn) => fn()),
    };
};

const setup = () => {
    let rect = { left: 10, top: 20, width: 300, height: 500 };
    const canvas = { getBoundingClientRect: () => rect };
    const style = { left: '', top: '', width: '', height: '' };
    const resize = createResizeSource();
    const stop = followCanvas(style, canvas, resize, 'resize');
    const moveCanvas = (next: typeof rect) => {
        rect = next;
    };
    return { style, resize, stop, moveCanvas };
};

describe('followCanvas', () => {
    it('places the overlay on the canvas right away', () => {
        const { style } = setup();
        expect(style).toEqual({ left: '10px', top: '20px', width: '300px', height: '500px' });
    });

    it('moves and resizes the overlay with the canvas on a resize notice', () => {
        const { style, resize, moveCanvas } = setup();
        moveCanvas({ left: 120.5, top: 0, width: 174.375, height: 310 });
        resize.emit();
        expect(style).toEqual({ left: '120.5px', top: '0px', width: '174.375px', height: '310px' });
    });

    it('removes its listener when stopped, and stopping twice is harmless', () => {
        const { style, resize, stop, moveCanvas } = setup();
        stop();
        stop();
        expect(resize.listeners).toHaveLength(0);
        moveCanvas({ left: 0, top: 0, width: 1, height: 1 });
        resize.emit();
        expect(style.width).toBe('300px');
    });
});
