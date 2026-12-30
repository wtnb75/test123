// The pointing-hand icon as plain data: no Phaser here, so the shape can be tested without a browser.

/** A rounded-rectangle part of the hand, in design units. */
export interface HandPart {
    /** Left edge, relative to the fingertip (x = 0 is the middle of the index finger). */
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
}

/** The hand hangs down (+y) from the fingertip at (0, 0) to the bottom of the palm at y = 108. */
export const HAND_DESIGN_LENGTH = 108;

/** The dark outline is this much wider than the fill on each side (design units). */
export const HAND_OUTLINE = 4;

/** How long the hand is, from the fingertip to the bottom of the palm, in units of the `size` argument. */
export const HAND_LENGTH_RATIO = 4;

export const HAND_FILL = 0xffffff;
export const HAND_OUTLINE_COLOR = 0x020617;

/** The dark copy offset behind the hand keeps it readable over light blocks. */
export const HAND_SHADOW_COLOR = 0x020617;
export const HAND_SHADOW_ALPHA = 0.55;
/** Shadow offset, in units of the `size` argument. */
export const HAND_SHADOW_OFFSET = { x: 0.28, y: 0.32 } as const;

/** The marumatch hand: index finger, two more fingers, thumb, palm (drawn bottom part last). */
export const HAND_PARTS: readonly HandPart[] = [
    { x: -12, y: 0, width: 24, height: 66, radius: 12 }, // index finger
    { x: 10, y: 40, width: 20, height: 40, radius: 10 },
    { x: 28, y: 46, width: 20, height: 40, radius: 10 },
    { x: -30, y: 54, width: 30, height: 22, radius: 11 }, // thumb
    { x: -12, y: 58, width: 60, height: 50, radius: 18 }, // palm
];

/** Design units to logical px: the hand is `size * HAND_LENGTH_RATIO` long from the fingertip. */
export function handScale(size: number): number {
    return (size * HAND_LENGTH_RATIO) / HAND_DESIGN_LENGTH;
}

/** Extent of the drawn hand (outline included) in logical px, relative to the fingertip. */
export interface HandBounds {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

export function handBounds(size: number): HandBounds {
    const scale = handScale(size);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const part of HAND_PARTS) {
        minX = Math.min(minX, part.x - HAND_OUTLINE);
        maxX = Math.max(maxX, part.x + part.width + HAND_OUTLINE);
        minY = Math.min(minY, part.y - HAND_OUTLINE);
        maxY = Math.max(maxY, part.y + part.height + HAND_OUTLINE);
    }
    return { minX: minX * scale, maxX: maxX * scale, minY: minY * scale, maxY: maxY * scale };
}
