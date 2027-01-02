// Pure logic of the Title screen (docs/spec/title.md, docs/spec/title-demo.md): which keys start the game and where
// things go.
import type { Position } from './types';

export type TitleLayout = {
  /** Horizontal centre of the name and the button (rounded px). */
  centerX: number;
  /** Vertical centres (rounded px). */
  nameY: number;
  buttonY: number;
  /** Font size of the game name (px). */
  fontSize: number;
  buttonWidth: number;
  buttonHeight: number;
};

/** Space above the name and below the button. */
export const TITLE_MARGIN = 16;
export const TITLE_FONT_MIN = 24;
export const TITLE_FONT_MAX = 48;
export const TITLE_BUTTON_MAX_WIDTH = 200;
/** Space kept on the left and on the right of a narrow button. */
export const TITLE_BUTTON_SIDE_MARGIN = 16;
export const TITLE_BUTTON_HEIGHT = 64;

/** Font size of the game name: follows the width (15 letters must fit). */
export const titleFontSize = (width: number): number =>
  Math.min(TITLE_FONT_MAX, Math.max(TITLE_FONT_MIN, Math.floor(width / 10)));

/** Layout for a canvas of `width` x `height` px. */
export const titleLayout = (width: number, height: number): TitleLayout => {
  const fontSize = titleFontSize(width);
  return {
    centerX: Math.round(width / 2),
    nameY: Math.round(TITLE_MARGIN + fontSize / 2),
    buttonY: Math.round(height - TITLE_MARGIN - TITLE_BUTTON_HEIGHT / 2),
    fontSize,
    buttonWidth: Math.max(0, Math.min(TITLE_BUTTON_MAX_WIDTH, width - TITLE_BUTTON_SIDE_MARGIN * 2)),
    buttonHeight: TITLE_BUTTON_HEIGHT
  };
};

/** The pad settings button (docs/spec/title.md): its size in px (a tap target of at least 44 px in both sides). */
export const TITLE_SETTINGS_WIDTH = 72;
export const TITLE_SETTINGS_HEIGHT = 44;

export type TitleSettingsLayout = { centerX: number; centerY: number; width: number; height: number };

/** Where the pad settings button goes: the right end of the row under the name (the demo starts below that row). */
export const titleSettingsLayout = (width: number): TitleSettingsLayout => {
  const top = TITLE_MARGIN + titleFontSize(width) + DEMO_GAP;
  return {
    centerX: Math.round(width - TITLE_MARGIN - TITLE_SETTINGS_WIDTH / 2),
    centerY: Math.round(top + TITLE_SETTINGS_HEIGHT / 2),
    width: TITLE_SETTINGS_WIDTH,
    height: TITLE_SETTINGS_HEIGHT
  };
};

/** Where the two figures of the pad toggle sit inside the settings button: the pad at the left, the eye at the right. */
export type PadToggleIconLayout = {
  pad: { x: number; y: number; radius: number };
  eye: { x: number; y: number; rx: number; ry: number };
};

export const padToggleIconLayout = (width: number): PadToggleIconLayout => {
  const l = titleSettingsLayout(width);
  return {
    pad: { x: l.centerX - 14, y: l.centerY, radius: 10 },
    eye: { x: l.centerX + 14, y: l.centerY, rx: 10, ry: 6 }
  };
};

/** The size of one cell in `Game` (px). The demo scales every dimension of the board by `cell / REFERENCE_CELL`. */
export const REFERENCE_CELL = 30;
/** Biggest cell of the demo board (the size `Game` draws). */
export const DEMO_CELL_MAX = REFERENCE_CELL;
/** Smallest cell the demo is shown at. */
export const DEMO_MIN_CELL = 10;
/** Space between the name / the button and the demo area. */
export const DEMO_GAP = 12;
/** Stages 1..DEMO_STAGES are played by the demo in one run. */
export const DEMO_STAGES = 3;
/** Side of the biggest demo board in cells (stage n is (7 + n) x (7 + n); stage 3 is 10 x 10). */
export const DEMO_GRID_MAX = 7 + DEMO_STAGES;

export type DemoLayout = {
  /** False when the cell would be under `DEMO_MIN_CELL`: the demo is not shown. */
  visible: boolean;
  /** Size of one cell (px, integer). */
  cell: number;
  /** Centre of the board (rounded px). */
  centerX: number;
  centerY: number;
  regionTop: number;
  regionBottom: number;
  regionWidth: number;
  regionHeight: number;
};

