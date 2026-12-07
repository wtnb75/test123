import { describe, expect, it } from 'vitest';
import { P } from '../params';
import { createGrid, type Piece } from './board';
import { pieceCrushesBody, pieceCrushesPlayer, stepPiece, type FallResult } from './fall';
import { shapeCells } from './pieces';
import { stepPlayer, type MoveInput, type Player } from './player';
import { Round } from './round';

// docs/spec/falling-side-wall.md: a falling mino crushes only when it overlaps the body and the body's center is in
// the cell's column; its sides are walls (walking stops, wall kicks work); the pause's sway avoids the body.

const DT = 1 / 60;
const I = 0;
const NONE: MoveInput = { left: false, right: false, jump: false };
const RIGHT: MoveInput = { left: false, right: true, jump: false };
const LEFT: MoveInput = { left: true, right: false, jump: false };
const JUMP: MoveInput = { left: false, right: false, jump: true };
const TOUCH_X = 4 - P.PLAYER_W - 1e-6; // the body's right edge 1e-6 left of a cell at column 4

/** A single falling cell at column `col`, occupying rows [top, top + 1). */
const cellAt = (col: number, top: number): Piece => ({ kind: I, rot: 0, cells: [{ c: 0, r: 0 }], col, y: top });
const bodyAt = (x: number, y: number, onGround = false): Player => ({ x, y, vy: 0, onGround });
const floorY = P.ROWS - P.PLAYER_H - 1e-6;
const onFloor = (x: number): Player => bodyAt(x, floorY, true);

describe('pieceCrushesBody: the four relations of the spec (cell at column 4, rows [10, 11), body y = 10.05)', () => {
    const cell = cellAt(4, 10);
    const y = 10.05;

    it('crushes when the body overlaps and its center is exactly on the left edge of the column', () => {
        expect(pieceCrushesBody(cell, bodyAt(3.65, y))).toBe(true); // center 4.0
    });

    it('does not crush when the body only reaches in with its edge (center in the column to the left)', () => {
        expect(pieceCrushesBody(cell, bodyAt(3.6, y))).toBe(false); // overlaps 4.0..4.3, center 3.95
        expect(pieceCrushesPlayer(cell, bodyAt(3.6, y))).toBe(true); // the old rule crushed here
    });

    it('does not crush when the body only touches the left face', () => {
        expect(pieceCrushesBody(cell, bodyAt(3.3, y))).toBe(false);
        expect(pieceCrushesPlayer(cell, bodyAt(3.3, y))).toBe(false);
    });

    it('crushes when the center is inside the column (x = 4.3, center 4.65)', () => {
        expect(pieceCrushesBody(cell, bodyAt(4.3, y))).toBe(true);
    });

    it('does not crush when the center is exactly on the right edge of the column (excluded)', () => {
        expect(pieceCrushesBody(cell, bodyAt(4.65, y))).toBe(false); // overlaps 4.65..5.0, center 5.0
        expect(pieceCrushesPlayer(cell, bodyAt(4.65, y))).toBe(true);
    });

    it('does not crush when the body only touches the right face (x = 5.0)', () => {
        expect(pieceCrushesBody(cell, bodyAt(5.0, y))).toBe(false);
    });

    it('treats a vertical touch (feet exactly on the top edge, head exactly on the bottom edge) as no relation', () => {
        expect(pieceCrushesBody(cell, bodyAt(4.0, 10 - P.PLAYER_H))).toBe(false);
        expect(pieceCrushesBody(cell, bodyAt(4.0, 11))).toBe(false);
    });

    it('crushes when the vertical overlap is only 0.01', () => {
        expect(pieceCrushesBody(cell, bodyAt(4.0, 10.99))).toBe(true);
    });

    it('treats a center within 1e-9 below a column boundary as on the boundary (inside the column)', () => {
        expect(pieceCrushesBody(cell, bodyAt(4 - P.PLAYER_W / 2 - 5e-10, y))).toBe(true);
        expect(pieceCrushesBody(cell, bodyAt(4 - P.PLAYER_W / 2 - 2e-9, y))).toBe(false);
    });

    it('checks every cell of the mino against the body', () => {
        const flat: Piece = { kind: I, rot: 0, cells: shapeCells(I, 0), col: 2, y: 10 }; // columns 2..5
        expect(pieceCrushesBody(flat, bodyAt(4.3, y))).toBe(true); // center 4.65, in column 4
        expect(pieceCrushesBody(flat, bodyAt(6.2, y))).toBe(false); // clear of the mino
    });
});

