import { describe, expect, it } from 'vitest';
import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import {
    computeTitleLayout, titleControlsFor, TITLE_BOMB, TITLE_BOMB_LABEL_Y, TITLE_BOMB_MARK_RADIUS,
    TITLE_HINT_FONT_PX, TITLE_HINT_Y, TITLE_ICON_BOUNDS, TITLE_KEY_GAP, TITLE_KEY_SIZE, TITLE_KEYCAPS,
    TITLE_MINE_FONT_PX, TITLE_MINE_LABELS, TITLE_MINE_MARK_RADIUS, TITLE_MINE_MARKS, TITLE_MINE_Y,
    TITLE_NAME_FONT_PX, TITLE_NAME_Y, TITLE_PANEL_ALPHA, TITLE_PANEL_BOUNDS, TITLE_PANEL_PADDING,
    TITLE_PANEL_RADIUS, TITLE_SPACE_KEY, TITLE_START_FONT_PX, TITLE_START_H, TITLE_START_PULSE_PERIOD_SEC,
    TITLE_START_PULSE_SCALE, TITLE_START_W, TITLE_START_Y, TITLE_STICK, TITLE_VEIL_ALPHA
} from './titleLayout';
import { rotatePromptScale } from './screen';

describe('Title layout constants', () => {
    it('places the logical elements at the specified positions', () => {
        expect(TITLE_NAME_Y).toBe(150);
        expect(TITLE_NAME_FONT_PX).toBe(64);
        expect(TITLE_START_Y).toBe(432);
        expect([TITLE_START_W, TITLE_START_H]).toEqual([240, 72]);
        expect(TITLE_START_FONT_PX).toBe(34);
        expect(TITLE_HINT_Y).toBe(570);
        expect(TITLE_HINT_FONT_PX).toBe(16);
        expect(TITLE_VEIL_ALPHA).toBe(0.45);
    });

    it('derives the W/A/S/D keycaps with W above S', () => {
        const byLabel = Object.fromEntries(TITLE_KEYCAPS.map((k) => [k.label, k]));
        expect(byLabel.W.x).toBeCloseTo(byLabel.S.x, 9);
        expect(byLabel.W.y + TITLE_KEY_SIZE + TITLE_KEY_GAP).toBeCloseTo(byLabel.S.y, 9);
        expect(byLabel.A.x).toBeLessThan(byLabel.S.x);
        expect(byLabel.D.x).toBeGreaterThan(byLabel.S.x);
    });

    it('derives the icon group bounds from the same geometry as the drawing', () => {
        expect(TITLE_ICON_BOUNDS.keyboard).toEqual({ left: 37, top: 544, right: 203, bottom: 596 });
        expect(TITLE_ICON_BOUNDS.touch).toEqual({ left: 296, top: 546, right: 404, bottom: 594 });
        expect(TITLE_SPACE_KEY.x).toBe(165);
        expect(TITLE_SPACE_KEY.y).toBe(570);
        expect(TITLE_STICK.x).toBe(320);
        expect(TITLE_BOMB.x).toBe(380);
        expect(TITLE_STICK.radius).toBe(24);
        expect(TITLE_BOMB.radius).toBe(24);
    });

    it('keeps all Title elements inside 480 x 720 without overlaps or the top-left link area', () => {
        const nameTop = TITLE_NAME_Y - TITLE_NAME_FONT_PX / 2;
        const startTop = TITLE_START_Y - TITLE_START_H / 2;
        const startBottom = TITLE_START_Y + TITLE_START_H / 2;
        expect(nameTop).toBe(118);
        expect(startTop).toBe(396);
        expect(startBottom).toBe(468);
        expect(startTop).toBeGreaterThan(nameTop + TITLE_NAME_FONT_PX);
        expect(TITLE_ICON_BOUNDS.keyboard.top).toBeGreaterThan(startBottom);
        expect(TITLE_ICON_BOUNDS.keyboard.right).toBeLessThan(TITLE_ICON_BOUNDS.touch.left);
        expect(TITLE_ICON_BOUNDS.keyboard.bottom).toBeLessThan(GAME_HEIGHT);
        expect(TITLE_ICON_BOUNDS.touch.bottom).toBeLessThan(GAME_HEIGHT);
        // The link's 100 x 44 CSS px area, even at scale 0.7, stays above the name.
        const linkLogicalHeight = 44 / 0.7;
        expect(nameTop).toBeGreaterThan(linkLogicalHeight);
    });

    it('draws the MINE labels and mine pictograms inside the panels without overlaps', () => {
        expect(TITLE_MINE_Y).toBe(616);
        expect(TITLE_MINE_FONT_PX).toBe(16);
        expect(TITLE_MINE_MARKS.keyboard).toEqual({ x: 135, y: 570, radius: 4 });
        expect(TITLE_MINE_MARKS.touch).toEqual({ x: 380, y: 561, radius: 3 });
        expect(TITLE_MINE_MARK_RADIUS).toBe(4);
        expect(TITLE_BOMB_MARK_RADIUS).toBe(3);
        expect(TITLE_MINE_LABELS).toEqual({ keyboard: { x: 165, y: 616 }, touch: { x: 380, y: 616 } });
        expect(TITLE_BOMB_LABEL_Y).toBe(577);
        expect(TITLE_PANEL_ALPHA).toBe(0.65);
        expect(TITLE_PANEL_RADIUS).toBe(10);
        expect(TITLE_PANEL_BOUNDS.keyboard).toEqual({ left: 29, top: 536, right: 211, bottom: 632 });
        expect(TITLE_PANEL_BOUNDS.touch).toEqual({ left: 288, top: 538, right: 412, bottom: 632 });
        expect(TITLE_PANEL_BOUNDS.keyboard.right).toBeLessThan(TITLE_PANEL_BOUNDS.touch.left);
        expect(TITLE_PANEL_BOUNDS.keyboard.top).toBeGreaterThan(TITLE_START_Y + TITLE_START_H / 2);
        expect(TITLE_PANEL_BOUNDS.keyboard.bottom).toBeLessThan(GAME_HEIGHT);
        // The MINE text box (4 monospace chars at 16 px, ~9.6 px each) sits inside each panel
        // and below the keycaps / BOMB circle.
        const halfW = (4 * TITLE_MINE_FONT_PX * 0.6) / 2;
        const labelTop = TITLE_MINE_Y - TITLE_MINE_FONT_PX / 2;
        const labelBottom = TITLE_MINE_Y + TITLE_MINE_FONT_PX / 2;
        for (const [label, panel, iconBottom] of [
            [TITLE_MINE_LABELS.keyboard, TITLE_PANEL_BOUNDS.keyboard, TITLE_ICON_BOUNDS.keyboard.bottom],
            [TITLE_MINE_LABELS.touch, TITLE_PANEL_BOUNDS.touch, TITLE_ICON_BOUNDS.touch.bottom]
        ] as const) {
            expect(label.x - halfW).toBeGreaterThanOrEqual(panel.left);
            expect(label.x + halfW).toBeLessThanOrEqual(panel.right);
            expect(labelTop).toBeGreaterThanOrEqual(panel.top);
            expect(labelBottom).toBeLessThanOrEqual(panel.bottom);
            expect(labelTop).toBeGreaterThan(iconBottom);
            expect(panel.bottom - (labelBottom + TITLE_PANEL_PADDING)).toBeCloseTo(0, 9);
        }
    });

    it('picks the matching control group for the device and pulses START continuously', () => {
        expect(titleControlsFor(false)).toBe('keyboard');
        expect(titleControlsFor(true)).toBe('touch');
        expect(TITLE_START_PULSE_SCALE).toBe(1.04);
        expect(TITLE_START_PULSE_PERIOD_SEC).toBe(1.2);
    });
});

