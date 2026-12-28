import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kogoList } from '../data/kogoList';
import { Review } from './Review';

// Vitest runs without a DOM and Phaser cannot load there: both are replaced by the little the Scene uses.
vi.mock('phaser', () => ({
    Scene: class {},
    Scale: { Events: { RESIZE: 'resize' } },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
}));

class FakeElement {
    id = '';
    textContent = '';
    style: Record<string, string> = {};
    inert = false;
    blurred = false;
    children: FakeElement[] = [];
    parent: FakeElement | null = null;
    private handlers: Array<() => void> = [];

    get firstChild() {
        return this.children[0] ?? null;
    }

    appendChild(child: FakeElement) {
        child.parent = this;
        this.children.push(child);
        return child;
    }

    removeChild(child: FakeElement) {
        this.children = this.children.filter((c) => c !== child);
        child.parent = null;
    }

    remove() {
        this.parent?.removeChild(this);
    }

    addEventListener(_type: string, handler: () => void) {
        this.handlers.push(handler);
    }

    click() {
        this.handlers.forEach((handler) => handler());
    }

    blur() {
        this.blurred = true;
    }

    contains(node: FakeElement | null): boolean {
        if (!node) return false;
        if (node === this) return true;
        return this.children.some((child) => child.contains(node));
    }

    find(text: string): FakeElement | undefined {
        if (this.textContent.startsWith(text)) return this;
        for (const child of this.children) {
            const found = child.find(text);
            if (found) return found;
        }
        return undefined;
    }
}

const createEmitter = () => {
    const listeners = new Map<string, Array<{ fn: () => void; context: unknown; once: boolean }>>();
    const list = (event: string) => listeners.get(event) ?? [];
    const add = (event: string, fn: () => void, context: unknown, once: boolean) => {
        listeners.set(event, [...list(event), { fn, context, once }]);
    };
    const off = (event: string, fn: () => void) => {
        listeners.set(event, list(event).filter((l) => l.fn !== fn));
    };
    return {
        on: (event: string, fn: () => void, context?: unknown) => add(event, fn, context, false),
        once: (event: string, fn: () => void, context?: unknown) => add(event, fn, context, true),
        off,
        emit: (event: string) => {
            list(event).forEach((l) => {
                if (l.once) off(event, l.fn);
                l.fn.call(l.context);
            });
        },
        count: (event: string) => list(event).length,
    };
};

// A real entry, so that the list is built from data shaped like the game's.
const entry = kogoList[0];

let body: FakeElement;
let rect: { left: number; top: number; width: number; height: number };
let activeElement: FakeElement | null;

const openReview = () => {
    const scale = {
        ...createEmitter(),
        parentSize: { width: 390, height: 844 },
        gameSize: { width: 540, height: 1169 },
    };
    const events = createEmitter();
    const start = vi.fn();
    const scene = new Review();
    Object.assign(scene, {
        game: { canvas: { getBoundingClientRect: () => rect } },
        cameras: { main: { setBackgroundColor: vi.fn() } },
        scale,
        events,
        scene: { start },
    });
    const open = () => {
        scene.init({ wrongEntries: [entry] });
        scene.create();
    };
    open();
    return { scale, events, start, open };
};

const overlays = () => body.children.filter((el) => el.id === 'review-overlay');
const rotateNotices = () => body.children.filter((el) => el.id === 'review-rotate-notice');

beforeEach(() => {
    body = new FakeElement();
    rect = { left: 0, top: 37, width: 390, height: 770 };
    activeElement = null;
    vi.stubGlobal('document', {
        body,
        get activeElement() {
            return activeElement;
        },
        createElement: () => new FakeElement(),
        createTextNode: (text: string) => Object.assign(new FakeElement(), { textContent: text }),
        createDocumentFragment: () => new FakeElement(),
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Review overlay', () => {
    it('matches the canvas position and size after a resize notice', () => {
        const { scale } = openReview();
        rect = { left: 250, top: 0, width: 174, height: 310 };
        scale.emit('resize');
        expect(overlays()[0].style).toMatchObject({ left: '250px', top: '0px', width: '174px', height: '310px' });
    });

    it('shows the rotate notice only on a small landscape screen', () => {
        const { scale } = openReview();
        const notice = rotateNotices()[0];
        const overlay = overlays()[0];
        expect(notice.style.display).toBe('none');
        expect(overlay.inert).toBe(false);
        scale.parentSize = { width: 667, height: 310 };
        scale.gameSize = { width: 540, height: 960 };
        scale.emit('resize');
        expect(notice.style.display).toBe('flex');
        expect(overlay.inert).toBe(true);
        scale.parentSize = { width: 1280, height: 720 };
        scale.emit('resize');
        expect(notice.style.display).toBe('none');
        expect(overlay.inert).toBe(false);
    });

    it('makes the overlay inert and drops focus inside it while the rotate notice is shown', () => {
        const { scale } = openReview();
        const overlay = overlays()[0];
        const button = overlay.find('もう一度')!;
        activeElement = button;
        scale.parentSize = { width: 667, height: 310 };
        scale.gameSize = { width: 540, height: 960 };
        scale.emit('resize');
        expect(overlay.inert).toBe(true);
        expect(button.blurred).toBe(true);
        scale.parentSize = { width: 1280, height: 720 };
        scale.emit('resize');
        expect(overlay.inert).toBe(false);
    });

    it('leaves no element and no resize listener after the Scene shuts down', () => {
        const { scale, events } = openReview();
        expect(scale.count('resize')).toBe(2);
        events.emit('shutdown');
        expect(overlays()).toHaveLength(0);
        expect(rotateNotices()).toHaveLength(0);
        expect(scale.count('resize')).toBe(0);
    });

    it.each(['間違えた語を再挑戦', 'もう一度', 'タイトルへ'])(
        'closes on "%s" and keeps a single listener when opened again',
        (label) => {
            const { scale, events, start, open } = openReview();
            for (let round = 0; round < 2; round++) {
                overlays()[0].find(label)!.click();
                expect(start).toHaveBeenCalledTimes(round + 1);
                // Scene changes are queued, so nothing may be left even before the shutdown arrives.
                expect(overlays()).toHaveLength(0);
                expect(rotateNotices()).toHaveLength(0);
                expect(scale.count('resize')).toBe(0);
                events.emit('shutdown');
                open();
                expect(overlays()).toHaveLength(1);
                expect(scale.count('resize')).toBe(2);
                expect(events.count('shutdown')).toBe(1);
            }
        },
    );
});
