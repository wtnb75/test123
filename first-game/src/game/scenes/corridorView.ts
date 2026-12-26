import * as Phaser from 'phaser';
import { BOARD_AREA_SIDE, BOARD_AREA_TOP } from '../core/boardFit';
import { GLYPH_OUTLINE_COLOR, scaledDimension, scaledFont } from '../core/cellAppearance';
import { CORRIDOR_GLYPH, advanceCorridor, corridorCellAt, corridorReach, corridorState } from '../core/corridor';
import type { DoorRoute } from '../core/floor';
import type { FloorMap } from '../core/floorLayout';
import type { Position, Stage } from '../core/types';
import type { BoardView } from './boardView';

const BOARD_ORIGIN_X = BOARD_AREA_SIDE;
const BOARD_ORIGIN_Y = BOARD_AREA_TOP;
/** The corridor's "#" marks sit above the board layers and under the player's highlight (depth 5). */
const CORRIDOR_MARK_DEPTH = 3;

export type CorridorWalkContext = {
    layout: FloorMap;
    cell: number;
    roomIndex: number;
    stage: Stage;
    view: BoardView;
    /** Puts the camera's centre on a world point (the glide along the corridor). */
    centerOn: (px: number, py: number) => void;
};

/**
 * Draws the walk through a corridor (docs/spec/rooms-and-floors.md): the "#" marks of each corridor once it is
 * first walked, the player's highlight and mark on the cell reached, and the camera gliding along the cells.
 * The route, the time and which cell was drawn last live here; `core/corridor` decides where the walk is.
 */
export class CorridorView
{
    private readonly scene: Phaser.Scene;
    /** The "#" marks of each corridor (made at the first walk through it), the time walked and which way. */
    private marks: Array<Phaser.GameObjects.Text[] | undefined> = [];
    /** The walk in progress: which corridor, which way and which door of the room it started from. */
    private route: DoorRoute & { doorIndex: number } = { corridor: 0, forward: true, to: 1, toDoor: 0, doorIndex: 0 };
    private elapsed = 0;
    /** The cell of the walk the player is drawn on (`-1`: none yet), so an unchanged cell is not drawn again. */
    private drawn = -1;
    /** True when the walk goes from room A to room B (first cell to last), false on the way back. */
    private forward = true;

    constructor (scene: Phaser.Scene)
    {
        this.scene = scene;
    }

    /** The time walked so far (ms). */
    get elapsedMs (): number
    {
        return this.elapsed;
    }

    /** Which door of the room the walk started from. */
    get doorIndex (): number
    {
        return this.route.doorIndex;
    }

    /** Starts the walk of `route`: makes the corridor's marks the first time, puts the player on the first cell and follows it. */
    start (route: DoorRoute & { doorIndex: number }, ctx: CorridorWalkContext): void
    {
        this.route = { ...route };
        this.forward = this.route.forward;
        this.elapsed = 0;
        this.drawn = -1;
        const walked = this.route.corridor;
        if (!this.marks[walked]) {
            const marks: Phaser.GameObjects.Text[] = [];
            this.marks[walked] = marks;
            for (const cell of ctx.layout.corridors[walked]) {
                marks.push(
                    this.scene.add.text(
                        BOARD_ORIGIN_X + cell.x * ctx.cell + ctx.cell / 2,
                        BOARD_ORIGIN_Y + cell.y * ctx.cell + ctx.cell / 2,
                        '#',
                        this.markStyle(ctx.cell)
                    ).setOrigin(0.5).setDepth(CORRIDOR_MARK_DEPTH)
                );
            }
        }
        this.placePlayer(0, ctx);
        this.follow(0, ctx);
    }

