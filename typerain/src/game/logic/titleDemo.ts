// The Title demo (docs/spec/title-demo.md): a scripted loop showing a typed word clearing, a word landing
// on the floor and losing a life, and a gold word giving the life back. Built on the shared title-demo flow.
import type { DemoGame, DemoOptions, PlayResult } from 'title-demo';
import {
    CHAR_W,
    DEMO_FIELD_TOP_PAD,
    DEMO_HEART_STEP,
    DEMO_HEART_Y_OFFSET,
    DEMO_KEY_BOTTOM_PAD,
    DEMO_KEY_H,
    DEMO_KEY_W,
    DEMO_SIDE_W,
    GOLD_HEAL,
    LIVES,
    MARGIN,
    WORD_H,
} from '../params';
import { titleLayout } from './layout';
import { scoreFor } from './scoring';

export const DEMO_CLEAR_WORD = 'cat';
export const DEMO_FLOOR_WORD = 'dog';
export const DEMO_GOLD_WORD = 'key';
/** One beat per scripted word: clear, floor, gold. */
export const DEMO_ROUNDS = 3;
export const DEMO_STEP_MS = 450;
export const DEMO_WAIT_MS = 600;
export const DEMO_FADE_MS = 350;
/** Steps from a word's spawn to the step a floor word lands (its fall progress reaches 1). */
export const DEMO_FALL_STEPS = 4;
export const DEMO_FALL_MS = DEMO_STEP_MS * DEMO_FALL_STEPS;

export const TITLE_DEMO_OPTIONS: DemoOptions = {
    rounds: DEMO_ROUNDS,
    timing: { stepMs: DEMO_STEP_MS, waitMs: DEMO_WAIT_MS, fadeMs: DEMO_FADE_MS },
};

export interface DemoWord {
    text: string;
    gold: boolean;
    typed: number;
}

export interface TitleDemoState {
    /** The beat being played (0 clear, 1 floor, 2 gold); reaches DEMO_ROUNDS when the run is done. */
    beat: number;
    word: DemoWord | null;
    lives: number;
    score: number;
    combo: number;
    cleared: number;
}

export type DemoAction =
    | { kind: 'spawn'; text: string; gold: boolean }
    | { kind: 'key'; ch: string }
    | { kind: 'hold' }
    | { kind: 'land' };

export type DemoDetail =
    | { kind: 'spawn'; word: DemoWord }
    | { kind: 'key'; word: DemoWord; ch: string }
    | { kind: 'clear'; word: DemoWord; ch: string; points: number; heal: number; livesBefore: number; livesAfter: number; score: number }
    | { kind: 'hold'; word: DemoWord | null }
    | { kind: 'land'; word: DemoWord; livesBefore: number; livesAfter: number; score: number };

const copy = (word: DemoWord): DemoWord => ({ ...word });
const keyActions = (text: string): DemoAction[] => [...text].map((ch) => ({ kind: 'key' as const, ch }));

/** The actions of one beat: spawn, then either the keys of the word or holds down to the floor and `land`. */
export function demoPlan(beat: number): DemoAction[] {
    if (beat === 0) return [{ kind: 'spawn', text: DEMO_CLEAR_WORD, gold: false }, ...keyActions(DEMO_CLEAR_WORD)];
    if (beat === 1) {
        const holds = Array.from({ length: DEMO_FALL_STEPS - 1 }, () => ({ kind: 'hold' as const }));
        return [{ kind: 'spawn', text: DEMO_FLOOR_WORD, gold: false }, ...holds, { kind: 'land' }];
    }
    if (beat === 2) return [{ kind: 'spawn', text: DEMO_GOLD_WORD, gold: true }, ...keyActions(DEMO_GOLD_WORD)];
    return [];
}

const noMove = (state: TitleDemoState): PlayResult<DemoDetail> => ({
    moved: false,
    roundDone: false,
    detail: { kind: 'hold', word: state.word ? copy(state.word) : null },
});