/** Where the demo board goes between the name and the button. */
export const demoLayout = (width: number, height: number): DemoLayout => {
  const fontSize = titleFontSize(width);
  const regionTop = TITLE_MARGIN + fontSize + DEMO_GAP + TITLE_SETTINGS_HEIGHT + DEMO_GAP;
  const regionBottom = height - TITLE_MARGIN - TITLE_BUTTON_HEIGHT - DEMO_GAP;
  const regionHeight = Math.max(0, regionBottom - regionTop);
  const regionWidth = Math.max(0, width - TITLE_MARGIN * 2);
  const cell = Math.min(
    DEMO_CELL_MAX,
    Math.floor(regionWidth / DEMO_GRID_MAX),
    Math.floor(regionHeight / DEMO_GRID_MAX)
  );
  return {
    visible: cell >= DEMO_MIN_CELL,
    cell,
    centerX: Math.round(width / 2),
    centerY: Math.round(regionTop + regionHeight / 2),
    regionTop,
    regionBottom,
    regionWidth,
    regionHeight
  };
};

/** Where a room board goes in the demo area: at the demo's cell when it fits, else smaller so that it fits. */
export type DemoBoardFit = { cell: number; originX: number; originY: number };

export const demoBoardFit = (d: DemoLayout, cols: number, rows: number): DemoBoardFit => {
  const cell = Math.max(1, Math.min(d.cell, Math.floor(d.regionWidth / cols), Math.floor(d.regionHeight / rows)));
  return {
    cell,
    originX: Math.round(d.centerX - (cols * cell) / 2),
    originY: Math.round(d.centerY - (rows * cell) / 2),
  };
};

/** A rectangle in screen px (the demo's clip area or a frame's room). */
export type DemoRect = { x: number; y: number; width: number; height: number };

/** The room the walk came from, in the floor's grid cells (`origin` is its top-left cell). */
export type DemoCorridorRoom = { origin: Position; width: number; height: number };

/** A room drawn by the floor viewport, in the floor's grid cells (`origin` is its top-left cell). */
export type DemoFloorRoom = { index: number; origin: Position; width: number; height: number };

/** A room of a floor frame, moved into the frame's normalized content grid. */
export type DemoFloorRoomFrame = { index: number; x: number; y: number; width: number; height: number };

/** What the floor viewport shows: the rooms entered so far, the corridors walked so far, and where the player is. */
export type DemoFloorContent = {
  /** Rooms visited so far (each drawn in the shared floor grid). */
  rooms: readonly DemoFloorRoom[];
  /** Walked corridors, each its cells in floor coordinates (including the corridor being walked). */
  corridors: readonly (readonly Position[])[];
  /** The player's cell, in floor coordinates. */
  player: Position;
  /** Size of the room that sets the cell size (the current room, or the source room while walking). */
  focus: { width: number; height: number };
  /**
   * The floor cell kept in view when an axis scrolls: the current room's centre while in a room, or the player's
   * cell while walking a corridor.
   */
  view: Position;
  /**
   * Extra cells of background allowed past either end of the content on a scrolling axis (default 0). While a room
   * is shown this keeps the room's walls and door frames inside the clip when the room sits at the content's edge.
   */
  edgePad?: number;
};

/**
 * Where the floor is drawn in the demo area: the visited rooms and walked corridors share the floor's grid; their
 * combined bounding box is moved to (0, 0) (`cols` x `rows`). The cell fits the focused room like `demoBoardFit`.
 * An axis whose content fits the window (`floor(region / cell)` cells) is centred as a whole; a longer axis is
 * shown through a window that keeps `view` in sight. `clip` is the area in px the drawing is visible in: the window
 * on a long axis, and the centred content plus `DEMO_GAP` on a short axis (room for walls, door frames and '+'
 * marks around the board). `cells` are the visible corridor cells, `player` and every room are in that normalized
 * grid.
 */
export type DemoFloorFrame = {
  cell: number;
  left: number;
  top: number;
  originX: number;
  originY: number;
  cells: Position[];
  player: Position;
  rooms: DemoFloorRoomFrame[];
  clip: DemoRect;
};

