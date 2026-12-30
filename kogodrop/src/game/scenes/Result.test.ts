import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameConfig } from '../logic/types';

vi.mock('phaser', () => ({
    Scene: class {},
    Scale: { Events: { RESIZE: 'resize' } },
}));

const recordAccuracy = vi.hoisted(() => vi.fn());
vi.mock('../logic/best', () => ({
    bestBoard: { marker: 'board' },
    recordAccuracy,
}));

import { Result } from './Result';

const baseConfig: GameConfig = {
    langMode: { tile: 'kogo', slot: 'jp' },
    difficulty: 'normal',
    questionCount: 20,
};

const createStub = () => {
    const object = {
        setOrigin: () => object,
        setInteractive: () => object,
        on: () => object,
        setDepth: () => object,
        setVisible: () => object,
        setFontSize: () => object,
        setText: () => object,
        setScroll: vi.fn(),
        setBackgroundColor: vi.fn(),
    };
    return object;
};

const openResult = (data: Record<string, unknown> = {}) => {
    const texts: string[] = [];
    const scene = new Result();
    Object.assign(scene, {
        add: {
            text: (_x: number, _y: number, text: string) => {
                texts.push(text);
                return createStub();
            },
            rectangle: () => createStub(),
            container: () => createStub(),
        },
        cameras: { main: { ...createStub(), scrollX: 0, scrollY: 0 } },
        scale: {
            parentSize: { width: 390, height: 844 },
            gameSize: { width: 540, height: 1169 },
            setGameSize: vi.fn(),
            on: vi.fn(),
            off: vi.fn(),
        },
        events: { once: vi.fn() },
        scene: { start: vi.fn() },
    });
    scene.init({
        correctCount: 15,
        totalCount: 20,
        wrongEntries: [],
        correctEntries: [],
        maxStreak: 3,
        config: baseConfig,
        isRetry: false,
        ...data,
    });
    scene.create();
    return { texts, start: (scene as unknown as { scene: { start: ReturnType<typeof vi.fn> } }).scene.start };
};

beforeEach(() => {
    recordAccuracy.mockReset();
    recordAccuracy.mockReturnValue({ text: '新記録！ 自己ベスト 正答率 75.0% (20問)', isNew: true });
    vi.stubGlobal('window', {});
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Result best accuracy row', () => {
    it('records a normal round once and shows the new-record row', () => {
        const { texts } = openResult();
        expect(recordAccuracy).toHaveBeenCalledTimes(1);
        expect(recordAccuracy.mock.calls[0].slice(1)).toEqual(['normal', 15, 20]);
        expect(texts).toContain('新記録！ 自己ベスト 正答率 75.0% (20問)');
    });

    it('shows the saved best row without the new-record mark when not a new record', () => {
        recordAccuracy.mockReturnValue({ text: '自己ベスト 正答率 60.0% (20問)', isNew: false });
        const { texts } = openResult({ correctCount: 12 });
        expect(texts).toContain('自己ベスト 正答率 60.0% (20問)');
        expect(texts.some((t) => t.startsWith('新記録'))).toBe(false);
    });

    it('does not record or show the best row in a retry round', () => {
        const { texts } = openResult({ isRetry: true, correctCount: 2, totalCount: 3 });
        expect(recordAccuracy).not.toHaveBeenCalled();
        expect(texts.some((t) => t.includes('自己ベスト'))).toBe(false);
    });
});
