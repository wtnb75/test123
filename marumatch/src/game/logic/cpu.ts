import {
    CPU_DECIDED_VALUE, CPU_GAIN_WEIGHT, CPU_MISS_RATE, CPU_THREAT_WEIGHT, CPU_WIN_THREAT,
} from '../params';
import { applyMove, legalMoves, Move, other, Owner, State } from './rules';

export type Random = () => number;

/** Change of `owner`'s score minus the change of the opponent's. */
const gain = (before: State, after: State, owner: Owner): number =>
    (after.scores[owner] - before.scores[owner]) -
    (after.scores[other(owner)] - before.scores[other(owner)]);

const canDraw = (state: State): boolean =>
    legalMoves(state).some((move) => applyMove(state, move).state.result === 'draw');

/** The most the opponent can get out of `state`, where the opponent is to move. */
const threatOf = (state: State): number => {
    const opponent = state.turn;
    let threat = 0;
    for (const reply of legalMoves(state)) {
        const after = applyMove(state, reply).state;
        // Winning outright, or reaching the goal so that the last reply cannot draw.
        const decisive = after.result === opponent || (after.lastChance && !canDraw(after));
        threat = Math.max(threat, decisive ? CPU_WIN_THREAT : gain(state, after, opponent));
    }
    return threat;
};

/** Value of a move for the side to move in `state`. */
export const rateMove = (state: State, move: Move): number => {
    const me = state.turn;
    const next = applyMove(state, move).state;
    if (next.result === me) return CPU_DECIDED_VALUE;
    if (next.result === other(me)) return -CPU_DECIDED_VALUE;
    const own = gain(state, next, me) * CPU_GAIN_WEIGHT;
    if (next.result === 'draw') return own;
    // Reaching the goal as the first mover: certain only if the reply cannot draw.
    if (next.lastChance) return canDraw(next) ? own : CPU_DECIDED_VALUE;
    return own - threatOf(next) * CPU_THREAT_WEIGHT;
};

export const chooseCpuMove = (state: State, random: Random = Math.random): Move => {
    const moves = legalMoves(state);
    const pick = (list: Move[]) => list[Math.floor(random() * list.length)];
    if (random() < CPU_MISS_RATE) return pick(moves);
    const rated = moves.map((move) => ({ move, value: rateMove(state, move) }));
    const best = Math.max(...rated.map((r) => r.value));
    return pick(rated.filter((r) => r.value === best).map((r) => r.move));
};
