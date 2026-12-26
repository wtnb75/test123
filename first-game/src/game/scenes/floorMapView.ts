import * as Phaser from 'phaser';
import { advanceCorridor } from '../core/corridor';
import type { FloorGraph } from '../core/floorGraph';
import type { FloorMap } from '../core/floorLayout';
import { mapAlpha, mapShapes, mapView, type MapView } from '../core/mapOverlay';
import type { Position, Stage } from '../core/types';

/** The floor map sits above the "@" mark (depth 6) and under the HUD band (7); its "?" and stairs signs just over it. */
const MAP_DEPTH = 6.2;
const MAP_TEXT_DEPTH = 6.3;
/** The player's dot is the front-most part of the map (over the signs). */
const MAP_DOT_DEPTH = 6.4;
const MAP_COLORS = {
    panel: 0x0a1f2f,
    panelAlpha: 0.88,
    room: 0x1f3b57,
    roomCurrent: 0x2f6fa3,
    outline: 0x6f8197,
    corridor: 0xa4b0be,
    door: 0x74b9ff,
    line: 0xffd166,
    player: 0xffffff,
    up: '#7bed9f',
    down: '#ffa502',
    question: '#ffd166'
} as const;

export type FloorMapFrame = {
    layout: FloorMap;
    /** Which rooms the player has entered and which corridors they have started to walk. */
    entered: readonly boolean[];
    walked: readonly boolean[];
    /** The room the player is in (the one left, during a walk) and the player's cell on the floor's grid. */
    current: number;
    player: Position;
    cameraWidth: number;
    cameraHeight: number;
    bandHeight: number;
};

/**
 * Draws the floor map (docs/spec/floor-map.md): the rooms and corridors walked so far, the doors, the stairs and
 * the player's dot, fading after the map is shown. The pure parts are in `core/mapOverlay`; this class keeps the
 * map's time, its objects and what was drawn last.
 */
export class FloorMapView
{
    private readonly scene: Phaser.Scene;
    private readonly graphics: Phaser.GameObjects.Graphics;
    private readonly dotGraphics: Phaser.GameObjects.Graphics;
    private texts: Phaser.GameObjects.Text[] = [];
    private elapsed: number | null = null;
    /** True for the update of the frame the map was shown in: that frame's delta is not counted. */
    private skipDelta = false;
    private place?: MapView;
    /** `''`: the map has to be drawn again; otherwise what it was last drawn with is in `stamp`. */
    private key = '';
    private stamp = { progress: -1, room: -1, x: -1, y: -1 };
    private rooms: Stage[] = [];
    private graph: FloorGraph = { startRoom: 0, corridors: [] };

    constructor (scene: Phaser.Scene)
    {
        this.scene = scene;
        this.graphics = scene.add.graphics().setScrollFactor(0).setDepth(MAP_DEPTH).setVisible(false);
        this.dotGraphics = scene.add.graphics().setScrollFactor(0).setDepth(MAP_DOT_DEPTH).setVisible(false);
    }

    /** The rooms of the floor the map shows (also read by the camera fit). */
    get floorRooms (): readonly Stage[]
    {
        return this.rooms;
    }

    /** True while the map is up (from `show` until it has faded out and `hide` clears it); false before it is first shown. */
    get shown (): boolean
    {
        return this.elapsed !== null;
    }

    /** The map's opacity for the QA view: 0 while hidden. */
    get alpha (): number | null
    {
        return this.elapsed === null ? 0 : mapAlpha(this.elapsed);
    }

    setFloor (rooms: Stage[], graph: FloorGraph): void
    {
        this.rooms = rooms;
        this.graph = graph;
    }

    /** Starts the map's clock from the beginning (the frame it was shown in is not counted). */
    show (): void
    {
        this.elapsed = 0;
        this.skipDelta = true;
        this.place = undefined;
        this.key = '';
    }

    hide (): void
    {
        this.elapsed = null;
        this.skipDelta = false;
        this.place = undefined;
        this.key = '';
        this.graphics.clear().setVisible(false);
        this.dotGraphics.clear().setVisible(false);
        for (const text of this.texts) {
            text.setVisible(false);
        }
    }

    /** The screen size changed: place the map again on the next draw. */
    invalidatePlace (): void
    {
        this.place = undefined;
        this.key = '';
    }

    /**
     * Counts the map's time (the frame it was shown in is not counted). Like a corridor walk, one frame counts at
     * most `CORRIDOR_MAX_FRAME_MS` (spec "時間と状態"), so a long frame (a tab coming back) does not eat the display time.
     */
    advance (delta: number): void
    {
        if (this.elapsed === null) {
            return;
        }
        if (this.skipDelta) {
            this.skipDelta = false;
        } else {
            this.elapsed = advanceCorridor(this.elapsed, delta);
        }
    }