const vertI = (col: number, y: number): Piece => ({ kind: I, rot: 1, cells: shapeCells(I, 1), col, y });

const dropUntilDone = (start: Piece, player: Player, sideWall = true): FallResult => {
    let current = start;
    for (let i = 0; i < 200; i++) {
        const res = stepPiece(createGrid(), current, P.MAX_DT, player, sideWall);
        if (res.crushed || res.lockedRow !== null) return res;
        current = res.piece;
    }
    throw new Error('piece never settled');
};

describe('stepPiece with the side-wall rule', () => {
    it('lets a vertical mino fall past a body touching its side without crushing it', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(TOUCH_X, 10.05));
        expect(res.crushed).toBe(false);
        expect(res.lockedRow).toBe(16);
    });

    it('lets a vertical mino fall through the edge of the body (center outside the column) and lock below it', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(3.6, 10.05));
        expect(res.crushed).toBe(false);
        expect(res.lockedRow).toBe(16);
    });

    it('crushes during the fall when the body center is inside the column', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(3.65, 17.05));
        expect(res.crushed).toBe(true);
        expect(res.piece.y).toBeLessThan(16);
    });

    it('crushes at the landing position when the body only reaches in with its edge (any overlap counts there)', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(3.6, 17.05));
        expect(res.crushed).toBe(true);
        expect(res.piece.y).toBe(16);
    });

    it('fixes without crushing when the body only touches the landing mino', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(TOUCH_X, 17.05));
        expect(res.crushed).toBe(false);
        expect(res.lockedRow).toBe(16);
    });

    it('with the old rule (sideWall false) any overlap while falling crushes', () => {
        const res = dropUntilDone(vertI(4, 6), bodyAt(3.6, 10.05), false);
        expect(res.crushed).toBe(true);
    });
});

describe('stepPlayer against the sides of a falling cell', () => {
    const grid = createGrid();
    const cell = cellAt(4, 19); // rows [19, 20): the body on the floor (rows 19.1..20) overlaps it vertically

    it('stops a walk to the right at the left face of the cell', () => {
        const next = stepPlayer(grid, onFloor(3.25), RIGHT, DT, cell);
        expect(next.x).toBeCloseTo(4 - P.PLAYER_W - 1e-6, 9);
    });

    it('does not push a body back that is already against the face, and stays put', () => {
        const next = stepPlayer(grid, onFloor(TOUCH_X), RIGHT, DT, cell);
        expect(next.x).toBeCloseTo(TOUCH_X, 9);
    });

    it('stops a walk to the left at the right face of the cell', () => {
        const next = stepPlayer(grid, onFloor(5 + 1e-6), LEFT, DT, cell);
        expect(next.x).toBeCloseTo(5 + 1e-6, 9);
        const near = stepPlayer(grid, onFloor(5.05), LEFT, DT, cell);
        expect(near.x).toBeCloseTo(5 + 1e-6, 9);
    });

    it('walks freely toward the cell until the step would overlap it', () => {
        const next = stepPlayer(grid, onFloor(3.2), RIGHT, DT, cell);
        expect(next.x).toBeCloseTo(3.2 + P.WALK_SPEED * DT, 9);
    });

    it('walks under a cell whose rows do not overlap the body', () => {
        const high = cellAt(4, 17); // rows [17, 18); the body is on the floor
        const next = stepPlayer(grid, onFloor(3.25), RIGHT, DT, high);
        expect(next.x).toBeCloseTo(3.25 + P.WALK_SPEED * DT, 9);
    });

    it('does not stop a body whose edge already reaches into the cell (center outside the column)', () => {
        const next = stepPlayer(grid, onFloor(3.6), RIGHT, DT, cell);
        expect(next.x).toBeCloseTo(3.6 + P.WALK_SPEED * DT, 9);
    });

    it('walks through without a falling mino (the argument is optional)', () => {
        const next = stepPlayer(grid, onFloor(3.25), RIGHT, DT);
        expect(next.x).toBeCloseTo(3.25 + P.WALK_SPEED * DT, 9);
    });

    it('stops at the solid cell on the far side and at the falling cell on the near side of a one-cell gap', () => {
        const walled = createGrid();
        walled[19][6] = 1;
        let right = onFloor(5.25);
        for (let i = 0; i < 20; i++) right = stepPlayer(walled, right, RIGHT, DT, cell);
        expect(right.x).toBeCloseTo(6 - P.PLAYER_W - 1e-6, 9);
        let left = onFloor(5.25);
        for (let i = 0; i < 20; i++) left = stepPlayer(walled, left, LEFT, DT, cell);
        expect(left.x).toBeCloseTo(5 + 1e-6, 9);
    });
});