    /** The cell size changed: every corridor's "#" and, while walking, the drawn cell are placed at the new size. */
    relayout (ctx: CorridorWalkContext, walking: boolean): void
    {
        const style = this.markStyle(ctx.cell);
        this.marks.forEach((marks, corridor) => {
            marks?.forEach((mark, i) => {
                const at = ctx.layout.corridors[corridor][i];
                mark
                    .setPosition(BOARD_ORIGIN_X + at.x * ctx.cell + ctx.cell / 2, BOARD_ORIGIN_Y + at.y * ctx.cell + ctx.cell / 2)
                    .setFontSize(style.fontSize as number)
                    .setStroke(GLYPH_OUTLINE_COLOR, style.strokeThickness as number);
            });
        });
        if (walking) {
            this.drawn = -1;
            const state = corridorState(this.elapsed, this.cells(ctx.layout).length);
            this.placePlayer(state.index, ctx);
        }
    }

    /** Advances the walk's clock; true when the walk is over (then the player stays unmoved until the room is entered). */
    advance (delta: number, ctx: CorridorWalkContext): boolean
    {
        this.elapsed = advanceCorridor(this.elapsed, delta);
        const state = corridorState(this.elapsed, this.cells(ctx.layout).length);
        if (state.done) {
            return true;
        }
        this.placePlayer(state.index, ctx);
        this.follow(this.elapsed, ctx);
        return false;
    }

    /** The camera glides along the corridor: its centre is on the point the walk has reached between two cells. */
    follow (elapsedMs: number, ctx: CorridorWalkContext): void
    {
        const { index, fraction } = corridorReach(elapsedMs, this.cells(ctx.layout).length);
        const from = this.pointPx(index, ctx);
        const to = this.pointPx(index + 1, ctx);
        ctx.centerOn(from.x + (to.x - from.x) * fraction, from.y + (to.y - from.y) * fraction);
    }

    /** The corridor cell the player is drawn on, on the floor's grid; undefined before the first cell is placed. */
    floorCell (layout: FloorMap): Position | undefined
    {
        if (this.drawn < 0) {
            return undefined;
        }
        return corridorCellAt(this.cells(layout), this.drawn, this.forward);
    }

    /** Whether corridor `corridor` has been walked (its marks exist). */
    walked (corridor: number): boolean
    {
        return this.marks[corridor] !== undefined;
    }

    /** Drops a corridor walk in progress and the marks (a new floor starts, or the Scene ends). */
    cancel (): void
    {
        for (const marks of this.marks) {
            for (const mark of marks ?? []) {
                mark.destroy();
            }
        }
        this.marks = [];
        this.elapsed = 0;
    }

    /** The cells of the corridor being walked, on the floor's grid. */
    private cells (layout: FloorMap): Position[]
    {
        return layout.corridors[this.route.corridor];
    }

    /** The world position (px) of the centre of the `index`-th cell of the walk. */
    private pointPx (index: number, ctx: CorridorWalkContext): Position
    {
        const cell = corridorCellAt(this.cells(ctx.layout), index, this.forward);
        return { x: BOARD_ORIGIN_X + cell.x * ctx.cell + ctx.cell / 2, y: BOARD_ORIGIN_Y + cell.y * ctx.cell + ctx.cell / 2 };
    }

    /** The highlight and the mark on the `index`-th cell of the walk (room A to B: first to last; back: last to first). */
    private placePlayer (index: number, ctx: CorridorWalkContext): void
    {
        if (index === this.drawn) {
            return;
        }
        this.drawn = index;
        const cell = corridorCellAt(this.cells(ctx.layout), index, this.forward);
        const origin = ctx.layout.roomOrigin[ctx.roomIndex];
        ctx.view.updatePlayer({ ...ctx.stage, player: { x: cell.x - origin.x, y: cell.y - origin.y } });
    }

    /** The style of a corridor's "#" at the given cell size. */
    private markStyle (cell: number): Phaser.Types.GameObjects.Text.TextStyle
    {
        return {
            fontFamily: 'monospace',
            fontSize: scaledFont(CORRIDOR_GLYPH.size, cell),
            fontStyle: 'bold',
            color: CORRIDOR_GLYPH.color,
            stroke: GLYPH_OUTLINE_COLOR,
            strokeThickness: scaledDimension(CORRIDOR_GLYPH.stroke, cell)
        };
    }
}
