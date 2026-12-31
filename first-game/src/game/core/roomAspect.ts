// The shape of a room (docs/spec/rooms-and-floors.md "部屋の難しさ"): room A is square, every other room picks one of
// five aspect ratios from the floor's seed. Pure: no Phaser, no state.

/** A room's aspect ratio: width : height, including the portrait (tall) forms of 4:3 and 3:2. */
export type RoomAspect = '1:1' | '4:3' | '3:4' | '3:2' | '2:3';

/** The five aspects, in draw order (floor(r * 5)): square, landscape and portrait 4:3, landscape and portrait 3:2. */
export const ROOM_ASPECTS: readonly RoomAspect[] = ['1:1', '4:3', '3:4', '3:2', '2:3'];

/** The aspect of one draw `r` in [0, 1): floor(r * 5), clamped to the last one for r >= 1. */
export const aspectFromDraw = (r: number): RoomAspect =>
  ROOM_ASPECTS[Math.min(ROOM_ASPECTS.length - 1, Math.max(0, Math.floor(r * ROOM_ASPECTS.length)))];

/**
 * The whole-pixel width and height of a room whose baseline side is `side` (the side of the square it is shaped
 * from: 7 + min(stageNo, 30), plus one for a deep room) at `aspect`. The real dimensions are `side * pw / sqrt(pw * ph)` and
 * `side * ph / sqrt(pw * ph)`, each rounded to the nearest integer; the area stays within one column of `side²`.
 */
export const aspectDimensions = (side: number, aspect: RoomAspect): { width: number; height: number } => {
  const [pw, ph] = aspect.split(':').map(Number);
  if (pw === ph) {
    return { width: side, height: side };
  }
  const scale = Math.sqrt(pw * ph);
  return {
    width: Math.round((side * pw) / scale),
    height: Math.round((side * ph) / scale)
  };
};

/** The dev-only `?aspect=` value (`docs/spec/rooms-and-floors.md` "縦横比の dev 専用の指定"): one of the five, or none. */
export const parseAspectOverride = (value: string | null | undefined): RoomAspect | undefined =>
  value != null && (ROOM_ASPECTS as readonly string[]).includes(value) ? (value as RoomAspect) : undefined;