describe('wall kicks off the side of a falling cell', () => {
    const grid = createGrid();
    const cell = cellAt(4, 10);
    const kickVy = -P.WALL_KICK_VY + P.GRAVITY * DT;

    it('kicks away from a cell touching the right side of the body (1e-6 apart)', () => {
        const next = stepPlayer(grid, bodyAt(TOUCH_X, 10.05), JUMP, DT, cell);
        expect(next.kick?.kicked).toBe(true);
        expect(next.kick?.side).toBe(1);
        expect(next.vy).toBeCloseTo(kickVy, 9);
        expect(next.x).toBeCloseTo(TOUCH_X - P.WALL_KICK_VX * DT, 9);
    });

    it('kicks away from a cell touching the left side of the body', () => {
        const next = stepPlayer(grid, bodyAt(5 + 1e-6, 10.05), JUMP, DT, cell);
        expect(next.kick?.kicked).toBe(true);
        expect(next.kick?.side).toBe(-1);
        expect(next.x).toBeCloseTo(5 + 1e-6 + P.WALL_KICK_VX * DT, 9);
    });

    it('counts a gap of exactly WALL_TOUCH_TOL as touching and 0.03 as not touching', () => {
        const edge = stepPlayer(grid, bodyAt(4 - P.PLAYER_W - P.WALL_TOUCH_TOL, 10.05), JUMP, DT, cell);
        expect(edge.kick?.kicked).toBe(true);
        const apart = stepPlayer(grid, bodyAt(4 - P.PLAYER_W - 0.03, 10.05), JUMP, DT, cell);
        expect(apart.kick?.kicked).toBe(false);
    });

    it('does not count a cell the body overlaps (negative gap) as a wall', () => {
        expect(stepPlayer(grid, bodyAt(3.6, 10.05), JUMP, DT, cell).kick?.kicked).toBe(false);
        expect(stepPlayer(grid, bodyAt(4.65, 10.05), JUMP, DT, cell).kick?.kicked).toBe(false);
    });

    it('does not count a cell whose rows only touch the body (feet exactly on its top edge)', () => {
        const next = stepPlayer(grid, bodyAt(TOUCH_X, 10 - P.PLAYER_H), JUMP, DT, cell);
        expect(next.kick?.kicked).toBe(false);
    });

    it('does not kick without a falling cell, and a grounded jump next to the cell is an ordinary jump', () => {
        expect(stepPlayer(grid, bodyAt(TOUCH_X, 10.05), JUMP, DT).kick?.kicked).toBe(false);
        const ground = stepPlayer(grid, onFloor(TOUCH_X), JUMP, DT, cellAt(4, 19));
        expect(ground.kick?.kicked).toBe(false);
        expect(ground.vy).toBeCloseTo(-P.JUMP_V + P.GRAVITY * DT, 9);
    });

    it('keeps the kick state (side, bar) after the cell has moved on, so the same side cannot be kicked again', () => {
        const first = stepPlayer(grid, bodyAt(TOUCH_X, 10.05), JUMP, DT, cell);
        expect(first.kick?.barred).toBe(1);
        const second = stepPlayer(grid, first, NONE, DT, null);
        expect(second.kick?.side).toBe(1);
        expect(second.kick?.barred).toBe(1);
    });

    it('clears the bar when the other side touches a falling cell the next frame', () => {
        const first = stepPlayer(grid, bodyAt(TOUCH_X, 10.05), JUMP, DT, cell);
        // a cell now touches the body's left edge: the bar on the right side ends
        const leftCell = cellAt(Math.floor(first.x) - 1, first.y - 0.5);
        const second = stepPlayer(grid, { ...first, x: leftCell.col + 1 + 1e-6 }, NONE, DT, leftCell);
        expect(second.kick?.barred).toBe(0);
    });
});

