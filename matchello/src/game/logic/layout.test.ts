import { describe, expect, it } from 'vitest';
import {
    BOARD_PIXELS, cellAt, cellCenter, computeScreenSize, COUNT_BUMP_SCALE, PLAYERS, PULSE_SCALE, TURN_RING, USED_SLASH, FINGER_LIFT, HUD, needsRotate, PASS, playLayout, RESULT, TITLE,
    TITLE_ARROW_RADIUS, titleLayout, titleNeedsRebuild, USED_MARK_INSET,
} from './layout';
import { CELL_SIZE } from '../params';

describe('computeScreenSize', () => {
    it.each([
        [375, 550, 792],
        [390, 844, 1169],
        [1280, 720, 720],
        [320, 900, 1170],
        [0, 0, 720],
    ])('gives a %i x %i viewport the height %i', (width, height, expected) => {
        expect(computeScreenSize(width, height)).toEqual({ width: 540, height: expected });
    });
});

describe('needsRotate', () => {
    it('asks to rotate a small landscape viewport', () => {
        expect(needsRotate(667, 310)).toBe(true);
    });

    it('does not ask in portrait or on a large landscape viewport', () => {
        expect(needsRotate(375, 550)).toBe(false);
        expect(needsRotate(1280, 720)).toBe(false);
    });

    it('switches at the scale 0.6', () => {
        expect(needsRotate(1000, 432)).toBe(false);
        expect(needsRotate(1000, 431)).toBe(true);
    });
});

describe('needsRotate after a resize', () => {
    it('does not cover a PC window widened from a portrait one', () => {
        expect(needsRotate(1366, 650)).toBe(false);
    });
});

describe('titleNeedsRebuild', () => {
    // The Title was opened on 390x844, so its height is 1169.
    it.each([
        ['widened to a PC window, which asks for 720', 1366, 650, true],
        ['shrunk to 375x550, which asks for 792', 375, 550, true],
        ['left as it was', 390, 844, false],
        ['turned to a small landscape, which only shows the cover', 667, 310, false],
    ])('%s -> %s x %s', (_, width, height, expected) => {
        expect(titleNeedsRebuild(width, height, 1169)).toBe(expected);
    });

    it.each([[0, 0], [0, 844], [390, 0]])('keeps the Title while the viewport measures %i x %i', (width, height) => {
        expect(titleNeedsRebuild(width, height, 1169)).toBe(false);
    });

    it('keeps the Title when the new viewport has the same height', () => {
        expect(titleNeedsRebuild(1280, 720, 720)).toBe(false);
    });
});

describe('playLayout', () => {
    it('puts the board at 130 on the shortest screen', () => {
        expect(playLayout(720)).toEqual({ boardTop: 130, hudY: 60, resultY: 681 });
    });

    it('centres the board lower on a tall screen', () => {
        expect(playLayout(1169).boardTop).toBe(354);
    });
});

describe.each([720, 792, 1169, 1170])('layout at height %i', (height) => {
    it('keeps the HUD, the board and the result row apart and on screen', () => {
        const { boardTop, hudY, resultY } = playLayout(height);
        // The turn pulse scales the icon by PULSE_SCALE.
        expect(hudY - HUD.iconRadius * PULSE_SCALE).toBeGreaterThanOrEqual(0);
        expect(hudY + HUD.iconRadius * PULSE_SCALE).toBeLessThan(boardTop);
        expect(resultY - RESULT.buttonHeight / 2).toBeGreaterThan(boardTop + BOARD_PIXELS);
        expect(resultY + RESULT.buttonHeight / 2).toBeLessThanOrEqual(height);
        expect(RESULT.titleX - RESULT.buttonWidth / 2).toBeGreaterThan(RESULT.labelRight);
        expect(RESULT.titleX + RESULT.buttonWidth / 2).toBeLessThan(RESULT.retryX - RESULT.buttonWidth / 2);
        expect(RESULT.retryX + RESULT.buttonWidth / 2).toBeLessThanOrEqual(540);
    });

    it('stacks the Title name, figure and START without overlap', () => {
        const { nameY, figureY, startY } = titleLayout(height);
        expect(nameY + TITLE.nameFont / 2).toBeLessThan(figureY - TITLE.stoneRadius);
        expect(figureY + TITLE.stoneRadius).toBeLessThan(startY - TITLE.startHeight / 2);
        expect(startY + TITLE.startHeight / 2).toBeLessThanOrEqual(height);
    });
});

