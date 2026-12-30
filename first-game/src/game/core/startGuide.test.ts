import { describe, expect, it } from 'vitest';
import { padBaseRadius } from './boardFit';
import { CONTROL_MARGIN, controlsLayout } from './mapOverlay';
import {
  START_GUIDE_FINGER_RADIUS,
  START_GUIDE_KEY_CAP,
  START_GUIDE_KEYS,
  START_GUIDE_PULSE_MS,
  START_GUIDE_RING_MAX,
  guideFingerCenter,
  guideKeyRow,
  guidePulse,
  guideRingRadius,
  guideTargetCell,
  startGuideCue,
  startGuideFrame
} from './startGuide';

const SCREENS: ReadonlyArray<readonly [number, number]> = [
  [375, 550],
  [667, 310],
  [390, 844],
  [1280, 720]
];

describe('the cue of the first-move guide', () => {
  it('shows the arrow keys on a keyboard, whatever the pad setting', () => {
    expect(startGuideCue('keys', false)).toBe('keys');
    expect(startGuideCue('keys', true)).toBe('keys');
  });

  it('shows the finger on the pad on touch when the pad is shown, and the tapped-cell ring when it is hidden', () => {
    expect(startGuideCue('touch', false)).toBe('pad');
    expect(startGuideCue('touch', true)).toBe('tap');
  });

  it('is visible from the first frame and gives a cue, and is gone once the first action was taken', () => {
    expect(startGuideFrame('touch', false, 0, true)).toEqual({ visible: true, cue: 'pad', pulse: 0 });
    expect(startGuideFrame('keys', true, START_GUIDE_PULSE_MS / 2, true)).toEqual({ visible: true, cue: 'keys', pulse: 1 });
    expect(startGuideFrame('touch', true, 0, false)).toEqual({ visible: false, cue: null, pulse: 0 });
  });
});

