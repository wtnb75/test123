import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { pickLayout, portraitLayout } from './layout';
import { computeTitleLayout } from './titleLayout';

describe('computeTitleLayout', () => {
    // Hand-worked from docs/spec/title-demo.md and docs/spec/wide.md: landscape/wide 150 / 270 / 620 (marks 44 px),
    // portrait 230 / 390 / 900 (marks 40 px) plus dy = round((viewH - 1024) / 2).
    const cases: { win: [number, number]; view: [number, number]; ys: number[]; size: number; dy: number }[] = [
        { win: [375, 550], view: [768, 1126], ys: [281, 441, 951], size: 40, dy: 51 },
        { win: [667, 310], view: [1664, 768], ys: [150, 270, 620], size: 44, dy: 0 },
        { win: [844, 390], view: [1664, 768], ys: [150, 270, 620], size: 44, dy: 0 },
        { win: [390, 844], view: [768, 1662], ys: [549, 709, 1219], size: 40, dy: 319 },
        { win: [1280, 720], view: [1664, 768], ys: [150, 270, 620], size: 44, dy: 0 },
        { win: [1600, 1000], view: [1664, 768], ys: [150, 270, 620], size: 44, dy: 0 },
        { win: [1599, 1000], view: [1024, 768], ys: [150, 270, 620], size: 44, dy: 0 },
        { win: [1000, 1001], view: [768, 1024], ys: [230, 390, 900], size: 40, dy: 0 },
        { win: [1000, 1000], view: [1024, 768], ys: [150, 270, 620], size: 44, dy: 0 },
    ];

    it.each(cases)('places the Title for a $win window', ({ win, view, ys, size }) => {
        const layout = pickLayout(win[0], win[1]);
        expect([layout.viewW, layout.viewH]).toEqual(view);
        const t = computeTitleLayout(layout);
        expect([t.nameY, t.rulesY, t.buttonY]).toEqual(ys);
        expect(t.ruleSize).toBe(size);
        expect(t.portrait).toBe(view[1] > view[0]);
    });

    it('moves the portrait group down by half of the extra height: 1792 -> 384, 1025 -> 1 (half rounds up)', () => {
        const tall = computeTitleLayout(portraitLayout(1792));
        expect([tall.nameY, tall.rulesY, tall.buttonY]).toEqual([614, 774, 1284]);
        const slightly = computeTitleLayout(portraitLayout(1025));
        expect([slightly.nameY, slightly.buttonY]).toEqual([231, 901]);
    });

    it('keeps the elements on the canvas and apart for every view height', () => {
        const layouts = [pickLayout(1024, 768), pickLayout(844, 390), ...[1024, 1126, 1400, 1662, 1792].map((h) => portraitLayout(h))];
        for (const layout of layouts) {
            const t = computeTitleLayout(layout);
            const nameBottom = t.nameY + 48;
            const rulesTop = t.rulesY - t.ruleSize / 2;
            const rulesBottom = t.rulesY + t.ruleSize / 2;
            const buttonTop = t.buttonY - PARAMS.buttonHeight / 2;
            const buttonBottom = t.buttonY + PARAMS.buttonHeight / 2;
            if (nameBottom >= rulesTop || rulesBottom >= buttonTop || buttonBottom > layout.viewH) {
                expect.fail(`overlap or overflow at ${layout.viewW} x ${layout.viewH}`);
            }
        }
    });
});

describe('tap targets at the four checked window sizes', () => {
    it('makes the button at least 44 CSS px tall everywhere but the shortest landscape phone (keys cover that one)', () => {
        const sizes: [number, number, boolean][] = [
            [375, 550, true],
            [667, 310, false],
            [390, 844, true],
            [1280, 720, true],
        ];
        for (const [w, h, reaches] of sizes) {
            const layout = pickLayout(w, h);
            const scale = Math.min(w / layout.viewW, h / layout.viewH);
            const shownH = PARAMS.buttonHeight * scale;
            const shownW = PARAMS.buttonWidth * scale;
            expect(shownW).toBeGreaterThanOrEqual(44);
            if (reaches) expect(shownH).toBeGreaterThanOrEqual(44);
            else expect(shownH).toBeGreaterThanOrEqual(40);
        }
    });
});
