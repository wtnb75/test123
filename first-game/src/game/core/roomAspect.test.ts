import { describe, expect, it } from 'vitest';
import {
  ROOM_ASPECTS,
  aspectDimensions,
  aspectFromDraw,
  parseAspectOverride,
  type RoomAspect
} from './roomAspect';

// docs/spec/rooms-and-floors.md "部屋の縦横比" (hand-worked values).
describe('aspectFromDraw', () => {
  it('picks one of the five aspects with equal probability: floor(r * 5) over 1:1, 4:3, 3:4, 3:2, 2:3', () => {
    expect(ROOM_ASPECTS).toEqual(['1:1', '4:3', '3:4', '3:2', '2:3']);
    expect(aspectFromDraw(0)).toBe('1:1');
    expect(aspectFromDraw(0.19)).toBe('1:1');
    expect(aspectFromDraw(0.2)).toBe('4:3');
    expect(aspectFromDraw(0.39)).toBe('4:3');
    expect(aspectFromDraw(0.4)).toBe('3:4');
    expect(aspectFromDraw(0.59)).toBe('3:4');
    expect(aspectFromDraw(0.6)).toBe('3:2');
    expect(aspectFromDraw(0.79)).toBe('3:2');
    expect(aspectFromDraw(0.8)).toBe('2:3');
    expect(aspectFromDraw(0.99)).toBe('2:3');
  });

  it('never leaves the range even for a draw at or past 1 (the last aspect)', () => {
    expect(aspectFromDraw(1)).toBe('2:3');
    expect(aspectFromDraw(1.5)).toBe('2:3');
  });
});

describe('aspectDimensions', () => {
  const size = (side: number, aspect: RoomAspect) => {
    const d = aspectDimensions(side, aspect);
    return [d.width, d.height];
  };

  it('s = 8: 1:1 is 8x8, 4:3 is 9x7, 3:4 is 7x9, 3:2 is 10x7, 2:3 is 7x10', () => {
    expect(size(8, '1:1')).toEqual([8, 8]);
    expect(size(8, '4:3')).toEqual([9, 7]);
    expect(size(8, '3:4')).toEqual([7, 9]);
    expect(size(8, '3:2')).toEqual([10, 7]);
    expect(size(8, '2:3')).toEqual([7, 10]);
  });

  it('s = 10: 4:3 is 12x9 and 3:2 is 12x8; s = 17: 4:3 is 20x15 and 3:2 is 21x14', () => {
    expect(size(10, '4:3')).toEqual([12, 9]);
    expect(size(10, '3:2')).toEqual([12, 8]);
    expect(size(17, '4:3')).toEqual([20, 15]);
    expect(size(17, '3:2')).toEqual([21, 14]);
  });

  it('keeps the area within one column of s squared for every stage 1..100, deep or not, and every aspect', () => {
    for (let stageNo = 1; stageNo <= 100; stageNo += 1) {
      for (const deep of [false, true]) {
        const side = 7 + stageNo + (deep ? 1 : 0);
        for (const aspect of ROOM_ASPECTS) {
          const { width, height } = aspectDimensions(side, aspect);
          expect(Number.isInteger(width) && width > 0).toBe(true);
          expect(Number.isInteger(height) && height > 0).toBe(true);
          expect(Math.abs(width * height - side * side)).toBeLessThanOrEqual(Math.max(width, height));
        }
      }
    }
  });

  it('portrait is the transpose of landscape, and 1:1 stays square', () => {
    for (let side = 8; side <= 40; side += 1) {
      expect(aspectDimensions(side, '3:4')).toEqual({
        width: aspectDimensions(side, '4:3').height,
        height: aspectDimensions(side, '4:3').width
      });
      expect(aspectDimensions(side, '2:3')).toEqual({
        width: aspectDimensions(side, '3:2').height,
        height: aspectDimensions(side, '3:2').width
      });
      expect(aspectDimensions(side, '1:1')).toEqual({ width: side, height: side });
    }
  });
});

describe('parseAspectOverride', () => {
  it('accepts exactly the five aspect strings', () => {
    for (const aspect of ROOM_ASPECTS) {
      expect(parseAspectOverride(aspect)).toBe(aspect);
    }
  });

  it('returns undefined for anything else (other ratios, empty, missing)', () => {
    for (const value of ['5:4', '4:3 ', ' 4:3', '4x3', 'sharp', '', null, undefined]) {
      expect(parseAspectOverride(value)).toBeUndefined();
    }
  });
});
