import { POP_FLIP_SCALE, POP_MOVED_SCALE } from '../params';
import type { Cell } from './board';

export interface PopTarget {
    cell: Cell;
    /** The peak scale of the pop (docs/spec.md "着手と寝返りのふくらみ"). */
    scale: number;
}

/**
 * The cells that pop after a move and how far: the cell the piece moved to (or the stone was placed on)
 * at POP_MOVED_SCALE, then every flipped cell at POP_FLIP_SCALE. The two never share a cell.
 */
export function popTargets(to: Cell, flips: readonly Cell[]): PopTarget[] {
    return [{ cell: to, scale: POP_MOVED_SCALE }, ...flips.map((cell) => ({ cell, scale: POP_FLIP_SCALE }))];
}
