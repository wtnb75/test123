import {
    CPU_DECIDED_VALUE, CPU_GAIN_WEIGHT, CPU_MISS_RATE_NORMAL, CPU_MISS_RATE_STRONG, CPU_MISS_RATE_WEAK, CPU_THREAT_WEIGHT,
    CPU_WIN_THREAT,
} from '../params';
import { DEFAULT_CPU_LEVEL, type CpuLevel } from './cpuLevel';
import { applyMove, legalMoves, Move, other, Owner, State } from './rules';

export type Random = () => number;

/** Chance to pick a random legal move instead of rating, per strength. */
const MISS_RATES: Record<CpuLevel, number> = {
    weak: CPU_MISS_RATE_WEAK,
    normal: CPU_MISS_RATE_NORMAL,
    strong: CPU_MISS_RATE_STRONG,
};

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

/** Value of the opponent's `reply` for `me`, looking at my answer one move further ahead. */
const replyValue = (state: State, reply: Move, me: Owner): number => {
    const opponent = state.turn;
    const after = applyMove(state, reply).state;
    if (after.result === me) return CPU_DECIDED_VALUE;
    if (after.result === opponent) return -CPU_DECIDED_VALUE;
    const opponentGain = gain(state, after, opponent) * CPU_GAIN_WEIGHT;
    if (after.result === 'draw') return -opponentGain;
    // The opponent reached the goal as the first mover: a draw if my last reply can make one.
    if (after.lastChance) return canDraw(after) ? -opponentGain : -CPU_DECIDED_VALUE;
    const answer = Math.max(...legalMoves(after).map((move) => rateMove(after, move)));
    return -opponentGain + answer;
};

/** Value of a move for the side to move in `state`, reading the opponent's reply and my answer to it. */
export const rateMoveDeep = (state: State, move: Move): number => {
    const me = state.turn;
    const next = applyMove(state, move).state;
    if (next.result === me) return CPU_DECIDED_VALUE;
    if (next.result === other(me)) return -CPU_DECIDED_VALUE;
    const own = gain(state, next, me) * CPU_GAIN_WEIGHT;
    if (next.result === 'draw') return own;
    if (next.lastChance) return canDraw(next) ? own : CPU_DECIDED_VALUE;
    return own + Math.min(...legalMoves(next).map((reply) => replyValue(next, reply, me)));
};

export const chooseCpuMove = (
    state: State,
    random: Random = Math.random,
    level: CpuLevel = DEFAULT_CPU_LEVEL,
): Move => {
    const moves = legalMoves(state);
    const pick = (list: Move[]) => list[Math.floor(random() * list.length)];
    if (random() < MISS_RATES[level]) return pick(moves);
    const rate = level === 'strong' ? rateMoveDeep : rateMove;
    const rated = moves.map((move) => ({ move, value: rate(state, move) }));
    const best = Math.max(...rated.map((r) => r.value));
    return pick(rated.filter((r) => r.value === best).map((r) => r.move));
};