describe('computeTitleLayout', () => {
    const cases = [
        {
            name: '375 x 550 (iPhone SE Safari portrait)', w: 375, h: 550,
            scale: 550 / 720, displayW: 366.6667, displayH: 550,
            nameY: 114.5833, startY: 330, startW: 183.3333, startH: 55, hintY: 435.4167,
            nameFont: 48.8889, startFont: 25.9722, hintFont: 12.2222, prompt: false
        },
        {
            name: '667 x 310 (landscape)', w: 667, h: 310,
            scale: 310 / 720, displayW: 206.6667, displayH: 310,
            nameY: 64.5833, startY: 186, startW: 103.3333, startH: 31, hintY: 245.4167,
            nameFont: 27.5556, startFont: 14.6389, hintFont: 6.8889, prompt: true
        },
        {
            name: '390 x 844', w: 390, h: 844,
            scale: 390 / 480, displayW: 390, displayH: 585,
            nameY: 121.875, startY: 351, startW: 195, startH: 58.5, hintY: 463.125,
            nameFont: 52, startFont: 27.625, hintFont: 13, prompt: false
        },
        {
            name: '1280 x 720 (PC)', w: 1280, h: 720,
            scale: 1, displayW: 480, displayH: 720,
            nameY: 150, startY: 432, startW: 240, startH: 72, hintY: 570,
            nameFont: 64, startFont: 34, hintFont: 16, prompt: false
        },
        {
            name: '700 x 504 (boundary, prompt off)', w: 700, h: 504,
            scale: 0.7, displayW: 336, displayH: 504,
            nameY: 105, startY: 302.4, startW: 168, startH: 50.4, hintY: 399,
            nameFont: 44.8, startFont: 23.8, hintFont: 11.2, prompt: false
        },
        {
            name: '700 x 503 (boundary, prompt on)', w: 700, h: 503,
            scale: 503 / 720, displayW: 335.3333, displayH: 503,
            nameY: 104.7917, startY: 301.8, startW: 167.6667, startH: 50.3, hintY: 398.2083,
            nameFont: 44.7111, startFont: 23.7528, hintFont: 11.1778, prompt: true
        }
    ];

    for (const c of cases) {
        it(`matches the hand-worked values for ${c.name}`, () => {
            const layout = computeTitleLayout(c.w, c.h);
            expect(layout.scale).toBeCloseTo(c.scale, 6);
            expect(layout.displayWidth).toBeCloseTo(c.displayW, 3);
            expect(layout.displayHeight).toBeCloseTo(c.displayH, 3);
            expect(layout.nameY).toBeCloseTo(c.nameY, 3);
            expect(layout.startY).toBeCloseTo(c.startY, 3);
            expect(layout.startWidth).toBeCloseTo(c.startW, 3);
            expect(layout.startHeight).toBeCloseTo(c.startH, 3);
            expect(layout.hintY).toBeCloseTo(c.hintY, 3);
            expect(layout.nameFont).toBeCloseTo(c.nameFont, 3);
            expect(layout.startFont).toBeCloseTo(c.startFont, 3);
            expect(layout.hintFont).toBeCloseTo(c.hintFont, 3);
            expect(rotatePromptScale(c.w, c.h, { width: GAME_WIDTH, height: GAME_HEIGHT }) !== null)
                .toBe(c.prompt);
            expect(layout.keyboard.right).toBeCloseTo(TITLE_ICON_BOUNDS.keyboard.right * c.scale, 6);
            expect(layout.touch.left).toBeCloseTo(TITLE_ICON_BOUNDS.touch.left * c.scale, 6);
            expect(layout.keyboard.right).toBeLessThan(layout.touch.left);
            expect(layout.mineKeyboard.x).toBeCloseTo(165 * c.scale, 6);
            expect(layout.mineKeyboard.y).toBeCloseTo(616 * c.scale, 6);
            expect(layout.mineTouch.x).toBeCloseTo(380 * c.scale, 6);
            expect(layout.mineTouch.y).toBeCloseTo(616 * c.scale, 6);
            expect(layout.keyboardPanel.right).toBeCloseTo(211 * c.scale, 6);
            expect(layout.keyboardPanel.bottom).toBeCloseTo(632 * c.scale, 6);
            expect(layout.touchPanel.left).toBeCloseTo(288 * c.scale, 6);
            expect(layout.touchPanel.bottom).toBeCloseTo(632 * c.scale, 6);
            expect(layout.keyboardPanel.right).toBeLessThan(layout.touchPanel.left);
            expect(layout.keyboardPanel.bottom - layout.keyboardPanel.top).toBeCloseTo(96 * c.scale, 6);
            expect(layout.touchPanel.bottom - layout.touchPanel.top).toBeCloseTo(94 * c.scale, 6);
            expect(layout.keyboardPanel.right - layout.keyboardPanel.left).toBeCloseTo(182 * c.scale, 6);
            expect(layout.touchPanel.right - layout.touchPanel.left).toBeCloseTo(124 * c.scale, 6);
        });
    }
});