describe('layout values of the spec', () => {
    it('places the Title items at 22%, 47% and 75% of the height', () => {
        const { nameY, figureY, startY } = titleLayout(720);
        expect(nameY).toBeCloseTo(158.4);
        expect(figureY).toBeCloseTo(338.4);
        expect(startY).toBeCloseTo(540);
    });

    it('keeps the horizontal positions and sizes', () => {
        expect(TITLE).toMatchObject({ blackX: 190, whiteX: 350, startWidth: 260, startHeight: 90 });
        expect(HUD).toMatchObject({ blackIconX: 90, blackCountX: 140, whiteCountX: 400, whiteIconX: 450 });
        expect(RESULT).toMatchObject({
            labelRight: 222, titleX: 304, retryX: 456, buttonWidth: 140, buttonHeight: 66,
        });
    });

    it('keeps the offsets of the marks, the finger and the Title arrows', () => {
        expect([USED_MARK_INSET, FINGER_LIFT, TITLE_ARROW_RADIUS]).toEqual([11, 14, 30]);
    });

    it('keeps items on the same row apart', () => {
        // The turn pulse scales the icon by PULSE_SCALE.
        expect(HUD.blackIconX + HUD.iconRadius * PULSE_SCALE).toBeLessThan(HUD.blackCountX);
        expect(HUD.whiteCountX).toBeLessThan(HUD.whiteIconX - HUD.iconRadius * PULSE_SCALE);
        expect(HUD.blackCountX).toBeLessThan(HUD.whiteCountX);
        expect(TITLE.blackX + TITLE.stoneRadius).toBeLessThan(TITLE.whiteX - TITLE.stoneRadius);
        // "PASS" is four bold glyphs, each about 0.7 of the font size wide.
        expect(PASS.iconX + PASS.iconRadius).toBeLessThan(PASS.textX - PASS.font * 0.7 * 2);
    });

    it('leaves a cell of at least 44px on a 375x550 viewport', () => {
        const scale = Math.min(375 / 540, 550 / computeScreenSize(375, 550).height);
        expect(CELL_SIZE * scale).toBeGreaterThanOrEqual(44);
    });
});

describe('cells', () => {
    const layout = playLayout(720);

    it('returns the centre of a cell', () => {
        expect(cellCenter(layout, 0)).toEqual({ x: 46, y: 162 });
        expect(cellCenter(layout, 63)).toEqual({ x: 494, y: 610 });
    });

    it.each([
        ['first pixel', 14, 130, 0],
        ['last pixel', 525.9, 641.9, 63],
        ['next column', 78, 130, 1],
        ['next row', 14, 194, 8],
    ])('finds the cell at the %s', (_name, x, y, cell) => {
        expect(cellAt(layout, x, y)).toBe(cell);
    });

    it.each([
        ['left', 13.9, 130],
        ['right', 526, 130],
        ['above', 14, 129.9],
        ['below', 14, 642],
    ])('finds nothing just outside on the %s', (_name, x, y) => {
        expect(cellAt(layout, x, y)).toBeNull();
    });
});

describe('PASS panel', () => {
    it('holds the stone and the word', () => {
        expect(PASS.iconX - PASS.iconRadius).toBeGreaterThanOrEqual(-PASS.panelWidth / 2);
        // "PASS" is four bold glyphs, each about 0.7 of the font size wide, centred on textX.
        expect(PASS.textX + PASS.font * 0.7 * 2).toBeLessThanOrEqual(PASS.panelWidth / 2);
        expect(PASS.font).toBeLessThanOrEqual(PASS.panelHeight);
    });
});

describe('turn ring, player icons and counts', () => {
    // Two digits grown by the bump; a digit counts as 0.6 of the font size.
    const widest = 2 * 0.6 * HUD.countFont * COUNT_BUMP_SCALE;
    const ringOuter = TURN_RING.radius + TURN_RING.width / 2;

    it('keeps the places and sizes of the spec', () => {
        expect(PLAYERS).toEqual({ personX: 230, cpuX: 310, size: 32 });
        expect(TURN_RING).toEqual({ radius: 42, width: 5 });
        expect(PULSE_SCALE).toBe(1.25);
        expect(USED_SLASH).toEqual({ size: 14, width: 5 });
        expect([PASS.panelWidth, PASS.panelHeight, COUNT_BUMP_SCALE]).toEqual([320, 110, 1.3]);
    });

    it('keeps the pulsing stone inside the ring', () => {
        // The black stone has a 2px rim, half of it outside the radius.
        expect((HUD.iconRadius + 1) * PULSE_SCALE).toBeLessThan(TURN_RING.radius - TURN_RING.width / 2);
    });

    it('keeps each count between the ring and the icon, even while bumped', () => {
        expect(HUD.blackIconX + ringOuter).toBeLessThan(HUD.blackCountX);
        expect(HUD.blackCountX + widest).toBeLessThan(PLAYERS.personX - PLAYERS.size / 2);
        expect(HUD.whiteCountX).toBeLessThan(HUD.whiteIconX - ringOuter);
        expect(HUD.whiteCountX - widest).toBeGreaterThan(PLAYERS.cpuX + PLAYERS.size / 2);
        expect(PLAYERS.personX + PLAYERS.size / 2).toBeLessThan(PLAYERS.cpuX - PLAYERS.size / 2);
    });

    it('keeps the ring on screen and above the board on the shortest screen', () => {
        const { hudY, boardTop } = playLayout(720);
        expect(hudY - ringOuter).toBeGreaterThan(0);
        expect(hudY + ringOuter).toBeLessThan(boardTop);
        expect(HUD.blackIconX - ringOuter).toBeGreaterThan(0);
        expect(HUD.whiteIconX + ringOuter).toBeLessThan(540);
    });
});
