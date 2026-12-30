// The easy-board floor and the relocation of fixed blocks (docs/spec/board-generation.md "easy-board floor",
// "fixed-block relocation"). Pure functions over a grid; the generator in spawn.ts decides when to use them.
import { PARAMS } from '../params';
import { cloneGrid, DIR_LIST, DIRS, fullLineExists, inBounds, isMovable, key, pick, reachableFrom, unitAt } from './grid';
import { EMPTY, FIXED, type Grid, type Pt, type Relocation, type Rng } from './types';

/** (A) The fewest moves a board may need to clear a line, for a given target. */
export const floorMoves = (target: number): number => Math.max(PARAMS.floorMin, target - PARAMS.floorGap);

/**
 * Whether pushing `unit` alone (a single block, or both cells of a lump; every other block is a wall; the
 * character only walks) can complete a line. A line is complete the way the rules say: only the row and the
 * column through the cells the unit was pushed into count, other blocks are filled cells, and the
 * character's cell is empty. `unit[0]` is the anchor (the cell the search tracks); the others follow it.
 */
function clearsAlone(grid: Grid, px: number, py: number, unit: Pt[]): boolean {
    const rows = grid.length;
    const cols = grid[0].length;
    const cells = rows * cols;
    const offsets = unit.map((c) => ({ x: c.x - unit[0].x, y: c.y - unit[0].y }));
    const enc = (x: number, y: number, ax: number, ay: number) => (y * cols + x) * cells + ay * cols + ax;
    // a wall: any block that is not part of the unit (the unit's own start cells count as empty)
    const wall = (x: number, y: number) => grid[y][x] !== EMPTY && !unit.some((c) => c.x === x && c.y === y);
    const onUnit = (x: number, y: number, ax: number, ay: number) =>
        offsets.some((o) => ax + o.x === x && ay + o.y === y);
    const completes = (ax: number, ay: number): boolean => {
        const filled = (x: number, y: number) => wall(x, y) || onUnit(x, y, ax, ay);
        return offsets.some((o) => {
            const tx = ax + o.x;
            const ty = ay + o.y;
            let row = true;
            for (let x = 0; x < cols && row; x++) row = filled(x, ty);
            let col = true;
            for (let y = 0; y < rows && col; y++) col = filled(tx, y);
            return row || col;
        });
    };

    const seen = new Uint8Array(cells * cells);
    const queue: number[] = [enc(px, py, unit[0].x, unit[0].y)];
    seen[queue[0]] = 1;
    for (let head = 0; head < queue.length; head++) {
        const st = queue[head];
        const pos = Math.floor(st / cells);
        const at = st % cells;
        const x = pos % cols;
        const y = Math.floor(pos / cols);
        const ax = at % cols;
        const ay = Math.floor(at / cols);
        for (const dir of DIR_LIST) {
            const nx = x + DIRS[dir].x;
            const ny = y + DIRS[dir].y;
            if (!inBounds(grid, nx, ny)) continue;
            let next: number;
            if (onUnit(nx, ny, ax, ay)) {
                const tax = ax + DIRS[dir].x;
                const tay = ay + DIRS[dir].y;
                const fits = offsets.every((o) => {
                    const tx = tax + o.x;
                    const ty = tay + o.y;
                    return inBounds(grid, tx, ty) && !wall(tx, ty);
                });
                if (!fits) continue;
                if (completes(tax, tay)) return true;
                next = enc(nx, ny, tax, tay);
            } else if (!wall(nx, ny)) {
                next = enc(nx, ny, ax, ay);
            } else {
                continue;
            }
            if (!seen[next]) {
                seen[next] = 1;
                queue.push(next);
            }
        }
    }
    return false;
}

/** (B) True when some single movable unit (a block or a lump) clears a line on its own (the board is "too easy"). */
export function hasSingleBlockClear(grid: Grid, px: number, py: number): boolean {
    for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[0].length; x++) {
            if (!isMovable(grid[y][x])) continue;
            const unit = unitAt(grid, x, y);
            // a lump is tried once, from its first cell in reading order
            if (unit.length === 2 && (unit[1].y < y || (unit[1].y === y && unit[1].x < x))) continue;
            if (clearsAlone(grid, px, py, unit)) return true;
        }
    }
    return false;
}

export interface Relocated {
    grid: Grid;
    moves: Relocation[];
}

/**
 * Moves up to `PARAMS.relocateCount` fixed blocks to other empty cells, one at a time, each judged on the
 * board as it is then. A block that already moved (`moved`: its current cell) is left alone and the cells
 * moved from (`vacated`, plus the ones vacated here) are never a destination. A destination must not cut
 * the character off from any cell reachable before (the two cells involved aside) and must not complete a
 * line. Returns null when nothing could be moved.
 */
export function relocateFixed(
    grid: Grid,
    px: number,
    py: number,
    rng: Rng,
    moved: ReadonlySet<string>,
    vacated: ReadonlySet<string>,
): Relocated | null {
    const g = cloneGrid(grid);
    const banned = new Set(vacated);
    const moves: Relocation[] = [];

    const blocks: Pt[] = [];
    g.forEach((row, y) => row.forEach((cell, x) => {
        if (cell === FIXED && !moved.has(key(x, y))) blocks.push({ x, y });
    }));
    for (let i = blocks.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    }

    for (const from of blocks) {
        if (moves.length >= PARAMS.relocateCount) break;
        const before = reachableFrom(g, px, py);
        const fromKey = key(from.x, from.y);
        const targets: Pt[] = [];
        g[from.y][from.x] = EMPTY;
        g.forEach((row, y) => row.forEach((cell, x) => {
            const k = key(x, y);
            if (cell !== EMPTY || (x === px && y === py) || k === fromKey || banned.has(k)) return;
            g[y][x] = FIXED;
            let ok = !fullLineExists(g);
            if (ok) {
                const after = reachableFrom(g, px, py);
                for (const r of before) {
                    if (r !== fromKey && r !== k && !after.has(r)) {
                        ok = false;
                        break;
                    }
                }
            }
            g[y][x] = EMPTY;
            if (ok) targets.push({ x, y });
        }));
        if (targets.length === 0) {
            g[from.y][from.x] = FIXED;
            continue;
        }
        const to = pick(targets, rng);
        g[to.y][to.x] = FIXED;
        banned.add(fromKey);
        moves.push({ from, to });
    }
    return moves.length > 0 ? { grid: g, moves } : null;
}