function demoPlay(state: TitleDemoState, action: DemoAction): PlayResult<DemoDetail> {
    if (action.kind === 'spawn') {
        state.word = { text: action.text, gold: action.gold, typed: 0 };
        return { moved: true, roundDone: false, detail: { kind: 'spawn', word: copy(state.word) } };
    }
    if (action.kind === 'hold') {
        return { moved: true, roundDone: false, detail: { kind: 'hold', word: state.word ? copy(state.word) : null } };
    }
    const word = state.word;
    if (!word) return noMove(state);
    if (action.kind === 'land') {
        const livesBefore = state.lives;
        state.lives = Math.max(0, state.lives - 1);
        state.combo = 0;
        state.word = null;
        state.beat += 1;
        return {
            moved: true,
            roundDone: true,
            detail: { kind: 'land', word: copy(word), livesBefore, livesAfter: state.lives, score: state.score },
        };
    }
    if (word.text[word.typed] !== action.ch) return noMove(state);
    word.typed += 1;
    if (word.typed < word.text.length) {
        return { moved: true, roundDone: false, detail: { kind: 'key', word: copy(word), ch: action.ch } };
    }
    const livesBefore = state.lives;
    const points = scoreFor(word.text.length, state.combo);
    state.score += points;
    state.combo += 1;
    state.cleared += 1;
    if (word.gold) state.lives = Math.min(LIVES, state.lives + GOLD_HEAL);
    const livesAfter = state.lives;
    state.word = null;
    state.beat += 1;
    return {
        moved: true,
        roundDone: true,
        detail: {
            kind: 'clear',
            word: copy(word),
            ch: action.ch,
            points,
            heal: livesAfter - livesBefore,
            livesBefore,
            livesAfter,
            score: state.score,
        },
    };
}

/** The scripted demo for the Title's `TitleDemoRunner` (no randomness; the script is fixed). */
export function createTitleDemoGame(): DemoGame<TitleDemoState, DemoAction, DemoDetail> {
    return {
        start: () => ({ beat: 0, word: null, lives: LIVES, score: 0, combo: 0, cleared: 0 }),
        plan: (state) => demoPlan(state.beat),
        play: (state, action) => demoPlay(state, action),
    };
}

// --- Layout (docs/spec/title-demo.md "画面・Scene構成") ------------------------------------------------

export interface DemoLayout {
    demoTop: number;
    demoBottom: number;
    fieldLeft: number;
    fieldRight: number;
    fieldWidth: number;
    fieldCenterX: number;
    /** y of the red floor line; a word that reaches it has its bottom edge on it. */
    floorY: number;
    /** Top y of a word when it spawns. */
    wordTop: number;
    /** Distance a word's top travels from spawn to the floor. */
    fallDistance: number;
    sideX: number;
    heartsY: number;
    /** Centres of the three heart slots (left to right). */
    heartX: number[];
    /** Centre of the keycap in the side column. */
    keyX: number;
    keyY: number;
    keyW: number;
    keyH: number;
}

export function demoLayout(width: number, height: number): DemoLayout {
    const title = titleLayout(height);
    const fieldLeft = MARGIN;
    const sideX = width - MARGIN - DEMO_SIDE_W / 2;
    const fieldRight = width - MARGIN - DEMO_SIDE_W - MARGIN;
    const wordTop = title.demoTop + DEMO_FIELD_TOP_PAD;
    const floorY = title.demoBottom;
    return {
        demoTop: title.demoTop,
        demoBottom: title.demoBottom,
        fieldLeft,
        fieldRight,
        fieldWidth: fieldRight - fieldLeft,
        fieldCenterX: (fieldLeft + fieldRight) / 2,
        floorY,
        wordTop,
        fallDistance: floorY - wordTop - WORD_H,
        sideX,
        heartsY: title.demoTop + DEMO_HEART_Y_OFFSET,
        heartX: [0, 1, 2].map((i) => sideX + (i - 1) * DEMO_HEART_STEP),
        keyX: sideX,
        keyY: title.demoBottom - DEMO_KEY_BOTTOM_PAD - DEMO_KEY_H / 2,
        keyW: DEMO_KEY_W,
        keyH: DEMO_KEY_H,
    };
}

/** Left edge of a demo word, centred in the demo field. */
export const demoWordX = (layout: DemoLayout, length: number): number =>
    layout.fieldLeft + (layout.fieldWidth - length * CHAR_W) / 2;

/** Top y of a demo word at progress p (0 at spawn, 1 with its bottom on the floor). */
export const demoWordY = (layout: DemoLayout, p: number): number => layout.wordTop + p * layout.fallDistance;

/** Fall progress (0..1) of a demo word `elapsedMs` after it spawned. */
export function demoFallProgress(elapsedMs: number): number {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
    return Math.min(1, elapsedMs / DEMO_FALL_MS);
}
