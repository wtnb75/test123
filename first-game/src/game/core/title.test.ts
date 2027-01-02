import { describe, expect, it } from 'vitest';
import { StartGate } from 'title-demo';
import { demoBoardFit, demoCorridorFrame, demoFloorFrame, demoLayout, isStartKey, padToggleIconLayout, titleLayout, titleSettingsLayout } from './title';

// Expected values are worked by hand from docs/spec/title.md ("パラメータ表" and "テスト観点").

describe('isStartKey', () => {
  it.each(['Enter', 'Space'])('starts on %s', (code) => {
    expect(isStartKey(code, false)).toBe(true);
  });

  it.each(['Enter', 'Space'])('ignores the auto-repeat of a held %s', (code) => {
    expect(isStartKey(code, true)).toBe(false);
  });

  it.each([
    'NumpadEnter', 'Numpad5', 'KeyS', 'KeyR', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'KeyW', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyX', 'KeyC', 'ShiftLeft', 'Escape'
  ])('does not start on %s (a Game key or an unrelated key)', (code) => {
    expect(isStartKey(code, false)).toBe(false);
  });
});

describe('titleLayout', () => {
  it('1024x768: name y 40 (16 + 48 / 2), button y 720 (768 - 16 - 32), font 48, button 200 x 64, centred at 512', () => {
    expect(titleLayout(1024, 768)).toEqual({
      centerX: 512, nameY: 40, buttonY: 720, fontSize: 48, buttonWidth: 200, buttonHeight: 64
    });
  });

  it('390x844: name y 36 (16 + 19.5 rounded), button y 796, font 39, button 200 wide', () => {
    expect(titleLayout(390, 844)).toEqual({
      centerX: 195, nameY: 36, buttonY: 796, fontSize: 39, buttonWidth: 200, buttonHeight: 64
    });
  });

  it('rounds the centre of an odd width to an integer px (x = W / 2 rounded)', () => {
    expect(titleLayout(391, 800).centerX).toBe(196);
    expect(titleLayout(390, 800).centerX).toBe(195);
  });

  it('clamps the font size: 24 at 240 and below, 48 from 480 up', () => {
    expect(titleLayout(240, 400).fontSize).toBe(24);
    expect(titleLayout(200, 400).fontSize).toBe(24);
    expect(titleLayout(100, 400).fontSize).toBe(24);
    expect(titleLayout(300, 400).fontSize).toBe(30);
    expect(titleLayout(479, 400).fontSize).toBe(47);
    expect(titleLayout(480, 400).fontSize).toBe(48);
    expect(titleLayout(2000, 400).fontSize).toBe(48);
  });

  it('shrinks the button to the width minus 16 px on each side when narrow', () => {
    expect(titleLayout(240, 400).buttonWidth).toBe(200);
    expect(titleLayout(232, 400).buttonWidth).toBe(200);
    expect(titleLayout(231, 400).buttonWidth).toBe(199);
    expect(titleLayout(200, 400).buttonWidth).toBe(168);
  });

  it('never gives a negative button width on a tiny canvas', () => {
    expect(titleLayout(20, 400).buttonWidth).toBe(0);
  });

  it('keeps the name and the button on the canvas and apart (every width from 240, height from 320)', () => {
    for (const width of [240, 320, 390, 768, 1024, 1920]) {
      for (const height of [320, 480, 768, 1080]) {
        const l = titleLayout(width, height);
        const nameBottom = l.nameY + l.fontSize / 2;
        const nameWidth = 15 * 0.6 * l.fontSize;
        const buttonTop = l.buttonY - l.buttonHeight / 2;
        if (l.nameY - l.fontSize / 2 < 0 || l.buttonY + l.buttonHeight / 2 > height) {
          expect.fail(`off the canvas at ${width}x${height}`);
        }
        if (!(nameBottom < buttonTop)) {
          expect.fail(`name and button touch at ${width}x${height}`);
        }
        if (nameWidth > width || l.buttonWidth > width) {
          expect.fail(`too wide at ${width}x${height}`);
        }
      }
    }
  });
});

