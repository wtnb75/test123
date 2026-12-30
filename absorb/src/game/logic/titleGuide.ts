import { TITLE_GUIDE_PERIOD, TITLE_GUIDE_PULSE_PERIOD, TITLE_GUIDE_SPACING } from './constants';

// The Title's control guide (docs/spec/title-demo.md): three icon tiles that light up in turn to show
// move, release and half release, replacing the old text hints. Pure layout and timing only.

export type TitleGuideKind = 'move' | 'release' | 'half';

export interface TitleGuideSlot {
    kind: TitleGuideKind;
    x: number;
    y: number;
}

/** The kinds in draw order (left to right). */
export const TITLE_GUIDE_KINDS: readonly TitleGuideKind[] = ['move', 'release', 'half'];

/** Half size of a guide tile in logical pixels, used to check they fit the screen. */
export const TITLE_GUIDE_HALF_WIDTH = 60;
export const TITLE_GUIDE_HALF_HEIGHT = 52;

/** Places the three guide tiles in one centred row around `centerX` at height `y`. */
export function computeTitleGuide(centerX: number, y: number): TitleGuideSlot[] {
    return TITLE_GUIDE_KINDS.map((kind, i) => ({
        kind,
        x: centerX + (i - 1) * TITLE_GUIDE_SPACING,
        y
    }));
}

/** Which tile is lit at `elapsedSeconds` since the Title opened: 0, 1, 2, cycling every TITLE_GUIDE_PERIOD. */
export function titleGuideActive(elapsedSeconds: number): number {
    if (elapsedSeconds < 0) return 0;
    return Math.floor(elapsedSeconds / TITLE_GUIDE_PERIOD) % TITLE_GUIDE_KINDS.length;
}

/** Pulse of the lit tile: 0 at the start of a cycle, rising to 1 at the half period and back. */
export function titleGuidePulse(elapsedSeconds: number): number {
    return 0.5 - 0.5 * Math.cos((2 * Math.PI * elapsedSeconds) / TITLE_GUIDE_PULSE_PERIOD);
}
