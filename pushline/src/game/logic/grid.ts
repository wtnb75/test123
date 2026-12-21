import { PARAMS } from '../params';
import { EMPTY, LINK_DOWN, MOVABLE, LINK_LEFT, LINK_RIGHT, LINK_UP, type Cell, type Dir, type Grid, type Pt, type Rng } from './types';

export const DIRS: Record<Dir, Pt> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
};

export const DIR_LIST: Dir[] = ['up', 'down', 'left', 'right'];

export const key = (x: number, y: number): string => `${x},${y}`;

export const emptyGrid = (cols = PARAMS.cols, rows = PARAMS.rows): Grid =>
    Array.from({ length: rows }, () => Array<Cell>(cols).fill(EMPTY));

export const cloneGrid = (grid: Grid): Grid => grid.map((row) => row.slice());

/** Adds empty columns on the right and empty rows at the bottom, in place, up to `cols` x `rows` (the grown board; the existing rows keep their identity). */
export function growGrid(grid: Grid, cols: number, rows: number): void {
    grid.forEach((row) => {
        while (row.length < cols) row.push(EMPTY);
    });
    while (grid.length < rows) grid.push(Array<Cell>(cols).fill(EMPTY));
}

export const inBounds = (grid: Grid, x: number, y: number): boolean =>
    y >= 0 && y < grid.length && x >= 0 && x < grid[0].length;

export const pick = <T>(items: T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

export const countKind = (grid: Grid, kind: Cell): number =>
    grid.reduce((n, row) => n + row.filter((c) => c === kind).length, 0);

/** The cell kinds as ASCII (index = Cell): `.` empty, `o` single, `x` fixed, `v ^ > <` the lump cells whose partner is up / down / left / right. */
export const CELL_CHARS = '.oxv^><';

/** Whether a cell holds a movable block: a single one or one cell of a lump. */
export const isMovable = (c: Cell): boolean => c === MOVABLE || c >= LINK_UP;

/** Whether a cell is one cell of a lump. */
export const isLump = (c: Cell): boolean => c >= LINK_UP;

/** Where the other cell of a lump lies, seen from a lump cell. */
export const LINK_DELTA: Partial<Record<Cell, Pt>> = {
    [LINK_UP]: { x: 0, y: -1 },
    [LINK_DOWN]: { x: 0, y: 1 },
    [LINK_LEFT]: { x: -1, y: 0 },
    [LINK_RIGHT]: { x: 1, y: 0 },
};

/** The link kind of a lump cell whose other cell is at `to` (a neighbour of `from`). */
export const linkToward = (from: Pt, to: Pt): Cell =>
    to.y < from.y ? LINK_UP : to.y > from.y ? LINK_DOWN : to.x < from.x ? LINK_LEFT : LINK_RIGHT;

/** The cells of the movable unit at (x, y): the block itself, or both cells of its lump. */
export function unitAt(grid: Grid, x: number, y: number): Pt[] {
    const d = LINK_DELTA[grid[y][x]];
    return d ? [{ x, y }, { x: x + d.x, y: y + d.y }] : [{ x, y }];
}

/** Whether the unit at (x, y) can move one cell along `d`: each cell's target is on the board and empty or its own. */
export function canPush(grid: Grid, x: number, y: number, d: Pt): boolean {
    const cells = unitAt(grid, x, y);
    return cells.every((q) => {
        const tx = q.x + d.x;
        const ty = q.y + d.y;
        return inBounds(grid, tx, ty) && (grid[ty][tx] === EMPTY || cells.some((c) => c.x === tx && c.y === ty));
    });
}

/** Moves the unit at (x, y) one cell along `d` (`canPush` must hold); returns the cells it now occupies. */
export function pushUnit(grid: Grid, x: number, y: number, d: Pt): Pt[] {
    const cells = unitAt(grid, x, y);
    const kinds = cells.map((q) => grid[q.y][q.x]);
    cells.forEach((q) => { grid[q.y][q.x] = EMPTY; });
    return cells.map((q, i) => {
        const to = { x: q.x + d.x, y: q.y + d.y };
        grid[to.y][to.x] = kinds[i];
        return to;
    });
}

/** The line a push into `cells` completed (the row wins over a column), or null. */
export function completedLine(grid: Grid, cells: Pt[]): { horizontal: boolean; index: number } | null {
    for (const c of cells) if (rowFull(grid, c.y)) return { horizontal: true, index: c.y };
    for (const c of cells) if (colFull(grid, c.x)) return { horizontal: false, index: c.x };
    return null;
}

export const rowFull = (grid: Grid, y: number): boolean => grid[y].every((c) => c !== EMPTY);

export const colFull = (grid: Grid, x: number): boolean => grid.every((row) => row[x] !== EMPTY);

/** Any row or column completely filled (the player's cell is empty, so it never counts as filled). */
export const fullLineExists = (grid: Grid): boolean =>
    grid.some((_, y) => rowFull(grid, y)) || grid[0].some((_, x) => colFull(grid, x));

/** Cells ("x,y") reachable from (px, py) over empty cells only. */
export function reachableFrom(grid: Grid, px: number, py: number): Set<string> {
    const seen = new Set<string>([key(px, py)]);
    const queue: Pt[] = [{ x: px, y: py }];
    for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        for (const dir of DIR_LIST) {
            const nx = cur.x + DIRS[dir].x;
            const ny = cur.y + DIRS[dir].y;
            if (inBounds(grid, nx, ny) && grid[ny][nx] === EMPTY && !seen.has(key(nx, ny))) {
                seen.add(key(nx, ny));
                queue.push({ x: nx, y: ny });
            }
        }
    }
    return seen;
}
