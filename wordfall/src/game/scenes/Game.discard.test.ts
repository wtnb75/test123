// Discarding a panel that completes a word plays the same completion effects as picking the letter that
// completes it (docs/spec.md "完成", "演出・UI（Game）"). Phaser cannot run in Vitest: stub what the scene
// touches on this path.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
    Scene: class {},
    Scenes: { Events: { PRE_UPDATE: 'preupdate' } },
    Scale: { Events: { RESIZE: 'resize' } },
}));

import { COMPLETE_FLASH_MS } from '../params';
import { traySlotRect } from '../logic/layout';
import { Round } from '../logic/round';
import { seq } from '../logic/testing';
import type { Word } from '../logic/words';
import { Game } from './Game';

const w = (en: string): Word => ({ en, ja: '' });

interface FakeLetter {
    ch: string;
    x: number;
    y: number;
}

type Mock = ReturnType<typeof vi.fn>;

interface GameInternals {
    round: Round;
    height: number;
    guard: { active: boolean };
    letters: FakeLetter[];
    shownTime: number;
    shownScore: number;
    cameras: { main: { flash: (ms: number) => void; shake: (ms: number, intensity: number) => void } };
    refreshAfterTrayChange: () => void;
    updateHud: () => void;
    spawnGhost: (row: number, word: Word) => void;
    spawnPop: (k: number, label: string) => void;
    bumpTime: () => void;
    flyLetter: (letter: FakeLetter, trayBefore: number) => void;
    destroyLetter: (letter: FakeLetter) => void;
    onPointer: (p: { x: number; y: number }) => void;
    onKey: (key: string) => void;
}

interface Harness {
    internals: GameInternals;
    flash: Mock;
    ghost: Mock;
    pop: Mock;
    bump: Mock;
    fly: Mock;
}

const HEIGHT = 528;

const teaRound = (tray: string[]): Round => {
    const r = new Round(seq(0));
    r.targets = [w('TEA'), w('DOG'), w('SUN')];
    r.tray = [...tray];
    return r;
};

const makeGame = (round: Round, letters: FakeLetter[] = []): Harness => {
    const game = new Game();
    const internals = game as unknown as GameInternals;
    const flash = vi.fn();
    const ghost = vi.fn();
    const pop = vi.fn();
    const bump = vi.fn();
    const fly = vi.fn();
    internals.round = round;
    internals.height = HEIGHT;
    internals.guard = { active: false };
    internals.letters = letters;
    internals.shownTime = 60;
    internals.shownScore = 0;
    internals.refreshAfterTrayChange = vi.fn();
    internals.updateHud = vi.fn();
    internals.spawnGhost = ghost;
    internals.spawnPop = pop;
    internals.bumpTime = bump;
    internals.flyLetter = fly;
    internals.destroyLetter = vi.fn();
    internals.cameras = { main: { flash, shake: vi.fn() } };
    return { internals, flash, ghost, pop, bump, fly };
};

const slotCentre = (slot: number) => {
    const r = traySlotRect(slot, HEIGHT);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
};

const ghostCalls = (h: Harness): Array<[number, string]> =>
    h.ghost.mock.calls.map(([row, word]) => [row as number, (word as Word).en]);

describe('Game discard completion effects', () => {
    it('a tap on the tray that discards TE completes TEA with the same effects as picking its last letter', () => {
        const letter: FakeLetter = { ch: 'T', x: 100, y: 200 };
        const pickedRound = teaRound(['EA']);
        const picked = makeGame(pickedRound, [letter]);
        picked.internals.onPointer({ x: letter.x, y: letter.y });

        const tappedRound = teaRound(['TE', 'EA', 'T']);
        const tapped = makeGame(tappedRound);
        tapped.internals.onPointer(slotCentre(0));

        expect(tappedRound.score).toBe(pickedRound.score);
        expect(tappedRound.completedWords).toEqual(pickedRound.completedWords);
        expect(tapped.flash.mock.calls).toEqual(picked.flash.mock.calls);
        expect(tapped.flash).toHaveBeenCalledWith(COMPLETE_FLASH_MS);
        expect(ghostCalls(tapped)).toEqual(ghostCalls(picked));
        expect(ghostCalls(tapped)).toEqual([[0, 'TEA']]);
        expect(tapped.pop.mock.calls).toEqual(picked.pop.mock.calls);
        expect(tapped.pop.mock.calls).toEqual([[0, '+30  +3s']]);
        expect(tapped.bump.mock.calls).toEqual(picked.bump.mock.calls);
        expect(tapped.bump).toHaveBeenCalledTimes(1);
        expect(tapped.fly).not.toHaveBeenCalled(); // no picked letter to fly
        expect(picked.fly).toHaveBeenCalledTimes(1);
    });

    it('Backspace discarding TE completes TEA with the same effects as picking its last letter', () => {
        const letter: FakeLetter = { ch: 'T', x: 100, y: 200 };
        const pickedRound = teaRound(['EA']);
        const picked = makeGame(pickedRound, [letter]);
        picked.internals.onPointer({ x: letter.x, y: letter.y });

        const keyedRound = teaRound(['EA', 'T', 'TE']);
        const keyed = makeGame(keyedRound);
        keyed.internals.onKey('Backspace');

        expect(keyedRound.score).toBe(pickedRound.score);
        expect(keyedRound.completedWords).toEqual(pickedRound.completedWords);
        expect(keyed.flash.mock.calls).toEqual(picked.flash.mock.calls);
        expect(ghostCalls(keyed)).toEqual(ghostCalls(picked));
        expect(keyed.pop.mock.calls).toEqual(picked.pop.mock.calls);
        expect(keyed.bump.mock.calls).toEqual(picked.bump.mock.calls);
        expect(keyed.fly).not.toHaveBeenCalled();
    });

    it('a discard that completes nothing plays no completion effect', () => {
        const round = teaRound(['EA', 'N', 'X']);
        const h = makeGame(round);
        h.internals.onPointer(slotCentre(1)); // discard N
        expect(round.tray).toEqual(['EA', 'X']);
        expect(h.flash).not.toHaveBeenCalled();
        expect(h.ghost).not.toHaveBeenCalled();
        expect(h.pop).not.toHaveBeenCalled();
        expect(h.bump).not.toHaveBeenCalled();
    });
});