describe('the pulse', () => {
  it('rises from 0 to 1 and falls back to 0 in one period', () => {
    expect(guidePulse(0)).toBe(0);
    expect(guidePulse(300)).toBe(0.5);
    expect(guidePulse(600)).toBe(1);
    expect(guidePulse(900)).toBe(0.5);
    expect(guidePulse(START_GUIDE_PULSE_MS)).toBe(0);
    expect(guidePulse(1800)).toBe(1);
  });

  it('handles a time before the start and a tiny custom period without leaving 0..1', () => {
    expect(guidePulse(-300)).toBe(0.5);
    for (const t of [-5000, -1, 0, 1, 599, 601, 1199, 1201, 100000]) {
      const p = guidePulse(t);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
    expect(guidePulse(0, 0)).toBe(0);
    expect(guidePulse(1, 2)).toBe(1);
  });
});

describe('the tapped-cell target', () => {
  it('picks the east neighbour first, then south, west and north, staying inside the board', () => {
    expect(guideTargetCell({ width: 8, height: 8, player: { x: 0, y: 0 } })).toEqual({ x: 1, y: 0 });
    expect(guideTargetCell({ width: 8, height: 8, player: { x: 7, y: 3 } })).toEqual({ x: 7, y: 4 });
    expect(guideTargetCell({ width: 8, height: 8, player: { x: 7, y: 7 } })).toEqual({ x: 6, y: 7 });
    expect(guideTargetCell({ width: 8, height: 8, player: { x: 0, y: 7 } })).toEqual({ x: 1, y: 7 });
  });

  it('falls back to the player cell on a 1 x 1 board', () => {
    expect(guideTargetCell({ width: 1, height: 1, player: { x: 0, y: 0 } })).toEqual({ x: 0, y: 0 });
  });
});

describe('the pad finger', () => {
  it('sits on the pad centre at pulse 0 and moves right along the pad radius', () => {
    // 375 x 550 is compact: base radius 41, centre (20 + 41, 550 - 20 - 41) = (61, 489).
    expect(guideFingerCenter(375, 550, 0)).toEqual({ x: 61, y: 489 });
    expect(guideFingerCenter(375, 550, 0.5)).toEqual({ x: 75, y: 489 });
    expect(guideFingerCenter(375, 550, 1)).toEqual({ x: 89, y: 489 });
    // 1280 x 720 is not compact: base radius 52, centre (72, 648).
    expect(guideFingerCenter(1280, 720, 0)).toEqual({ x: 72, y: 648 });
    expect(guideFingerCenter(1280, 720, 1)).toEqual({ x: 107, y: 648 });
    // The compact pad of the other checked screens.
    expect(guideFingerCenter(390, 844, 0)).toEqual({ x: 61, y: 783 });
    expect(guideFingerCenter(667, 310, 0)).toEqual({ x: 61, y: 249 });
  });

  it('keeps the whole finger inside the pad at every pulse on every checked screen', () => {
    for (const [width, height] of SCREENS) {
      const compact = controlsLayout(width, height).compact;
      const baseR = padBaseRadius(compact);
      const centre = guideFingerCenter(width, height, 0);
      for (const pulse of [0, 0.25, 0.5, 0.75, 1]) {
        const c = guideFingerCenter(width, height, pulse);
        expect(Math.hypot(c.x - centre.x, c.y - centre.y) + START_GUIDE_FINGER_RADIUS).toBeLessThanOrEqual(baseR);
      }
    }
  });
});

describe('the arrow-key row', () => {
  it('is four 30 px caps with 6 px gaps, centred at the bottom above the control margin', () => {
    expect(START_GUIDE_KEYS).toEqual(['←', '↑', '↓', '→']);
    expect(START_GUIDE_KEY_CAP).toBe(30);
    expect(guideKeyRow(375, 550)).toEqual({
      left: 119,
      top: 500,
      width: 138,
      height: 30,
      caps: [
        { x: 134, y: 515 },
        { x: 170, y: 515 },
        { x: 206, y: 515 },
        { x: 242, y: 515 }
      ]
    });
    expect(guideKeyRow(667, 310)).toMatchObject({ left: 265, top: 260, width: 138, height: 30 });
    expect(guideKeyRow(390, 844)).toMatchObject({ left: 126, top: 794 });
    expect(guideKeyRow(1280, 720)).toMatchObject({ left: 571, top: 670 });
  });

  it('stays on the screen and clear of the pad, FLAG and MAP on every checked screen', () => {
    for (const [width, height] of SCREENS) {
      const row = guideKeyRow(width, height);
      const controls = controlsLayout(width, height);
      const pad = guideFingerCenter(width, height, 0);
      const baseR = padBaseRadius(controls.compact);
      const circles = [
        { x: pad.x, y: pad.y, r: baseR },
        { x: controls.flag.x, y: controls.flag.y, r: controls.flag.size / 2 },
        { x: controls.map.x, y: controls.map.y, r: controls.map.size / 2 }
      ];
      expect(row.left).toBeGreaterThanOrEqual(CONTROL_MARGIN);
      expect(row.left + row.width).toBeLessThanOrEqual(width - CONTROL_MARGIN);
      expect(row.top).toBeGreaterThan(80);
      expect(row.top + row.height).toBeLessThanOrEqual(height - CONTROL_MARGIN);
      for (const cap of row.caps) {
        const half = START_GUIDE_KEY_CAP / 2;
        for (const c of circles) {
          const nearestX = Math.max(cap.x - half, Math.min(c.x, cap.x + half));
          const nearestY = Math.max(cap.y - half, Math.min(c.y, cap.y + half));
          expect(Math.hypot(c.x - nearestX, c.y - nearestY)).toBeGreaterThan(c.r);
        }
      }
    }
  });
});

describe('the tapped-cell ring', () => {
  it('grows with the pulse and never leaves the cell (the smallest cell is 30 px)', () => {
    expect(guideRingRadius(30, 0)).toBeCloseTo(9, 6);
    expect(guideRingRadius(30, 1)).toBeCloseTo(12.6, 6);
    expect(guideRingRadius(30, 1)).toBeLessThanOrEqual(15);
    expect(guideRingRadius(52, 1)).toBeCloseTo(52 * START_GUIDE_RING_MAX, 6);
  });
});