/** A round whose falling mino is a vertical I at column 4 (landing at row 16), the body standing on the floor. */
const roundWithBody = (x: number, options: { sideWall?: boolean } = {}, startY = 8): Round => {
    const round = new Round(() => 0.5, { crumble: false, hesitate: false, ...options });
    round.player = onFloor(x);
    round.flow = { kind: 'drop', piece: vertI(4, startY), plan: { kind: I, rot: 1, col: 4, row: 16 } };
    return round;
};

const run = (round: Round, frames: number, input: MoveInput): void => {
    for (let i = 0; i < frames && round.status === 'playing'; i++) round.step(DT, input);
};

describe('Round: a body beside a falling mino', () => {
    it('is not crushed and keeps standing when the mino locks beside it', () => {
        const round = roundWithBody(TOUCH_X);
        run(round, 60, NONE);
        expect(round.status).toBe('playing');
        expect(round.grid[19][4]).not.toBe(0);
    });

    it('is stopped by the mino side when it walks into the falling mino (no crush)', () => {
        const round = roundWithBody(3.25, {}, 15.5); // its rows already overlap the body's rows
        run(round, 20, RIGHT);
        expect(round.status).toBe('playing');
        expect(round.player.x).toBeLessThan(4 - P.PLAYER_W + 1e-6);
    });

    it('walks into the falling mino and is crushed under the old rule (sideWall false)', () => {
        const round = roundWithBody(3.25, { sideWall: false }, 15.5);
        run(round, 20, RIGHT);
        expect(round.status).toBe('lost');
        expect(round.loseReason).toBe('crushed');
    });

    it('is crushed when the mino locks onto the edge of the body (the landing position counts any overlap)', () => {
        const round = roundWithBody(3.6);
        run(round, 60, NONE);
        expect(round.status).toBe('lost');
        expect(round.loseReason).toBe('crushed');
    });

    it('is crushed when its center is inside the column of the falling mino', () => {
        const round = roundWithBody(3.65);
        run(round, 60, NONE);
        expect(round.status).toBe('lost');
    });

    it('is not blocked by a mino that is not falling yet (waiting for the next telegraph)', () => {
        const round = roundWithBody(3.25);
        round.flow = { kind: 'wait', timer: 10 };
        run(round, 20, RIGHT);
        expect(round.player.x).toBeGreaterThan(4);
    });
});

