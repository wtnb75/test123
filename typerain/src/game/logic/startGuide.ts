// The first-operation guide of a new Game (docs/spec.md "Game"): a pulsing ring around the lowest word
// and a keycap with its first letter. Pure; no Phaser.
import {
    CHAR_W,
    GUIDE_ALPHA_MIN,
    GUIDE_KEY_GAP,
    GUIDE_KEY_H,
    GUIDE_KEY_W,
    GUIDE_PULSE_MS,
    GUIDE_RING_PAD,
    GUIDE_SHOW_MS,
    MARGIN,
    SCREEN_WIDTH,
    WORD_H,
} from '../params';
import { lockBandRect } from './effects';
import type { Phase, Word } from './round';
import { wordYFor } from './screen';

export interface GuideBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface StartGuideView {
    visible: boolean;
    /** 0..1 cosine pulse of the ring, the keycap press and the opacity. */
    pulse: number;
    alpha: number;
    /** First letter of the target word (empty when hidden). */
    letter: string;
    targetId: number | null;
    /** The ring around the word (left/top edges). */
    ring: GuideBox;
    /** The keycap beside the word (left/top edges). */
    key: GuideBox;
}

export interface GuideInput {
    phase: Phase;
    words: readonly Word[];
    /** True once the player has pressed a key (the guide's job is done). */
    done: boolean;
    /** Milliseconds since the Game started (frozen while paused or under the rotate notice). */
    elapsedMs: number;
    /** The play field's height in px (see `fallDistanceFor`). */
    fallDistance: number;
}

const EMPTY_BOX: GuideBox = { x: 0, y: 0, width: 0, height: 0 };
const HIDDEN: StartGuideView = {
    visible: false,
    pulse: 0,
    alpha: 0,
    letter: '',
    targetId: null,
    ring: EMPTY_BOX,
    key: EMPTY_BOX,
};

/** 0..1 cosine pulse over GUIDE_PULSE_MS; negative and large times wrap. */
export function guidePulse(elapsedMs: number): number {
    const raw = elapsedMs % GUIDE_PULSE_MS;
    const t = raw < 0 ? raw + GUIDE_PULSE_MS : raw;
    return (1 - Math.cos((2 * Math.PI * t) / GUIDE_PULSE_MS)) / 2;
}

/**
 * The guide while the run waits for its first key: shown while playing, before the first key, for
 * GUIDE_SHOW_MS from the Game's start, and while a word is on screen. It points at the lowest word (the one
 * the first letter would lock on to).
 */
export function firstMoveGuide({ phase, words, done, elapsedMs, fallDistance }: GuideInput): StartGuideView {
    if (done || phase !== 'playing' || !(elapsedMs >= 0) || elapsedMs >= GUIDE_SHOW_MS || words.length === 0) {
        return HIDDEN;
    }
    let target = words[0];
    for (const w of words) if (w.p > target.p) target = w;
    const top = wordYFor(target.p, fallDistance);
    const band = lockBandRect(target.x, target.text.length);
    const ring: GuideBox = {
        x: band.x - GUIDE_RING_PAD,
        y: top - GUIDE_RING_PAD,
        width: band.width + 2 * GUIDE_RING_PAD,
        height: WORD_H + 2 * GUIDE_RING_PAD,
    };
    const wordRight = target.x + target.text.length * CHAR_W;
    const rightX = wordRight + GUIDE_KEY_GAP;
    const keyX =
        rightX + GUIDE_KEY_W + MARGIN <= SCREEN_WIDTH ? rightX : Math.max(MARGIN, target.x - GUIDE_KEY_GAP - GUIDE_KEY_W);
    const key: GuideBox = {
        x: keyX,
        y: top + WORD_H / 2 - GUIDE_KEY_H / 2,
        width: GUIDE_KEY_W,
        height: GUIDE_KEY_H,
    };
    const pulse = guidePulse(elapsedMs);
    return {
        visible: true,
        pulse,
        alpha: GUIDE_ALPHA_MIN + (1 - GUIDE_ALPHA_MIN) * pulse,
        letter: target.text[0] ?? '',
        targetId: target.id,
        ring,
        key,
    };
}
