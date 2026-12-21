// The rules of one run: state, moves, line clears, undo and the outcome of a tap.
import { PARAMS } from '../params';
import { topUpFixed } from './fixed';
import { canPush, colFull, DIR_LIST, DIRS, emptyGrid, inBounds, isLump, isMovable, LINK_DELTA, pushUnit, growGrid, rowFull } from './grid';
import { findPath } from './path';
import { minClearMoves } from './solve';
import { generateBlocks } from './spawn';
import {
    EMPTY, FIXED,
    type Deps, type Dir, type GrowStage, type LineRef, type MoveResult, type Pt, type Snapshot, type State, type TapOutcome,
} from './types';

/** The last growth stage a line count has reached, or undefined before the first. */
export const growStageAt = (score: number, stages: readonly GrowStage[]): GrowStage | undefined =>
    stages.filter((st) => st.lines <= score).pop();

/** Initial board: character at the bottom centre, fixed blocks topped up, one generation. */
export function createState(deps: Deps): State {
    const state: State = {
        grid: emptyGrid(),
        px: PARAMS.playerStartX,
        py: PARAMS.playerStartY,
        moves: PARAMS.startMoves,
        score: 0,
        over: false,
        history: [],
        spent: 0,
        shortest: null,
        bonusCount: 0,
    };
    topUpFixed(state, deps.rng);
    generateBlocks(state, deps.rng, [], deps.now, [], deps.lumpRate);
    state.shortest = measureShortest(state);
    return state;
}

/** Fewest moves to clear the board as it is now, or null when the search finds none within its limits. */
export const measureShortest = (state: State): number | null =>
    minClearMoves(state.grid, state.px, state.py, PARAMS.maxMoves);

/** The shortest-clear bonus: a board that could be measured, cleared in no more moves than its shortest. */
export const earnsShortestBonus = (spent: number, shortest: number | null): boolean =>
    shortest !== null && spent <= shortest;

const snapshot = (state: State): Snapshot => ({
    grid: state.grid.map((row) => row.slice()),
    px: state.px,
    py: state.py,
});

/** Moves one cell (pushing a movable block or lump when it is in the way). Blocked moves change nothing. */
export function move(state: State, dir: Dir, deps: Deps): MoveResult {
    const res: MoveResult = {
        moved: false, pushed: false, clearedRows: [], clearedCols: [], cleared: [], pruned: [], spawned: [], relocated: [], recovered: 0, bonus: false,
    };
    if (state.over) return res;
    const { grid } = state;
    const d = DIRS[dir];
    const nx = state.px + d.x;
    const ny = state.py + d.y;
    if (!inBounds(grid, nx, ny) || grid[ny][nx] === FIXED) return res;

    const pushing = isMovable(grid[ny][nx]);
    if (pushing && !canPush(grid, nx, ny, d)) return res;

    const before = snapshot(state);
    let dests: Pt[] = [];
    if (pushing) {
        dests = pushUnit(grid, nx, ny, d);
        res.pushed = true;
    }
    state.px = nx;
    state.py = ny;
    state.moves -= 1;
    state.spent += 1;
    res.moved = true;

    if (dests.some((c) => rowFull(grid, c.y) || colFull(grid, c.x))) {
        clearLines(state, dests, res, deps);
    } else {
        state.history.push(before);
        if (state.history.length > (deps.maxUndo ?? PARAMS.maxUndo)) state.history.shift();
    }
    if (state.moves <= 0) state.over = true;
    return res;
}

/**
 * Clears the completed rows/columns through the cells a push moved into, then refills: fixed top-up, then
 * new movable blocks. A lump with a cell in a cleared line vanishes whole (its other cell too).
 */
function clearLines(state: State, dests: Pt[], res: MoveResult, deps: Deps): void {
    const { grid } = state;
    dests.forEach((c) => {
        if (rowFull(grid, c.y) && !res.clearedRows.includes(c.y)) res.clearedRows.push(c.y);
        if (colFull(grid, c.x) && !res.clearedCols.includes(c.x)) res.clearedCols.push(c.x);
    });
    const wipe = (x: number, y: number) => {
        const kind = grid[y][x];
        if (kind === EMPTY) return;
        res.cleared.push({ x, y, kind });
        grid[y][x] = EMPTY;
        const link = isLump(kind) ? LINK_DELTA[kind] : undefined;
        if (link) wipe(x + link.x, y + link.y);
    };
    res.clearedRows.forEach((y) => grid[y].forEach((_, x) => wipe(x, y)));
    res.clearedCols.forEach((x) => grid.forEach((_, y) => wipe(x, y)));

    const lines = res.clearedRows.length + res.clearedCols.length;
    state.score += lines;
    // the board grows in stages, at the first clear that reaches a stage's line count (docs/spec/board-expansion.md)
    const stage = growStageAt(state.score, deps.growStages ?? PARAMS.growStages);
    if (stage && (grid[0].length < stage.cols || grid.length < stage.rows)) growGrid(grid, stage.cols, stage.rows);
    const movesBefore = state.moves;
    res.bonus = earnsShortestBonus(state.spent, state.shortest);
    if (res.bonus) state.bonusCount += 1;
    const gain = PARAMS.movesPerLine * lines + (res.bonus ? PARAMS.shortestBonus : 0);
    state.moves = Math.min(PARAMS.maxMoves, state.moves + gain);
    res.recovered = state.moves - movesBefore;
    state.history = [];

    const avoid: LineRef[] = [
        ...res.clearedRows.map((index) => ({ horizontal: true, index })),
        ...res.clearedCols.map((index) => ({ horizontal: false, index })),
    ];
    res.spawned.push(...topUpFixed(state, deps.rng));
    const spawn = generateBlocks(state, deps.rng, avoid, deps.now, res.spawned, deps.lumpRate);
    res.spawned.push(...spawn.added);
    res.pruned.push(...spawn.removed);
    res.relocated.push(...spawn.relocated);
    state.spent = 0;
    state.shortest = measureShortest(state);
    // a block of this top-up that the generation moved away again appears only at its final cell
    res.spawned = res.spawned.filter((p) => grid[p.y][p.x] === p.kind);
}

/** Whether Undo can do anything: there is a step to go back and the run is not over. */
export const canUndo = (state: State): boolean => !state.over && state.history.length > 0;

/** Goes back one move. Returns false when there is nothing to undo (or the run is over). */
export function undo(state: State): boolean {
    if (!canUndo(state)) return false;
    const snap = state.history.pop();
    if (!snap) return false;
    state.grid = snap.grid;
    state.px = snap.px;
    state.py = snap.py;
    // gives back the 1 that move cost; what a hint paid in between (docs/spec/hint.md) stays paid
    state.moves += 1;
    return true;
}

/** What a tap on board cell (x, y) does (the cell is known to be on the board). */
export function tapOutcome(state: State, x: number, y: number): TapOutcome {
    if (x === state.px && y === state.py) return { kind: 'none' };
    const cell = state.grid[y][x];
    if (cell === EMPTY) {
        const path = findPath(state.grid, state.px, state.py, x, y);
        return path ? { kind: 'walk', path } : { kind: 'fail' };
    }
    if (isMovable(cell)) {
        const dir = DIR_LIST.find((d) => state.px + DIRS[d].x === x && state.py + DIRS[d].y === y);
        if (dir && canPush(state.grid, x, y, DIRS[dir])) return { kind: 'push', dir };
    }
    return { kind: 'fail' };
}