describe('Round: the pause sway avoids the body', () => {
    /** An I (flat, landing at row 14, column 0) pausing at y = 7; platform cells under the body at row 8. */
    const swayRound = (bodyX: number): Round => {
        const round = new Round(() => 0.5, { crumble: false, swayRng: () => 0.9 }); // every quarter sways +1
        round.grid[8][5] = 1; // the body stands on column 5 (the swayed mino covers columns 1..4)
        round.player = bodyAt(bodyX, 8 - P.PLAYER_H - 1e-6, bodyX >= 4.4);
        round.flow = {
            kind: 'drop',
            piece: { kind: I, rot: 0, cells: shapeCells(I, 0), col: 0, y: 0 },
            plan: { kind: I, rot: 0, col: 0, row: 14 },
        };
        return round;
    };
    const colWhenPaused = (round: Round): number => {
        for (let i = 0; i < 12; i++) round.step(DT, NONE);
        if (round.flow.kind !== 'drop') throw new Error('the mino is no longer falling');
        return round.flow.piece.col;
    };

    it('sways to the next column when the body is far away', () => {
        expect(colWhenPaused(swayRound(8))).toBe(1);
    });

    it('stays in its column when the swayed cells would overlap the body (center inside column 4)', () => {
        expect(colWhenPaused(swayRound(4.4))).toBe(0); // body 4.4..5.1 stands on column 5, center 4.75
    });

    it('stays in its column when the body only reaches into the swayed cells with its edge', () => {
        expect(colWhenPaused(swayRound(4.9))).toBe(0); // overlaps column 4 of the swayed mino by 0.1; center outside
    });

    it('sways when the body only touches the swayed mino (left edge exactly on its right face)', () => {
        expect(colWhenPaused(swayRound(5))).toBe(1);
    });

    it('with the old rule (sideWall false) the sway ignores the body', () => {
        const round = new Round(() => 0.5, { crumble: false, swayRng: () => 0.9, sideWall: false });
        round.grid[8][5] = 1;
        round.player = bodyAt(4.4, 8 - P.PLAYER_H - 1e-6, true);
        round.flow = {
            kind: 'drop',
            piece: { kind: I, rot: 0, cells: shapeCells(I, 0), col: 0, y: 0 },
            plan: { kind: I, rot: 0, col: 0, row: 14 },
        };
        for (let i = 0; i < 12; i++) round.step(DT, NONE);
        expect(round.status).toBe('lost'); // swayed onto the body and crushed there
    });
});

/** A flat I paused at y = 7 over columns `col`..`col + 3` (rule value 0 for columns 0 and 4), landing at row 14. */
const pausedRound = (col: number, options: { swayRng?: () => number } = {}): Round => {
    const round = new Round(() => 0.5, { crumble: false, ...options });
    round.flow = {
        kind: 'drop',
        piece: { kind: I, rot: 0, cells: shapeCells(I, 0), col, y: 0 },
        plan: { kind: I, rot: 0, col, row: 14 },
    };
    return round;
};
/** Frames until the pause has begun: the mino reaches y = 7 in frame 11. */
const PAUSE_STARTED = 11;

describe('Round: a paused mino against the body (cells at row [7, 8), column 4 and right)', () => {
    /** The body stands on a platform at column 3 (x = bodyX, rows 7.1..8): it reaches into column 4 by its edge. */
    const withBody = (bodyX: number): Round => {
        const round = pausedRound(4);
        round.grid[8][3] = 1;
        round.player = bodyAt(bodyX, 8 - P.PLAYER_H - 1e-6, true);
        return round;
    };

    it('does not crush a body whose edge only reaches into the paused mino, for the whole pause', () => {
        const round = withBody(3.6); // center 3.95, outside column 4
        run(round, PAUSE_STARTED + P.HESITATE_TIME / DT, NONE);
        expect(round.status).toBe('playing');
    });

    it('crushes a body whose center is inside the column of the paused mino', () => {
        const round = withBody(3.65); // center 4.0
        run(round, PAUSE_STARTED + 1, NONE);
        expect(round.status).toBe('lost');
        expect(round.loseReason).toBe('crushed');
    });

    it('crushes the edge-only body in the first mino step after it walks its center into the column', () => {
        const round = withBody(3.6);
        run(round, PAUSE_STARTED, NONE);
        expect(round.status).toBe('playing');
        round.step(DT, RIGHT); // x = 3.6 + 5/60 = 3.683: center 4.033
        expect(round.status).toBe('lost');
    });
});

