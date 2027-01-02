import { describe, expect, it } from 'vitest';
import {
    BOARD_LEFT, BOARD_PIXELS, cellAt, cellCenter, cellScaleOf, cellSizeOf, computeScreenSize, COUNT_BUMP_SCALE, HINTS, opponentChoiceCenters,
    PLAYERS, PULSE_SCALE, sizeChoiceCenters, TURN_RING, USED_SLASH, FINGER_LIFT, HUD, needsRotate, PASS, playLayout, RESULT, TITLE,
    TITLE_ARROW_RADIUS, titleLayout, titleNeedsRebuild, USED_MARK_INSET,
} from './layout';
import { BOARD_SIZES, CELL_SIZE, DEFAULT_BOARD_SIZE, OPPONENT_CHOICES, SCREEN_WIDTH, TWO_PLAYERS } from '../params';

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

describe('board sizes', () => {
    const layout = playLayout(720);

    it('offers 4, 6 and 8 with 8 as the default', () => {
        expect([...BOARD_SIZES]).toEqual([4, 6, 8]);
        expect(DEFAULT_BOARD_SIZE).toBe(8);
    });

    it.each([
        [8, 64],
        [6, 512 / 6],
        [4, 128],
    ] as const)('makes the cell %i px large on a %ix%i board', (size, cell) => {
        expect(cellSizeOf(size)).toBeCloseTo(cell);
        expect(cellScaleOf(size)).toBeCloseTo(cell / CELL_SIZE);
    });

    it('defaults to the 8x8 cell when no size is given', () => {
        expect(cellSizeOf()).toBe(64);
        expect(cellScaleOf()).toBe(1);
    });

    it('keeps the 512 px wide board inside the screen for every size', () => {
        expect(CELL_SIZE * 8).toBe(BOARD_PIXELS);
        expect(BOARD_LEFT).toBe(14);
        expect(BOARD_LEFT + BOARD_PIXELS).toBeLessThanOrEqual(SCREEN_WIDTH);
    });

    it.each([4, 6, 8] as const)('covers the whole 512 px square with the cells of a %ix%i board', (size) => {
        const first = cellCenter(layout, 0, size);
        const last = cellCenter(layout, size * size - 1, size);
        const half = cellSizeOf(size) / 2;
        expect(first.x - half).toBeCloseTo(BOARD_LEFT);
        expect(first.y - half).toBeCloseTo(layout.boardTop);
        expect(last.x + half).toBeCloseTo(BOARD_LEFT + BOARD_PIXELS);
        expect(last.y + half).toBeCloseTo(layout.boardTop + BOARD_PIXELS);
    });

    it.each([4, 6, 8] as const)('finds the cells of a %ix%i board by position', (size) => {
        const cell = cellSizeOf(size);
        expect(cellAt(layout, BOARD_LEFT, layout.boardTop, size)).toBe(0);
        expect(cellAt(layout, BOARD_LEFT + BOARD_PIXELS - 0.1, layout.boardTop + BOARD_PIXELS - 0.1, size))
            .toBe(size * size - 1);
        expect(cellAt(layout, BOARD_LEFT + cell + 0.1, layout.boardTop + cell + 0.1, size)).toBe(size + 1);
        expect(cellAt(layout, BOARD_LEFT - 0.1, layout.boardTop, size)).toBeNull();
        expect(cellAt(layout, BOARD_LEFT, layout.boardTop + BOARD_PIXELS, size)).toBeNull();
    });

    it.each([4, 6, 8] as const)('leaves a cell of at least 44px on a 375x550 viewport on a %ix%i board', (size) => {
        const scale = Math.min(375 / SCREEN_WIDTH, 550 / computeScreenSize(375, 550).height);
        expect(cellSizeOf(size) * scale).toBeGreaterThanOrEqual(44);
    });

    it('asks to rotate a small landscape viewport for any size', () => {
        expect(needsRotate(667, 310)).toBe(true);
    });

    it('scales the marks and hints with the cell and keeps them inside it', () => {
        for (const size of BOARD_SIZES) {
            const cell = cellSizeOf(size);
            const scale = cellScaleOf(size);
            expect(USED_MARK_INSET * scale).toBeLessThan(cell / 2);
            expect((USED_MARK_INSET + USED_SLASH.size) * scale).toBeLessThan(cell);
            expect(HINTS.placeRadius * scale).toBeLessThan(cell / 2);
            expect(HINTS.swapRadius * scale).toBeLessThan(cell / 2);
            expect(FINGER_LIFT * scale).toBeLessThan(cell);
        }
        expect(USED_MARK_INSET).toBe(11);
    });
});