    /** The floor map as it stands: redrawn when what it shows changes, and its opacity follows the time. */
    draw (frame: FloorMapFrame): void
    {
        if (this.elapsed === null) {
            return;
        }
        const alpha = mapAlpha(this.elapsed);
        if (alpha === null) {
            this.hide();
            return;
        }
        const layout = frame.layout;
        if (!this.place) {
            this.place = mapView(layout.cols, layout.rows, frame.cameraWidth, frame.cameraHeight, frame.bandHeight);
        }
        const current = frame.current;
        const px = frame.player.x;
        const py = frame.player.y;
        this.graphics.setVisible(true).setAlpha(alpha);
        this.dotGraphics.setVisible(true).setAlpha(alpha);
        for (const text of this.texts) {
            text.setAlpha(alpha);
        }
        // Redrawn only when what it shows changed (numbers only here: this runs every frame while the map is up).
        const progress = this.progress(frame.entered, frame.walked);
        if (
            this.key !== '' &&
            progress === this.stamp.progress &&
            current === this.stamp.room &&
            px === this.stamp.x &&
            py === this.stamp.y
        ) {
            return;
        }
        this.key = 'drawn';
        this.stamp = { progress, room: current, x: px, y: py };
        const walkedCell = { x: px, y: py };
        const shapes = mapShapes({
            roomOrigin: layout.roomOrigin,
            corridors: layout.corridors,
            rooms: this.rooms,
            graph: this.graph,
            entered: frame.entered,
            walked: frame.walked,
            current,
            player: walkedCell,
            view: this.place
        });
        const area = this.place.area;
        const g = this.graphics;
        g.clear();
        g.fillStyle(MAP_COLORS.panel, MAP_COLORS.panelAlpha);
        g.fillRect(area.left, area.top, area.width, area.height);
        for (const room of shapes.rooms) {
            g.fillStyle(room.current ? MAP_COLORS.roomCurrent : MAP_COLORS.room, 1);
            g.fillRect(room.x, room.y, room.width, room.height);
            g.lineStyle(room.current ? 2 : 1, room.current ? MAP_COLORS.door : MAP_COLORS.outline, 1);
            g.strokeRect(room.x, room.y, room.width, room.height);
        }
        g.fillStyle(MAP_COLORS.corridor, 1);
        for (const cell of shapes.corridors) {
            g.fillRect(cell.x, cell.y, cell.size, cell.size);
        }
        for (const stub of shapes.stubs) {
            g.lineStyle(stub.thickness, MAP_COLORS.line, 1);
            g.lineBetween(stub.x1, stub.y1, stub.x2, stub.y2);
        }
        g.fillStyle(MAP_COLORS.door, 1);
        for (const door of shapes.doors) {
            g.fillRect(door.x, door.y, door.size, door.size);
        }
        const dot = this.dotGraphics;
        dot.clear();
        dot.fillStyle(MAP_COLORS.player, 1);
        dot.fillCircle(shapes.player.x, shapes.player.y, shapes.player.size / 2);

        // The signs (the stairs and the "?" of each unwalked door): a small pool of Text objects, reused.
        const signs = [
            ...shapes.stairs.map((s) => ({
                x: s.x, y: s.y, text: s.glyph, color: s.glyph === '▲' ? MAP_COLORS.up : MAP_COLORS.down
            })),
            ...shapes.stubs.map((s) => ({ x: s.qx, y: s.qy, text: '?', color: MAP_COLORS.question }))
        ];
        while (this.texts.length < signs.length) {
            this.texts.push(
                this.scene.add.text(0, 0, '', {
                    fontFamily: 'monospace',
                    fontSize: 11,
                    fontStyle: 'bold',
                    stroke: '#0b1220',
                    strokeThickness: 3
                }).setOrigin(0.5).setScrollFactor(0).setDepth(MAP_TEXT_DEPTH)
            );
        }
        this.texts.forEach((text, i) => {
            const sign = signs[i];
            if (!sign) {
                text.setVisible(false);
                return;
            }
            text.setText(sign.text).setColor(sign.color).setPosition(sign.x, sign.y).setAlpha(alpha).setVisible(true);
        });
    }

    /** How many rooms the player has entered and how many corridors they have started to walk (they only grow). */
    private progress (entered: readonly boolean[], walked: readonly boolean[]): number
    {
        let count = 0;
        for (const value of entered) {
            count += value ? 1 : 0;
        }
        for (const value of walked) {
            count += value ? 1000 : 0;
        }
        return count;
    }
}