describe('Round: the sway is decided every frame, before the crush test', () => {
    const SWAY_UP = { swayRng: () => 0.9 }; // every quarter of the pause sways by +1 (the last one is 0)

    it('sways as soon as a body that reached into the swayed cells walks clear of them', () => {
        const round = pausedRound(0, SWAY_UP);
        round.grid[8][5] = 1;
        round.player = bodyAt(4.9, 8 - P.PLAYER_H - 1e-6, true); // overlaps column 4 of the swayed mino by 0.1
        run(round, PAUSE_STARTED, NONE);
        expect(round.flow.kind === 'drop' && round.flow.piece.col).toBe(0);
        round.step(DT, RIGHT); // x = 4.983: still overlapping
        expect(round.flow.kind === 'drop' && round.flow.piece.col).toBe(0);
        round.step(DT, RIGHT); // x = 5.067: clear of the swayed cells
        expect(round.flow.kind === 'drop' && round.flow.piece.col).toBe(1);
    });

    it('returns to its own column in the frame the body rises into the rows of the swayed cells, without a crush', () => {
        const round = pausedRound(0, SWAY_UP);
        round.grid[10][5] = 1; // the body stands on column 5 two rows below the paused mino (rows 7..8)
        round.player = bodyAt(4.4, 10 - P.PLAYER_H - 1e-6, true);
        run(round, PAUSE_STARTED, NONE);
        const cols: number[] = [];
        for (let i = 0; i < 9; i++) {
            round.step(DT, i === 0 ? JUMP : NONE);
            const y = round.player.y;
            const inRows = y < 8 && y + P.PLAYER_H > 7;
            if (round.flow.kind !== 'drop') throw new Error('not falling');
            expect(round.flow.piece.col).toBe(inRows ? 0 : 1);
            cols.push(round.flow.piece.col);
        }
        expect(round.status).toBe('playing');
        expect(cols).toContain(0);
        expect(cols[0]).toBe(1);
    });

    it('crushes by the own column, not by the sway, when the body rises where the own column overlaps its center', () => {
        const round = pausedRound(0, SWAY_UP);
        round.grid[10][3] = 1;
        round.grid[10][4] = 1;
        round.player = bodyAt(3.4, 10 - P.PLAYER_H - 1e-6, true); // center 3.75, inside column 3 of the own cells 0..3
        run(round, PAUSE_STARTED, NONE);
        expect(round.status).toBe('playing');
        for (let i = 0; i < 9 && round.status === 'playing'; i++) round.step(DT, i === 0 ? JUMP : NONE);
        expect(round.status).toBe('lost');
    });

    it('does not crush a body that rose into the swayed column but only reaches into the own cells with its edge', () => {
        const round = pausedRound(0, SWAY_UP);
        round.grid[10][3] = 1;
        round.grid[10][4] = 1;
        round.player = bodyAt(3.9, 10 - P.PLAYER_H - 1e-6, true); // center 4.25: in column 4 of the swayed cells only
        run(round, PAUSE_STARTED, NONE);
        for (let i = 0; i < 9; i++) round.step(DT, i === 0 ? JUMP : NONE);
        expect(round.status).toBe('playing');
    });

    it('sways when the body is in rows that do not overlap the mino (below it)', () => {
        const round = pausedRound(0, SWAY_UP);
        round.player = onFloor(4.4);
        run(round, PAUSE_STARTED, NONE);
        expect(round.flow.kind === 'drop' && round.flow.piece.col).toBe(1);
    });
});

