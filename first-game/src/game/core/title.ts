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

/**
 * Where a corridor is drawn in the demo area: its cells moved so that the bounding box starts at (0, 0) (`cells`
 * are the visible ones, `player` is where the player stands), the cell size and the origin of the window, and how
 * far the window is shifted (`left`, `top`). An axis whose bounding box fits the window is centred as a whole;
 * a longer axis is shown through a window of `floor(region / cell)` cells that follows the player.
 */
export type DemoCorridorFrame = {
  cell: number;
  left: number;
  top: number;
  originX: number;
  originY: number;
  cells: Position[];
  player: Position;
};

export const demoCorridorFrame = (d: DemoLayout, path: readonly Position[], playerIndex: number): DemoCorridorFrame => {
  const cell = d.cell;
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const cols = Math.max(...xs) - minX + 1;
  const rows = Math.max(...ys) - minY + 1;
  const normalized = path.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  const player = normalized[playerIndex];
  const windowCols = Math.max(1, Math.floor(d.regionWidth / cell));
  const windowRows = Math.max(1, Math.floor(d.regionHeight / cell));

  const axis = (size: number, window: number, at: number, center: number): { start: number; origin: number; end: number } => {
    if (size <= window) {
      return { start: 0, origin: Math.round(center - (size * cell) / 2), end: size };
    }
    const start = Math.min(size - window, Math.max(0, at - Math.floor(window / 2)));
    return { start, origin: Math.round(center - (window * cell) / 2), end: start + window };
  };
  const x = axis(cols, windowCols, player.x, d.centerX);
  const y = axis(rows, windowRows, player.y, d.centerY);
  const visible = normalized.filter((p) => p.x >= x.start && p.x < x.end && p.y >= y.start && p.y < y.end);
  return { cell, left: x.start, top: y.start, originX: x.origin, originY: y.origin, cells: visible, player };
};

/** Enter and Space start the game (by `KeyboardEvent.code`); a held key (auto-repeat) does not. */
export const isStartKey = (code: string, repeat: boolean): boolean =>
  !repeat && (code === 'Enter' || code === 'Space');