// Hand-worked from docs/spec/title-demo.md ("レイアウト" and "テスト観点"): W x H -> demo area and 1 cell size.
describe('demoLayout', () => {
  // The settings row (44 px, with a gap of 12 above and below) sits under the name, so the region starts 56 px lower.
  it('1024x768: region 132..676 (544 high, 992 wide), cell 30, board centre y 404', () => {
    expect(demoLayout(1024, 768)).toEqual({
      visible: true, cell: 30, centerX: 512, centerY: 404, regionTop: 132, regionBottom: 676, regionWidth: 992, regionHeight: 544
    });
  });

  it('390x844: region 123..752 (629 high, 358 wide), cell 30, board centre y 438 (437.5 rounded)', () => {
    expect(demoLayout(390, 844)).toMatchObject({
      visible: true, cell: 30, centerX: 195, centerY: 438, regionTop: 123, regionBottom: 752, regionWidth: 358, regionHeight: 629
    });
  });

  it('240x400: cell 20 (the width limits it), region 108..308, board centre y 208', () => {
    expect(demoLayout(240, 400)).toMatchObject({
      visible: true, cell: 20, centerY: 208, regionTop: 108, regionBottom: 308, regionWidth: 208, regionHeight: 200
    });
  });

  it('200x400: cell 16 (floor of 168 / 10)', () => {
    expect(demoLayout(200, 400)).toMatchObject({ visible: true, cell: 16, regionWidth: 168 });
  });

  it('rounds the board centre of an odd width up (391 -> 196)', () => {
    expect(demoLayout(391, 800).centerX).toBe(196);
    expect(demoLayout(390, 800).centerX).toBe(195);
  });

  it('844x390: cell 16 (the height limits it), region 132..298, board centre y 215', () => {
    expect(demoLayout(844, 390)).toMatchObject({
      visible: true, cell: 16, centerY: 215, regionTop: 132, regionBottom: 298, regionHeight: 166
    });
  });

  it('puts the settings button at the right end of the row under the name', () => {
    // 390 wide: font 39, the row starts at 16 + 39 + 12 = 67 and is 44 px high; the button is 72 wide, 16 from the right.
    expect(titleSettingsLayout(390)).toEqual({ centerX: 338, centerY: 89, width: 72, height: 44 });
    // 320 wide: font 32, row top 16 + 32 + 12 = 60.
    expect(titleSettingsLayout(320)).toEqual({ centerX: 268, centerY: 82, width: 72, height: 44 });
  });

  it('places the pad figure and the eye inside the settings button, apart from each other', () => {
    const l = padToggleIconLayout(390);
    expect(l).toEqual({
      pad: { x: 324, y: 89, radius: 10 },
      eye: { x: 352, y: 89, rx: 10, ry: 6 }
    });
    for (const width of [375, 667, 390, 1280]) {
      const s = titleSettingsLayout(width);
      const icon = padToggleIconLayout(width);
      expect(icon.pad.x - icon.pad.radius).toBeGreaterThanOrEqual(s.centerX - s.width / 2);
      expect(icon.eye.x + icon.eye.rx).toBeLessThanOrEqual(s.centerX + s.width / 2);
      expect(icon.pad.x + icon.pad.radius).toBeLessThan(icon.eye.x - icon.eye.rx);
      expect(icon.pad.y - icon.pad.radius).toBeGreaterThanOrEqual(s.centerY - s.height / 2);
      expect(icon.pad.y + icon.pad.radius).toBeLessThanOrEqual(s.centerY + s.height / 2);
    }
  });

  it('gives the settings button and the Start button a tap target of at least 44 px on every screen in the check', () => {
    for (const width of [375, 667, 390, 1280]) {
      for (const height of [550, 310, 844, 720]) {
        const s = titleSettingsLayout(width);
        const t = titleLayout(width, height);
        expect(s.width).toBeGreaterThanOrEqual(44);
        expect(s.height).toBeGreaterThanOrEqual(44);
        expect(s.centerX - s.width / 2).toBeGreaterThanOrEqual(0);
        expect(s.centerX + s.width / 2).toBeLessThanOrEqual(width);
        expect(s.centerY - s.height / 2).toBeGreaterThanOrEqual(0);
        expect(s.centerY + s.height / 2).toBeLessThanOrEqual(height);
        // The settings button sits under the name (it never touches it) and above the Start button.
        expect(s.centerY - s.height / 2).toBeGreaterThan(t.nameY + t.fontSize / 2);
        expect(s.centerY + s.height / 2).toBeLessThan(t.buttonY - t.buttonHeight / 2);
        expect(t.buttonWidth).toBeGreaterThanOrEqual(44);
        expect(t.buttonHeight).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it('320x240: cell 3 is under the minimum of 10, so the demo is not shown', () => {
    expect(demoLayout(320, 240)).toMatchObject({ visible: false, cell: 3, regionHeight: 32 });
  });

  it('shows the demo exactly from a cell size of 10', () => {
    // 320 wide: font 32, regionTop 16 + 32 + 12 + 44 + 12 = 116; regionBottom = H - 92; cell = floor((H - 208) / 10)
    expect(demoLayout(320, 308)).toMatchObject({ visible: true, cell: 10, regionHeight: 100 });
    expect(demoLayout(320, 307)).toMatchObject({ visible: false, cell: 9, regionHeight: 99 });
  });

  it('never gives a negative region on a tiny canvas', () => {
    const l = demoLayout(100, 100);
    expect(l.regionHeight).toBe(0);
    expect(l.visible).toBe(false);
  });

  it('keeps the board (10 x 10 cells) on the canvas and clear of the name and button', () => {
    for (const width of [240, 320, 390, 768, 1024, 1920]) {
      for (const height of [320, 480, 768, 1080]) {
        const d = demoLayout(width, height);
        const t = titleLayout(width, height);
        if (!d.visible) {
          continue;
        }
        const half = (10 * d.cell) / 2;
        const nameBottom = t.nameY + t.fontSize / 2;
        const buttonTop = t.buttonY - t.buttonHeight / 2;
        if (d.centerY - half < nameBottom || d.centerY + half > buttonTop) {
          expect.fail(`demo touches the name or the button at ${width}x${height}`);
        }
        if (d.centerX - half < 0 || d.centerX + half > width) {
          expect.fail(`demo is cut off at ${width}x${height}`);
        }
      }
    }
  });
});

// Hand-worked from docs/spec/title-demo.md ("レイアウト" and "テスト観点"): a room fitted into the demo region.
describe('demoBoardFit', () => {
  it('keeps the demo cell for a room of at most 10 cells and centres it (390x844, 8x8)', () => {
    expect(demoBoardFit(demoLayout(390, 844), 8, 8)).toEqual({ cell: 30, originX: 75, originY: 318 });
    expect(demoBoardFit(demoLayout(390, 844), 10, 10)).toEqual({ cell: 30, originX: 45, originY: 288 });
  });

  it('shrinks a room wider than the region by width (390x844, 13x9 -> cell 27)', () => {
    expect(demoBoardFit(demoLayout(390, 844), 13, 9)).toEqual({ cell: 27, originX: 20, originY: 317 });
  });

  it('240x400: 12x8 -> cell 17, origin (18, 140)', () => {
    expect(demoBoardFit(demoLayout(240, 400), 12, 8)).toEqual({ cell: 17, originX: 18, originY: 140 });
  });

  it('240x400: 13x13 -> cell 15 (height limits it), origin (23, 111)', () => {
    expect(demoBoardFit(demoLayout(240, 400), 13, 13)).toEqual({ cell: 15, originX: 23, originY: 111 });
  });

  it('200x400: 13x13 -> cell 12, origin (22, 130)', () => {
    expect(demoBoardFit(demoLayout(200, 400), 13, 13)).toEqual({ cell: 12, originX: 22, originY: 130 });
  });

  it('375x550: 12x8 -> cell 28, origin (20, 178)', () => {
    expect(demoBoardFit(demoLayout(375, 550), 12, 8)).toEqual({ cell: 28, originX: 20, originY: 178 });
  });
});

const room8 = { origin: { x: 0, y: 0 }, width: 8, height: 8 };
const rightPath = (length: number, y = 3): { x: number; y: number }[] =>
  Array.from({ length }, (_, i) => ({ x: 8 + i, y }));

// Hand-worked from docs/spec/title-demo.md ("レイアウト" and "テスト観点"): the floor viewport (visited rooms and
// walked corridors in the shared floor grid).
describe('demoFloorFrame', () => {
  it('a room alone fits and centres exactly like demoBoardFit, with no corridor cells', () => {
    const d = demoLayout(390, 844);
    const frame = demoFloorFrame(d, {
      rooms: [{ index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 }],
      corridors: [],
      player: { x: 1, y: 1 },
      focus: { width: 8, height: 8 },
      view: { x: 4, y: 4 }
    });
    const fit = demoBoardFit(d, 8, 8);
    expect(frame).toMatchObject({
      cell: fit.cell,
      originX: fit.originX,
      originY: fit.originY,
      left: 0,
      top: 0,
      cells: [],
      player: { x: 1, y: 1 },
      rooms: [{ index: 0, x: 0, y: 0, width: 8, height: 8 }],
      clip: { x: 63, y: 306, width: 264, height: 264 }
    });
    expect(frame.cell).toBe(30);
  });

  it('1280x720: all visited rooms and walked corridors fit, stay drawn together and are centred as one floor', () => {
    const d = demoLayout(1280, 720);
    const corridor = rightPath(6);
    const frame = demoFloorFrame(d, {
      rooms: [
        { index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 },
        { index: 1, origin: { x: 14, y: 0 }, width: 9, height: 7 }
      ],
      corridors: [corridor],
      player: { x: 18, y: 3 },
      focus: { width: 9, height: 7 },
      view: { x: 18, y: 3 }
    });
    // 23 x 8 cells (room x0..22), cell 30, window 41 x 16: both axes fit.
    expect(frame).toMatchObject({
      cell: 30,
      left: 0,
      top: 0,
      originX: 295,
      originY: 260,
      player: { x: 18, y: 3 },
      rooms: [
        { index: 0, x: 0, y: 0, width: 8, height: 8 },
        { index: 1, x: 14, y: 0, width: 9, height: 7 }
      ],
      clip: { x: 283, y: 248, width: 714, height: 264 }
    });
    expect(frame.cells).toEqual(corridor);
  });

  it('390x844: after entering the next room the previous room and corridor stay in the frame, clipped around the current room', () => {
    const d = demoLayout(390, 844);
    const corridor = rightPath(6);
    const frame = demoFloorFrame(d, {
      rooms: [
        { index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 },
        { index: 1, origin: { x: 14, y: 0 }, width: 9, height: 7 }
      ],
      corridors: [corridor],
      player: { x: 14, y: 0 },
      focus: { width: 9, height: 7 },
      view: { x: 18, y: 3 },
      edgePad: 1
    });
    // Content 23 x 8, cell 30, window 11 x 20: the x axis scrolls to keep room 1 (x14..22) centred.
    expect(frame).toMatchObject({
      cell: 30,
      left: 13,
      top: 0,
      originX: 30,
      originY: 318,
      player: { x: 14, y: 0 },
      clip: { x: 30, y: 306, width: 330, height: 264 }
    });
    expect(frame.rooms).toEqual([
      { index: 0, x: 0, y: 0, width: 8, height: 8 },
      { index: 1, x: 14, y: 0, width: 9, height: 7 }
    ]);
    // The last corridor cell, next to the room just entered, is still drawn at the left of the room.
    expect(frame.cells).toEqual([{ x: 13, y: 3 }]);
    // Room 1 is fully inside the clip (and clear of the name, the pad toggle and Start).
    const roomLeft = frame.originX + (frame.rooms[1].x - frame.left) * frame.cell;
    const roomTop = frame.originY + (frame.rooms[1].y - frame.top) * frame.cell;
    expect(roomLeft).toBeGreaterThanOrEqual(frame.clip.x);
    expect(roomLeft + 9 * frame.cell).toBeLessThanOrEqual(frame.clip.x + frame.clip.width);
    expect(roomTop).toBeGreaterThanOrEqual(frame.clip.y);
    expect(roomTop + 7 * frame.cell).toBeLessThanOrEqual(frame.clip.y + frame.clip.height);
  });

  it('375x550: a 10-wide room leaves one spare column in the window, so it goes to the walked corridor side', () => {
    const d = demoLayout(375, 550);
    const corridor = rightPath(6);
    const frame = demoFloorFrame(d, {
      rooms: [
        { index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 },
        { index: 1, origin: { x: 14, y: 0 }, width: 10, height: 7 }
      ],
      corridors: [corridor],
      player: { x: 14, y: 0 },
      focus: { width: 10, height: 7 },
      view: { x: 19, y: 3 },
      edgePad: 1
    });
    // Content 24 x 8, window 11 x 11, cell 30: the spare x column stays on the corridor side (no blank edge pad).
    expect(frame).toMatchObject({
      cell: 30,
      left: 13,
      top: 0,
      originX: 23,
      originY: 170,
      clip: { x: 23, y: 158, width: 330, height: 264 }
    });
    // The last corridor cell (x13) is still visible just left of the room, and the current room fills the rest.
    expect(frame.cells).toEqual([{ x: 13, y: 3 }]);
    const room = frame.rooms[1];
    const roomLeft = frame.originX + (room.x - frame.left) * frame.cell;
    expect(roomLeft).toBe(53);
    expect(roomLeft + room.width * frame.cell).toBeLessThanOrEqual(frame.clip.x + frame.clip.width);
  });

  it('390x844: a walking player scrolls the floor viewport while all visited rooms stay in the frame', () => {
    const d = demoLayout(390, 844);
    const corridor = rightPath(6);
    // Walking back from room 1 (already visited) to room 0: the player is the view cell, the focus is the source room 1.
    const frame = demoFloorFrame(d, {
      rooms: [
        { index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 },
        { index: 1, origin: { x: 14, y: 0 }, width: 9, height: 7 }
      ],
      corridors: [corridor],
      player: { x: 8, y: 3 },
      focus: { width: 9, height: 7 },
      view: { x: 8, y: 3 }
    });
    expect(frame).toMatchObject({
      cell: 30,
      left: 3,
      top: 0,
      originX: 30,
      originY: 318,
      player: { x: 8, y: 3 },
      clip: { x: 30, y: 306, width: 330, height: 264 }
    });
    expect(frame.rooms.map((room) => room.index)).toEqual([0, 1]);
    expect(frame.cells).toEqual(corridor);
  });

  it('keeps the window clear of the UI on every checked screen for a floor with several visited rooms', () => {
    const screens: [number, number][] = [[240, 400], [240, 320], [320, 480], [375, 550], [390, 844], [667, 310], [1280, 720]];
    for (const [width, height] of screens) {
      const d = demoLayout(width, height);
      if (!d.visible) {
        continue;
      }
      const t = titleLayout(width, height);
      const settings = titleSettingsLayout(width);
      const settingsBottom = settings.centerY + settings.height / 2;
      const buttonTop = t.buttonY - t.buttonHeight / 2;
      const frame = demoFloorFrame(d, {
        rooms: [
          { index: 0, origin: { x: 0, y: 0 }, width: 8, height: 8 },
          { index: 1, origin: { x: 14, y: 0 }, width: 9, height: 7 },
          { index: 2, origin: { x: 14, y: 12 }, width: 9, height: 7 }
        ],
        corridors: [rightPath(6), Array.from({ length: 5 }, (_, i) => ({ x: 18, y: 7 + i }))],
        player: { x: 18, y: 3 },
        focus: { width: 9, height: 7 },
        view: { x: 18, y: 3 },
        edgePad: 1
      });
      expect(frame.clip.x).toBeGreaterThanOrEqual(0);
      expect(frame.clip.y).toBeGreaterThanOrEqual(settingsBottom - 0.5);
      expect(frame.clip.x + frame.clip.width).toBeLessThanOrEqual(width + 0.5);
      expect(frame.clip.y + frame.clip.height).toBeLessThanOrEqual(buttonTop + 0.5);
      // The current room (room 1) is inside the visible window.
      const roomOne = frame.rooms[1];
      const roomLeft = frame.originX + (roomOne.x - frame.left) * frame.cell;
      const roomTop = frame.originY + (roomOne.y - frame.top) * frame.cell;
      expect(roomLeft).toBeGreaterThanOrEqual(frame.clip.x - frame.cell);
      expect(roomLeft + roomOne.width * frame.cell).toBeLessThanOrEqual(frame.clip.x + frame.clip.width + frame.cell);
      expect(roomTop).toBeGreaterThanOrEqual(frame.clip.y - frame.cell);
      expect(roomTop + roomOne.height * frame.cell).toBeLessThanOrEqual(frame.clip.y + frame.clip.height + frame.cell);
    }
  });

  it('falls back to the player cell when the content has no rooms or corridors', () => {
    const d = demoLayout(390, 844);
    const frame = demoFloorFrame(d, {
      rooms: [],
      corridors: [],
      player: { x: 5, y: 5 },
      focus: { width: 8, height: 8 },
      view: { x: 5, y: 5 }
    });
    expect(frame.rooms).toEqual([]);
    expect(frame.cells).toEqual([]);
    expect(frame.player).toEqual({ x: 0, y: 0 });
    expect(frame.clip).toEqual({ x: 168, y: 411, width: 54, height: 54 });
  });
});

const corridorPath = (width: number, height: number, side: 'E' | 'S' | 'W' | 'N', length: number): { x: number; y: number }[] => {
  const col = Math.floor(width / 2);
  const row = Math.floor(height / 2);
  return Array.from({ length }, (_, i) => {
    if (side === 'E') return { x: width + i, y: row };
    if (side === 'W') return { x: -1 - i, y: row };
    if (side === 'S') return { x: col, y: height + i };
    return { x: col, y: -1 - i };
  });
};

// Hand-worked from docs/spec/title-demo.md ("レイアウト" and "テスト観点"): the corridor walk with its source room.
describe('demoCorridorFrame', () => {
  it('390x844: the source room (8x8) and a 6-cell right corridor share the floor grid (cell 30, left 3)', () => {
    const frame = demoCorridorFrame(demoLayout(390, 844), rightPath(6), 0, room8);
    expect(frame).toMatchObject({
      cell: 30,
      left: 3,
      top: 0,
      originX: 30,
      originY: 318,
      player: { x: 8, y: 3 },
      room: { x: 0, y: 0, width: 8, height: 8 },
      clip: { x: 30, y: 306, width: 330, height: 264 }
    });
    expect(frame.cells).toEqual(rightPath(6));
    expect(demoCorridorFrame(demoLayout(390, 844), rightPath(6), 5, room8).player).toEqual({ x: 13, y: 3 });
  });

  it('390x844: a 26-cell corridor scrolls an 11-column window around the player while keeping the room in the grid', () => {
    const d = demoLayout(390, 844);
    const middle = demoCorridorFrame(d, rightPath(26), 10, room8);
    expect(middle).toMatchObject({
      cell: 30,
      left: 13,
      top: 0,
      originX: 30,
      originY: 318,
      player: { x: 18, y: 3 },
      room: { x: 0, y: 0, width: 8, height: 8 },
      clip: { x: 30, y: 306, width: 330, height: 264 }
    });
    expect(middle.cells).toEqual(Array.from({ length: 11 }, (_, i) => ({ x: 13 + i, y: 3 })));

    const start = demoCorridorFrame(d, rightPath(26), 0, room8);
    expect(start).toMatchObject({ left: 3, originX: 30 });
    expect(start.cells).toEqual(rightPath(6));

    const end = demoCorridorFrame(d, rightPath(26), 25, room8);
    expect(end).toMatchObject({ left: 23, originX: 30, player: { x: 33, y: 3 } });
    expect(end.cells).toEqual(Array.from({ length: 11 }, (_, i) => ({ x: 23 + i, y: 3 })));
  });

  it('390x844: a 26x23 bent corridor clips to the window in both axes and drops the cells outside it', () => {
    const d = demoLayout(390, 844);
    const bent = [{ x: 8, y: 3 }, { x: 33, y: 25 }];
    const bentRoom = { origin: { x: 0, y: 0 }, width: 8, height: 8 };
    const first = demoCorridorFrame(d, bent, 0, bentRoom);
    // Content is 34 x 26 cells (room x0..7, path x8..33/y3..25); cell 30, window 11 x 20.
    expect(first).toMatchObject({
      cell: 30,
      left: 3,
      top: 0,
      originX: 30,
      originY: 138,
      player: { x: 8, y: 3 },
      clip: { x: 30, y: 138, width: 330, height: 600 }
    });
    expect(first.cells).toEqual([{ x: 8, y: 3 }]);

    const last = demoCorridorFrame(d, bent, 1, bentRoom);
    expect(last).toMatchObject({ left: 23, top: 6, originX: 30, originY: 138, player: { x: 33, y: 25 } });
    expect(last.cells).toEqual([{ x: 33, y: 25 }]);
  });

  it('1280x720: when the room and corridor fit, the whole content is centred with the gap around it', () => {
    const frame = demoCorridorFrame(demoLayout(1280, 720), rightPath(6), 0, room8);
    expect(frame).toMatchObject({
      cell: 30,
      left: 0,
      top: 0,
      originX: 430,
      originY: 260,
      player: { x: 8, y: 3 },
      room: { x: 0, y: 0, width: 8, height: 8 },
      clip: { x: 418, y: 248, width: 444, height: 264 }
    });
    expect(frame.cells).toEqual(rightPath(6));
  });

  it('375x550: a 13x13 source room shrinks the cell to 25 and fits inside the 13-cell window', () => {
    const room = { origin: { x: 0, y: 0 }, width: 13, height: 13 };
    const path = Array.from({ length: 6 }, (_, i) => ({ x: 13 + i, y: 6 }));
    const frame = demoCorridorFrame(demoLayout(375, 550), path, 0, room);
    expect(frame).toMatchObject({
      cell: 25,
      left: 6,
      top: 0,
      originX: 26,
      originY: 128,
      player: { x: 13, y: 6 },
      room: { x: 0, y: 0, width: 13, height: 13 },
      clip: { x: 26, y: 116, width: 325, height: 349 }
    });
    expect(frame.cells).toEqual(path);
  });

  it('240x400: a 6-cell right corridor shows 5 cells (window 10) and a 12-cell one scrolls from player cell 6', () => {
    const d = demoLayout(240, 400);
    const six = demoCorridorFrame(d, rightPath(6), 0, room8);
    expect(six).toMatchObject({
      cell: 20,
      left: 3,
      top: 0,
      originX: 20,
      originY: 128,
      player: { x: 8, y: 3 },
      room: { x: 0, y: 0, width: 8, height: 8 },
      clip: { x: 20, y: 116, width: 200, height: 184 }
    });
    expect(six.cells).toEqual(Array.from({ length: 5 }, (_, i) => ({ x: 8 + i, y: 3 })));

    const twelve = demoCorridorFrame(d, rightPath(12), 6, room8);
    expect(twelve).toMatchObject({ cell: 20, left: 9, top: 0, originX: 20, originY: 128, player: { x: 14, y: 3 } });
    expect(twelve.cells).toEqual(Array.from({ length: 10 }, (_, i) => ({ x: 9 + i, y: 3 })));
  });

  it('moves the source room and the corridor together to (0, 0): a far pair draws the same', () => {
    const shiftedRoom = { origin: { x: 30, y: 40 }, width: 8, height: 8 };
    const shiftedPath = rightPath(6).map((cell) => ({ x: cell.x + 30, y: cell.y + 40 }));
    expect(demoCorridorFrame(demoLayout(390, 844), shiftedPath, 0, shiftedRoom))
      .toEqual(demoCorridorFrame(demoLayout(390, 844), rightPath(6), 0, room8));
  });
});

describe('the demo pieces stay inside the demo region on the checked screens', () => {
  const screens: [number, number][] = [[240, 400], [240, 320], [320, 480], [375, 550], [390, 844], [667, 310], [1280, 720]];

  it('a room of up to 13 x 13 cells stays inside the region (and clear of the name and Start)', () => {
    for (const [width, height] of screens) {
      const d = demoLayout(width, height);
      if (!d.visible) {
        continue;
      }
      const t = titleLayout(width, height);
      expect(d.regionTop).toBeGreaterThanOrEqual(t.nameY + t.fontSize / 2);
      expect(d.regionBottom).toBeLessThanOrEqual(t.buttonY - t.buttonHeight / 2);
      for (const [cols, rows] of [[8, 8], [10, 10], [13, 9], [9, 13], [13, 13], [12, 8]]) {
        const fit = demoBoardFit(d, cols, rows);
        const left = fit.originX;
        const right = fit.originX + cols * fit.cell;
        const top = fit.originY;
        const bottom = fit.originY + rows * fit.cell;
        expect(fit.cell).toBeGreaterThanOrEqual(Math.min(d.cell, 1));
        expect(left).toBeGreaterThanOrEqual(d.centerX - d.regionWidth / 2 - 0.5);
        expect(right).toBeLessThanOrEqual(d.centerX + d.regionWidth / 2 + 0.5);
        expect(top).toBeGreaterThanOrEqual(d.regionTop - 0.5);
        expect(bottom).toBeLessThanOrEqual(d.regionBottom + 0.5);
      }
    }
  });

  it('a corridor walk with its source room stays inside the region and clip, and shows the room at the start', () => {
    const roomSizes: [number, number][] = [[8, 8], [10, 10], [13, 9], [9, 13], [13, 13], [12, 8]];
    for (const [width, height] of screens) {
      const d = demoLayout(width, height);
      if (!d.visible) {
        continue;
      }
      const t = titleLayout(width, height);
      const settings = titleSettingsLayout(width);
      const settingsBottom = settings.centerY + settings.height / 2;
      const buttonTop = t.buttonY - t.buttonHeight / 2;
      for (const [cols, rows] of roomSizes) {
        const room = { origin: { x: 0, y: 0 }, width: cols, height: rows };
        for (const side of ['E', 'S', 'W', 'N'] as const) {
          for (const length of [6, 26]) {
            const path = corridorPath(cols, rows, side, length);
            for (const playerIndex of [0, Math.floor(length / 2), length - 1]) {
              const frame = demoCorridorFrame(d, path, playerIndex, room);
              expect(frame.cell).toBeGreaterThanOrEqual(1);
              expect(frame.cell).toBeLessThanOrEqual(d.cell);
              expect(frame.cells.some((c) => c.x === frame.player.x && c.y === frame.player.y)).toBe(true);
              for (const c of frame.cells) {
                const left = frame.originX + (c.x - frame.left) * frame.cell;
                const top = frame.originY + (c.y - frame.top) * frame.cell;
                expect(left).toBeGreaterThanOrEqual(d.centerX - d.regionWidth / 2 - 0.5);
                expect(left + frame.cell).toBeLessThanOrEqual(d.centerX + d.regionWidth / 2 + 0.5);
                expect(top).toBeGreaterThanOrEqual(d.regionTop - 0.5);
                expect(top + frame.cell).toBeLessThanOrEqual(d.regionBottom + 0.5);
              }
              // What is drawn is clipped to the clip rect, which stays on the screen and clear of the UI.
              expect(frame.clip.x).toBeGreaterThanOrEqual(0);
              expect(frame.clip.y).toBeGreaterThanOrEqual(settingsBottom - 0.5);
              expect(frame.clip.x + frame.clip.width).toBeLessThanOrEqual(width + 0.5);
              expect(frame.clip.y + frame.clip.height).toBeLessThanOrEqual(buttonTop + 0.5);

              if (playerIndex === 0) {
                const roomLeft = frame.originX + (frame.room.x - frame.left) * frame.cell;
                const roomTop = frame.originY + (frame.room.y - frame.top) * frame.cell;
                let visibleRoomCells = 0;
                for (let ry = 0; ry < rows; ry += 1) {
                  for (let rx = 0; rx < cols; rx += 1) {
                    const cx = roomLeft + (rx + 0.5) * frame.cell;
                    const cy = roomTop + (ry + 0.5) * frame.cell;
                    if (cx >= frame.clip.x && cx <= frame.clip.x + frame.clip.width &&
                      cy >= frame.clip.y && cy <= frame.clip.y + frame.clip.height) {
                      visibleRoomCells += 1;
                    }
                  }
                }
                expect(visibleRoomCells, `${width}x${height} ${cols}x${rows} ${side} ${length}`).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
  });
});

describe('the start gate the Title uses', () => {
  it('lets only the first of two start requests in one frame through', () => {
    const gate = new StartGate();
    expect(gate.start()).toBe(true);
    expect(gate.start()).toBe(false);
  });
});

describe('Title regression (docs/spec/title.md, title-demo.md: no storage, demo stages only)', () => {
  const sources = import.meta.glob(
    ['../scenes/Title.ts', '../scenes/boardView.ts', './cellAppearance.ts', './title.ts', './titleDemo.ts', './demoBot.ts', './padToggle.ts'],
    { query: '?raw', import: 'default', eager: true }
  ) as Record<string, string>;

  it('reads every file the Title loads', () => {
    expect(Object.keys(sources).sort()).toEqual([
      '../scenes/Title.ts', '../scenes/boardView.ts', './cellAppearance.ts', './demoBot.ts', './padToggle.ts', './title.ts', './titleDemo.ts'
    ]);
  });

  it('uses no browser storage', () => {
    const offenders = Object.entries(sources)
      .filter(([, text]) => /localStorage|sessionStorage|indexedDB/i.test(text))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('generates stages and floors only in the demo adapter (never the start stage)', () => {
    const offenders = Object.entries(sources)
      .filter(([, text]) => /generateStage|generateFloor/.test(text))
      .map(([file]) => file);
    expect(offenders).toEqual(['./titleDemo.ts']);
  });

  it('draws the demo from the floor generator only for floors 1..demoStages (no ?stage= or ?aspect= in the demo)', () => {
    const demo = sources['./titleDemo.ts'];
    expect(demo).not.toMatch(/aspect|stageFromQuery|search/);
  });

  it('never reads a saved start stage, and reads the query only for the dev stage selection', () => {
    const matching = (pattern: RegExp) => Object.entries(sources)
      .filter(([, text]) => pattern.test(text))
      .map(([file]) => file);
    expect(matching(/URLSearchParams|START_STAGE|minefield-rogue/)).toEqual([]);
    expect(matching(/location\.search/)).toEqual(['../scenes/Title.ts']);
  });
});