export const demoFloorFrame = (d: DemoLayout, content: DemoFloorContent): DemoFloorFrame => {
  const cell = Math.max(1, Math.min(
    d.cell,
    Math.floor(d.regionWidth / Math.max(1, content.focus.width)),
    Math.floor(d.regionHeight / Math.max(1, content.focus.height))
  ));
  const xs: number[] = [];
  const ys: number[] = [];
  for (const room of content.rooms) {
    xs.push(room.origin.x, room.origin.x + room.width - 1);
    ys.push(room.origin.y, room.origin.y + room.height - 1);
  }
  for (const corridor of content.corridors) {
    for (const p of corridor) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }
  if (xs.length === 0) {
    xs.push(content.player.x);
    ys.push(content.player.y);
  }
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const cols = Math.max(...xs) - minX + 1;
  const rows = Math.max(...ys) - minY + 1;
  const normalize = (p: Position): Position => ({ x: p.x - minX, y: p.y - minY });
  const rooms = content.rooms.map((room): DemoFloorRoomFrame => {
    const at = normalize(room.origin);
    return { index: room.index, x: at.x, y: at.y, width: room.width, height: room.height };
  });
  const corridorCells = content.corridors.flatMap((corridor) => corridor.map(normalize));
  const player = normalize(content.player);
  const view = normalize(content.view);
  const windowCols = Math.max(1, Math.floor(d.regionWidth / cell));
  const windowRows = Math.max(1, Math.floor(d.regionHeight / cell));

  const wantPad = Math.max(0, content.edgePad ?? 0);
  const axis = (
    size: number,
    window: number,
    at: number,
    center: number,
    focusSize: number
  ): { start: number; origin: number; end: number; clipStart: number; clipEnd: number } => {
    if (size <= window) {
      const origin = Math.round(center - (size * cell) / 2);
      return {
        start: 0,
        origin,
        end: size,
        clipStart: origin - DEMO_GAP,
        clipEnd: origin + size * cell + DEMO_GAP
      };
    }
    // Only keep the blank edge margin when the window has room for it besides the focused room; otherwise the
    // spare cell goes to the content side (so the corridor next to the room stays visible).
    const edgePad = window - focusSize >= 2 ? wantPad : 0;
    const minStart = edgePad === 0 ? 0 : -edgePad;
    const start = Math.min(size - window + edgePad, Math.max(minStart, at - Math.floor(window / 2)));
    const origin = Math.round(center - (window * cell) / 2);
    return { start, origin, end: start + window, clipStart: origin, clipEnd: origin + window * cell };
  };
  const x = axis(cols, windowCols, view.x, d.centerX, content.focus.width);
  const y = axis(rows, windowRows, view.y, d.centerY, content.focus.height);
  const visible = corridorCells.filter((p) => p.x >= x.start && p.x < x.end && p.y >= y.start && p.y < y.end);
  return {
    cell,
    left: x.start,
    top: y.start,
    originX: x.origin,
    originY: y.origin,
    cells: visible,
    player,
    rooms,
    clip: {
      x: x.clipStart,
      y: y.clipStart,
      width: x.clipEnd - x.clipStart,
      height: y.clipEnd - y.clipStart
    }
  };
};

/**
 * Where a corridor walk is drawn in the demo area: the corridor cells and the source room share the floor grid.
 * A convenience wrapper around `demoFloorFrame` for one room and one corridor (the walk).
 */
export type DemoCorridorFrame = {
  cell: number;
  left: number;
  top: number;
  originX: number;
  originY: number;
  cells: Position[];
  player: Position;
  room: { x: number; y: number; width: number; height: number };
  clip: DemoRect;
};

export const demoCorridorFrame = (
  d: DemoLayout,
  path: readonly Position[],
  playerIndex: number,
  room: DemoCorridorRoom
): DemoCorridorFrame => {
  const player = path[playerIndex];
  const frame = demoFloorFrame(d, {
    rooms: [{ index: 0, origin: room.origin, width: room.width, height: room.height }],
    corridors: [path],
    player,
    focus: { width: room.width, height: room.height },
    view: player
  });
  const normalizedRoom = frame.rooms[0];
  return {
    cell: frame.cell,
    left: frame.left,
    top: frame.top,
    originX: frame.originX,
    originY: frame.originY,
    cells: frame.cells,
    player: frame.player,
    room: { x: normalizedRoom.x, y: normalizedRoom.y, width: normalizedRoom.width, height: normalizedRoom.height },
    clip: frame.clip
  };
};

/** Enter and Space start the game (by `KeyboardEvent.code`); a held key (auto-repeat) does not. */
export const isStartKey = (code: string, repeat: boolean): boolean =>
  !repeat && (code === 'Enter' || code === 'Space');
