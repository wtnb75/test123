// The first-move guide shown when a game starts (docs/spec/start-guide.md): pure logic, no Phaser.
import { padBaseRadius } from './boardFit';
import type { InputKind } from './hudText';
import { CONTROL_MARGIN, controlsLayout } from './mapOverlay';
import type { Position } from './types';

/** What the guide shows: a finger on the pad, a ring on the next cell (tap), or the four arrow-key caps. */
export type StartGuideCue = 'pad' | 'tap' | 'keys';

/** How long one pulse (the finger's travel, the ring's growth, the lit key) takes, in ms. */
export const START_GUIDE_PULSE_MS = 1200;
/** The finger circle's radius (px). */
export const START_GUIDE_FINGER_RADIUS = 12;
/** The finger travels this fraction of the pad base radius to the right of the pad's centre. */
export const START_GUIDE_FINGER_REACH = 0.68;
/** The arrow-key caps: side and gap in px, and the arrows drawn (left, up, down, right). */
export const START_GUIDE_KEY_CAP = 30;
export const START_GUIDE_KEY_GAP = 6;
export const START_GUIDE_KEYS = ['←', '↑', '↓', '→'] as const;
/** The tapped-cell ring's smallest and largest radius as a fraction of the cell size. */
export const START_GUIDE_RING_MIN = 0.3;
export const START_GUIDE_RING_MAX = 0.42;
/** Colours of the pulsing target ring and the key caps. */
export const START_GUIDE_RING_COLOR = 0xffd166;
export const START_GUIDE_FINGER_COLOR = 0xf8fafc;
export const START_GUIDE_FINGER_STROKE = 0x0b1220;

/** The cue for the current input kind and pad setting: keys on a keyboard, the pad or the tapped cell on touch. */
export const startGuideCue = (input: InputKind, padHidden: boolean): StartGuideCue =>
  input === 'keys' ? 'keys' : (padHidden ? 'tap' : 'pad');

/** A triangle wave in [0, 1]: 0 at the start and end of a pulse, 1 in the middle. */
export const guidePulse = (elapsedMs: number, periodMs: number = START_GUIDE_PULSE_MS): number => {
  const period = Math.max(1, periodMs);
  const t = ((elapsedMs % period) + period) % period;
  const half = period / 2;
  return t <= half ? t / half : 2 - t / half;
};

export type StartGuideFrame = { visible: boolean; cue: StartGuideCue | null; pulse: number };

/** What the guide draws this frame: nothing once the first action was taken (`active` false). */
export const startGuideFrame = (
  input: InputKind,
  padHidden: boolean,
  elapsedMs: number,
  active: boolean
): StartGuideFrame => ({
  visible: active,
  cue: active ? startGuideCue(input, padHidden) : null,
  pulse: guidePulse(elapsedMs)
});

/** The neighbours the tap guide looks through, in order: east, south, west, north. */
const NEIGHBOURS: readonly Position[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 }
];

/** The cell the tap guide points at: the first neighbour of the player inside the board (east first), else the player's cell. */
export const guideTargetCell = (stage: { width: number; height: number; player: Position }): Position => {
  for (const dir of NEIGHBOURS) {
    const x = stage.player.x + dir.x;
    const y = stage.player.y + dir.y;
    if (x >= 0 && y >= 0 && x < stage.width && y < stage.height) {
      return { x, y };
    }
  }
  return { x: stage.player.x, y: stage.player.y };
};

/** Where the finger is painted on the pad (screen px) at `pulse` (0..1): the left-bottom pad, moving to its right. */
export const guideFingerCenter = (width: number, height: number, pulse: number): Position => {
  const { compact } = controlsLayout(width, height);
  const baseR = padBaseRadius(compact);
  const cx = CONTROL_MARGIN + baseR;
  const cy = height - CONTROL_MARGIN - baseR;
  return { x: Math.round(cx + baseR * START_GUIDE_FINGER_REACH * pulse), y: cy };
};

/** The arrow-key row's rectangle (screen px) and the centres of its four caps. */
export type GuideKeyRow = { left: number; top: number; width: number; height: number; caps: Position[] };

/** Where the row of four arrow-key caps goes: centred at the bottom of the screen, above `ControlMargin`. */
export const guideKeyRow = (width: number, height: number): GuideKeyRow => {
  const count = START_GUIDE_KEYS.length;
  const total = count * START_GUIDE_KEY_CAP + (count - 1) * START_GUIDE_KEY_GAP;
  const left = Math.round((width - total) / 2);
  const top = height - CONTROL_MARGIN - START_GUIDE_KEY_CAP;
  const caps = START_GUIDE_KEYS.map((_, i) => ({
    x: left + i * (START_GUIDE_KEY_CAP + START_GUIDE_KEY_GAP) + START_GUIDE_KEY_CAP / 2,
    y: top + START_GUIDE_KEY_CAP / 2
  }));
  return { left, top, width: total, height: START_GUIDE_KEY_CAP, caps };
};

/** Radius of the pulsing ring on the tapped cell (px): it grows with the pulse but stays inside the cell. */
export const guideRingRadius = (cell: number, pulse: number): number =>
  cell * (START_GUIDE_RING_MIN + (START_GUIDE_RING_MAX - START_GUIDE_RING_MIN) * pulse);