describe('Title board size choice', () => {
    it('places the 4, 6 and 8 buttons around the centre', () => {
        expect(TITLE.sizeButton).toEqual({ size: 72, gap: 24, font: 24, board: 32 });
        expect(sizeChoiceCenters(270)).toEqual([174, 270, 366]);
    });

    it('fits the buttons on screen and apart', () => {
        const centers = sizeChoiceCenters(270);
        const half = TITLE.sizeButton.size / 2;
        expect(centers[0] - half).toBeGreaterThan(0);
        expect(centers[2] + half).toBeLessThan(SCREEN_WIDTH);
        for (let i = 1; i < centers.length; i++) {
            expect(centers[i - 1] + half).toBeLessThan(centers[i] - half);
        }
    });

    it.each([720, 792, 1169])('fits the size row between the figure and START at height %i', (height) => {
        const { figureY, sizeY, startY } = titleLayout(height);
        const half = TITLE.sizeButton.size / 2;
        expect(figureY + TITLE.stoneRadius).toBeLessThan(sizeY - half);
        expect(sizeY + half).toBeLessThan(startY - TITLE.startHeight / 2);
    });

    it('keeps the board picture and the digit inside a button', () => {
        const { size, font, board } = TITLE.sizeButton;
        expect(board / 2 + 12).toBeLessThan(size / 2);
        expect(board).toBeLessThan(size);
        expect(20 + font / 2).toBeLessThan(size / 2);
    });

    it('leaves a tap target of at least 44px on a 375x550 viewport', () => {
        const scale = Math.min(375 / SCREEN_WIDTH, 550 / computeScreenSize(375, 550).height);
        expect(TITLE.sizeButton.size * scale).toBeGreaterThanOrEqual(44);
    });
});

describe('Title opponent choice', () => {
    it('offers weak, normal, strong and two people in that order', () => {
        expect([...OPPONENT_CHOICES]).toEqual(['weak', 'normal', 'strong', TWO_PLAYERS]);
    });

    it('places the weak, normal, strong and two-player buttons around the centre', () => {
        expect(TITLE.levelButton).toEqual({ size: 64, gap: 16 });
        expect(opponentChoiceCenters(270)).toEqual([150, 230, 310, 390]);
    });

    it('fits the buttons on screen and apart', () => {
        const centers = opponentChoiceCenters(270);
        const half = TITLE.levelButton.size / 2;
        expect(centers[0] - half).toBeGreaterThan(0);
        expect(centers[centers.length - 1] + half).toBeLessThan(SCREEN_WIDTH);
        for (let i = 1; i < centers.length; i++) {
            expect(centers[i - 1] + half).toBeLessThan(centers[i] - half);
        }
    });

    it('keeps the chip left of the row on screen', () => {
        const centers = opponentChoiceCenters(270);
        const half = TITLE.levelButton.size / 2;
        const chipX = centers[0] - half - 32;
        expect(chipX - 16).toBeGreaterThan(0);
        expect(chipX + 16).toBeLessThan(centers[0] - half);
    });

    it.each([720, 792, 1169, 1170])('fits the choice row between the name and the figure at height %i', (height) => {
        const { nameY, figureY, levelY } = titleLayout(height);
        const half = TITLE.levelButton.size / 2;
        expect(nameY + TITLE.nameFont / 2).toBeLessThan(levelY - half);
        expect(levelY + half).toBeLessThan(figureY - TITLE.stoneRadius);
    });

    it('leaves a tap target of at least 44px on a 375x550 viewport', () => {
        const scale = Math.min(375 / SCREEN_WIDTH, 550 / computeScreenSize(375, 550).height);
        expect(TITLE.levelButton.size * scale).toBeGreaterThanOrEqual(44);
    });
});

describe('result stone', () => {
    // "WIN" is three bold glyphs, each about 0.6 of the font size wide.
    const winHalf = (3 * 0.6 * RESULT.font) / 2;
    const ringOuter = RESULT.ringRadius + RESULT.ringWidth / 2;

    it('places the ringed winner stone and WIN in the result text area', () => {
        expect(RESULT.stoneRadius).toBe(30);
        expect([RESULT.stoneX, RESULT.ringRadius, RESULT.ringWidth, RESULT.winX]).toEqual([78, 36, 4, 164]);
        expect(RESULT.stoneX - ringOuter).toBeGreaterThanOrEqual(BOARD_LEFT);
        expect(RESULT.stoneX + ringOuter).toBeLessThan(RESULT.winX - winHalf);
        expect(RESULT.winX + winHalf).toBeLessThanOrEqual(RESULT.labelRight);
        expect(RESULT.winX + winHalf).toBeLessThan(RESULT.titleX - RESULT.buttonWidth / 2);
    });

    it.each([720, 792, 1169, 1170])('keeps the ring and stone between the board and the screen bottom at height %i', (height) => {
        const { boardTop, resultY } = playLayout(height);
        expect(resultY - ringOuter).toBeGreaterThan(boardTop + BOARD_PIXELS);
        expect(resultY + ringOuter).toBeLessThanOrEqual(height);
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