describe('Round: frame order and what must not change', () => {
    it('reads the falling mino at the position it had when the frame began', () => {
        // the mino's lowest cell is at rows [18, 19) (above the body's rows 19.1..20) and moves into them this frame
        const round = roundWithBody(3.25, {}, 15);
        round.step(DT, RIGHT);
        expect(round.player.x).toBeCloseTo(3.25 + P.WALK_SPEED * DT, 9); // not stopped at 3.3 yet
    });

    it('does not hinder the body during the telegraph either', () => {
        const round = roundWithBody(3.25);
        round.flow = { kind: 'telegraph', plan: { kind: I, rot: 1, col: 4, row: 16 }, t: 0 };
        run(round, 20, RIGHT);
        expect(round.player.x).toBeGreaterThan(4.5);
    });

    it('consumes the random sources the same way with and without the side-wall rule', () => {
        const trace = (sideWall: boolean): { draws: number; sways: number; cells: string } => {
            let draws = 0;
            let sways = 0;
            let a = 7;
            const next = (): number => {
                a = (a * 1103515245 + 12345) % 2147483648;
                return a / 2147483648;
            };
            const round = new Round(() => { draws++; return next(); }, {
                sideWall, swayRng: () => { sways++; return 0.9; },
            });
            round.player = onFloor(8.5);
            for (let i = 0; i < 900 && round.status === 'playing'; i++) round.step(DT, NONE);
            return { draws, sways, cells: JSON.stringify(round.grid) };
        };
        const withRule = trace(true);
        expect(withRule.draws).toBeGreaterThan(3);
        expect(withRule.sways).toBeGreaterThan(0);
        expect(withRule).toEqual(trace(false));
    });

    it('draws the sway steps the same way whether or not the body blocks the sway', () => {
        const draws = (bodyX: number): number => {
            let count = 0;
            const round = pausedRound(0, { swayRng: () => { count++; return 0.9; } });
            round.grid[8][5] = 1;
            round.player = bodyAt(bodyX, 8 - P.PLAYER_H - 1e-6, bodyX >= 4.4);
            run(round, PAUSE_STARTED + 20, NONE);
            return count;
        };
        expect(draws(8)).toBe(3); // one draw for each of the first three quarters
        expect(draws(4.4)).toBe(3); // the body blocks the sway, the draws are the same
    });

    it('is not stopped in a long frame (dt = MAX_DT) since the mino is read at the start of the frame, and is crushed when it lands on it', () => {
        // the mino's lowest cell is at rows [18, 19) at the start: above the body's rows 19.1..20, so no wall yet
        const round = roundWithBody(3.2, {}, 15);
        round.step(P.MAX_DT, RIGHT);
        expect(round.player.x).toBeCloseTo(3.2 + P.WALK_SPEED * P.MAX_DT, 9); // 3.45: past the face at 3.3
        // the mino then lands (the 2 cells of this long frame are clamped to the 1 cell left to the landing row 16) on the edge of the body: any overlap at the landing crushes
        expect(round.status).toBe('lost');
        expect(round.loseReason).toBe('crushed');
    });

    it('does not count the falling mino as a lid for the stuck-crumble (nothing is sealed under it)', () => {
        const round = new Round(() => 0.5, { hesitate: false });
        for (let r = 15; r < P.ROWS; r++) {
            round.grid[r][3] = 1;
            round.grid[r][5] = 1;
        }
        round.player = onFloor(4.15); // in a one-cell pit, open above
        round.flow = { kind: 'drop', piece: vertI(4, 11), plan: { kind: I, rot: 1, col: 4, row: 16 } };
        for (let i = 0; i < 3; i++) round.step(DT, NONE);
        // the mino's lowest cell is now inside the pit's rows (15 and below), above the body, still falling
        expect(round.flow.kind === 'drop' && round.flow.piece.y + 3).toBeGreaterThan(15);
        expect(round.status).toBe('playing');
        expect(round.crumble.sealedFor).toBe(0);
        expect(round.crumble.target).toBeNull();
    });
});
