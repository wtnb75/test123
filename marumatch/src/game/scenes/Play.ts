import { onKeyDown, resultInputReady } from 'input';
import { Core, GameObjects, Input, Scene, Tweens } from 'phaser';
import { SceneExit } from 'scene';
import { chooseCpuMove } from '../logic/cpu';
import { type CpuLevel, DEFAULT_CPU_LEVEL } from '../logic/cpuLevel';
import { isPrimaryButton, pressAction, releaseWasMissed, fingerFor, HintMemory, isFirstTurn, newHintMemory, bannedPair, Pair, resolveRelease, selectionWhileDragging } from '../logic/interaction';
import { cpuMoves, isHumanTurn, resultLabel } from '../logic/twoPlayer';
import { PIP_X, PlayLayout, playLayout, popAnchor, resultLayout, turnBarWidth } from '../logic/layout';
import { applyMove, CPU, isSwappable, Move, newState, other, Outcome, Owner, PLAYER, State } from '../logic/rules';
import { clearFrame, clearTimeline } from '../logic/timeline';
import { nextFirst, opening } from '../logic/turnReveal';
import {
    ACTIVE_MARK_RADIUS, IDLE_MARK_RADIUS, MARK_PULSE_SCALE, MARK_X,
    CELL_SIZE, CPU_DELAY_MS, LAST_FONT, LAST_PULSE_SCALE, LAST_X, MOVE_ANIM_MS, ORB_SIZE, PIP_SIZE, PIP_STROKE, PLACE_START_SCALE, RESULT_DELAY_MS, RESULT_LABEL_FONT,
    RESULT_MARK_GAP, RESULT_MARK_RADIUS, RESULT_NEXT_MARK_RADIUS,
    SCREEN_WIDTH, TURN_COUNT_FONT, TURN_LIMIT, WIN_SCORE,
    LAST_FRAME_WIDTH, PIP_POP_MS, PIP_POP_SCALE, SHAKE_MS, SHAKE_PX, TURN_BAND_ALPHA, TURN_BAND_HEIGHT,
    TURN_BAR_HEIGHT, LAST_PULSE_MS, TILE_MARGIN,
    START_REVEAL_PULSE_MS, START_REVEAL_PULSE_SCALE, START_REVEAL_RADIUS,
} from '../params';
import { ACCENT, ACCENT_TEXT, addBanMark, addButton, addFinger, addLabel, addMark, addRevealMark, applyScreenSize, COLOR, TILE_COLOR } from './ui';

const STONE_RADIUS = 48;
const BAR_COLOR = 0x94a3b8;
/** How far the tapping finger lifts off the cell. */
const FINGER_LIFT = 18;

/** What the score rows and the move count show. */
interface Hud {
    scores: State['scores'];
    active: Owner | null;
    turns: number;
    last: Owner | null;
}

const hudOf = (state: State): Hud => ({
    scores: state.scores,
    active: state.result ? null : state.turn,
    turns: state.turns,
    last: state.lastChance && !state.result ? state.turn : null,
});

export class Play extends Scene {
    private first: Owner = PLAYER;
    private cpuLevel: CpuLevel = DEFAULT_CPU_LEVEL;
    private twoPlayer = false;
    private state!: State;
    private layout!: PlayLayout;
    private height = 0;
    private exit!: SceneExit;
    private memory!: HintMemory;
    private busy = false;
    private selected: number | null = null;
    private press: { pointer: Input.Pointer; cell: number | null; left: boolean } | null = null;
    private tiles!: GameObjects.Container;
    private stoneLayer!: GameObjects.Container;
    private hudLayer!: GameObjects.Container;
    private hints!: GameObjects.Container;
    private effects!: GameObjects.Container;
    private revealLayer!: GameObjects.Container;
    private stones = new Map<number, GameObjects.Graphics>();
    private backLayer!: GameObjects.Container;
    private popLayer!: GameObjects.Container;
    private frameLayer!: GameObjects.Container;
    private banLayer!: GameObjects.Container;
    private shaking: { tween: Tweens.Tween; restore: () => void; cells: Pair } | null = null;

    constructor() {
        super('Play');
    }

    init(data: { first?: Owner; cpuLevel?: CpuLevel; twoPlayer?: boolean }) {
        this.first = data.first ?? PLAYER;
        this.cpuLevel = data.cpuLevel ?? DEFAULT_CPU_LEVEL;
        this.twoPlayer = data.twoPlayer ?? false;
    }

    create() {
        this.height = applyScreenSize(this).height;
        this.layout = playLayout(this.height);
        this.state = newState(this.first);
        this.exit = new SceneExit(this);
        this.memory = newHintMemory();
        this.busy = false;
        this.selected = null;
        this.press = null;
        this.stones = new Map();
        this.shaking = null;
        // Creation order is the draw order: turn band, board frame, tiles, stones, HUD, marks, effects.
        this.backLayer = this.add.container();
        this.frameLayer = this.add.container();
        this.tiles = this.add.container();
        this.stoneLayer = this.add.container();
        this.hudLayer = this.add.container();
        this.popLayer = this.add.container();
        this.banLayer = this.add.container();
        this.hints = this.add.container();
        this.effects = this.add.container();
        this.revealLayer = this.add.container();

        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.on('pointerupoutside', this.onUp, this);
        this.game.events.on(Core.Events.BLUR, this.dropPress, this);
        this.game.events.on(Core.Events.HIDDEN, this.dropPress, this);
        this.events.once('shutdown', () => {
            this.game.events.off(Core.Events.BLUR, this.dropPress, this);
            this.game.events.off(Core.Events.HIDDEN, this.dropPress, this);
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointermove', this.onMove, this);
            this.input.off('pointerup', this.onUp, this);
            this.input.off('pointerupoutside', this.onUp, this);
        });
        this.showStartReveal();

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Play' },
                state: { get: () => this.state },
                busy: { get: () => this.busy },
                cells: { get: () => this.state.board.map((_, i) => this.layout.cell(i)) },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private canAct() {
        return !this.busy && isHumanTurn(this.state, this.twoPlayer);
    }

    /** Shows who moves first before the board appears; no input and no CPU move until it ends. */
    private showStartReveal() {
        this.busy = true;
        const { x, y } = this.layout.reveal;
        const mark = addRevealMark(this, x, y, this.first, START_REVEAL_RADIUS);
        this.revealLayer.add(mark);
        this.tweens.add({
            targets: mark,
            scale: START_REVEAL_PULSE_SCALE,
            duration: START_REVEAL_PULSE_MS,
            yoyo: true,
            repeat: -1,
        });
        const { revealEndMs, cpuFirstMoveMs } = opening(this.first, this.twoPlayer);
        this.time.delayedCall(revealEndMs, () => {
            this.clear(this.revealLayer);
            // The CPU's first move is already scheduled: keep the board closed while it waits.
            this.busy = cpuFirstMoveMs !== null;
            this.drawBoard();
        });
        if (cpuFirstMoveMs !== null) {
            this.time.delayedCall(cpuFirstMoveMs, () => this.play(chooseCpuMove(this.state, Math.random, this.cpuLevel)));
        }
    }

    private cellAt(pointer: Input.Pointer): number | null {
        return this.layout.cellAt({ x: pointer.x, y: pointer.y });
    }

    private onDown(pointer: Input.Pointer) {
        if (!this.canAct()) return;
        const action = pressAction(this.press?.pointer ?? null, pointer);
        if (action === 'ignore') return;
        if (action === 'restart') this.dropPress();
        this.press = { pointer, cell: this.cellAt(pointer), left: false };
        if (this.shaking?.cells.includes(this.press.cell as number)) this.stopShake();
    }

    private onMove(pointer: Input.Pointer) {
        const press = this.press;
        if (!press || press.pointer !== pointer) return;
        if (releaseWasMissed(pointer)) {
            this.dropPress();
            return;
        }
        if (press.cell === null) return;
        const stone = this.stones.get(press.cell);
        if (!stone) return;
        stone.setPosition(pointer.x, pointer.y);
        this.stoneLayer.bringToTop(stone);
        if (!press.left && this.cellAt(pointer) !== press.cell) {
            // Now a drag: drop another stone's selection and the hints.
            press.left = true;
            const kept = selectionWhileDragging(this.selected, press.cell);
            if (this.selected !== null && kept === null) this.stones.get(this.selected)?.setScale(1);
            this.selected = kept;
            this.clear(this.hints);
        }
    }

    private onUp(pointer: Input.Pointer) {
        const press = this.press;
        if (!press || press.pointer !== pointer) return;
        if (!isPrimaryButton(pointer)) return;
        this.press = null;
        if (!this.canAct()) return;
        if (pointer.wasCanceled) {
            this.selected = null;
            this.drawBoard();
            return;
        }
        const { selected, move, shake } = resolveRelease(this.state, this.selected, press.cell, this.cellAt(pointer));
        if (move && this.selected !== null) this.stones.get(this.selected)?.setScale(1);
        this.selected = selected;
        if (move) {
            this.play(move);
            return;
        }
        this.drawBoard();
        if (shake) this.shake(shake);
    }

    private shake(cells: Pair) {
        this.stopShake();
        // The stones are looked up every time: a redraw replaces them.
        const move = (offset: number) => cells.forEach((cell) => {
            this.stones.get(cell)?.setX(this.layout.cell(cell).x + offset);
        });
        const tween = this.tweens.addCounter({
            from: 0,
            to: 1,
            duration: SHAKE_MS,
            onUpdate: (counter) => move(Math.sin((counter.getValue() ?? 0) * Math.PI * 4) * SHAKE_PX),
            onComplete: () => this.stopShake(),
        });
        this.shaking = { tween, restore: () => move(0), cells };
    }

    private stopShake() {
        const shaking = this.shaking;
        if (!shaking) return;
        this.shaking = null;
        shaking.tween.remove();
        shaking.restore();
    }

    /** Forgets a press without acting on it, with the selection it may have carried. */
    private dropPress() {
        if (!this.press) return;
        this.press = null;
        this.selected = null;
        if (this.canAct()) this.drawBoard();
    }

    /** Shows the current state and lets the side to move act. */
    private proceed() {
        this.busy = false;
        this.drawBoard();
        if (this.state.result) {
            this.busy = true;
            this.time.delayedCall(RESULT_DELAY_MS, () => this.showResult());
        } else if (cpuMoves(this.state, this.twoPlayer)) {
            this.busy = true;
            this.time.delayedCall(CPU_DELAY_MS, () => this.play(chooseCpuMove(this.state, Math.random, this.cpuLevel)));
        }
    }

    private play(move: Move) {
        const before = this.state;
        const outcome = applyMove(before, move);
        this.busy = true;
        this.selected = null;
        this.state = outcome.state;
        this.stopShake();
        this.clear(this.popLayer);
        this.clear(this.banLayer);
        if (move.kind === 'swap' && before.turn === PLAYER) this.memory.hasSwapped = true;
        this.clear(this.hints);
        for (const tile of this.tiles.list as GameObjects.Rectangle[]) {
            this.tweens.killTweensOf(tile);
            tile.setAlpha(1);
        }
        this.drawHud({ ...hudOf(before), turns: outcome.state.turns });

        if (move.kind === 'place') {
            const at = this.layout.cell(move.at);
            const stone = this.addStone(move.at, at.x, at.y, before.turn).setScale(PLACE_START_SCALE);
            this.tweens.add({ targets: stone, scale: 1, duration: MOVE_ANIM_MS, ease: 'Back.Out' });
        } else {
            for (const [from, to] of [[move.a, move.b], [move.b, move.a]]) {
                const stone = this.stones.get(from)!;
                const end = this.layout.cell(to);
                // A dragged stone slides on from where it was dropped.
                stone.setScale(1);
                this.tweens.add({ targets: stone, x: end.x, y: end.y, duration: MOVE_ANIM_MS });
            }
        }
        this.time.delayedCall(MOVE_ANIM_MS, () => this.resolve(before, outcome));
    }

    private resolve(before: State, outcome: Outcome) {
        if (outcome.lines.length === 0) {
            this.proceed();
            return;
        }
        this.drawStones(outcome.placed);
        const timeline = clearTimeline(outcome.lines, before.scores);
        for (const { cells } of outcome.lines) {
            const a = this.layout.cell(cells[0]);
            const b = this.layout.cell(cells[cells.length - 1]);
            this.effects.add(this.add.graphics().lineStyle(16, ACCENT, 1).lineBetween(a.x, a.y, b.x, b.y));
        }
        const orbs = timeline.orbs.map(({ owner, from, slot }) => {
            const start = this.layout.cell(from);
            const orb = this.add.circle(start.x, start.y, ORB_SIZE / 2, COLOR[owner]).setVisible(false);
            this.effects.add(orb);
            return { owner, slot, start, orb, landed: false };
        });
        const stones = timeline.cells.map((cell) => {
            const { x, y } = this.layout.cell(cell);
            const flash = this.add.circle(x, y, STONE_RADIUS, 0xffffff, 0.7).setVisible(false);
            this.stoneLayer.add(flash);
            return { stone: this.stones.get(cell)!, flash };
        });
        const draw = (elapsed: number) => {
            const frame = clearFrame(timeline, elapsed);
            for (const flying of orbs) {
                if (flying.landed) continue;
                const { orb, owner, slot, start } = flying;
                orb.setVisible(frame.orbShown).setPosition(
                    start.x + (PIP_X[slot] - start.x) * frame.orbProgress,
                    start.y + (this.layout.rowY(owner) - start.y) * frame.orbProgress,
                );
                if (frame.orbArrived) {
                    flying.landed = true;
                    orb.setVisible(false);
                    this.popSlot(owner, slot);
                }
            }
            for (const { stone, flash } of stones) {
                flash.setVisible(frame.vanishing).setScale(frame.stoneScale);
                stone.setScale(frame.stoneScale);
            }
        };
        this.tweens.addCounter({
            from: 0,
            to: timeline.endMs,
            duration: timeline.endMs,
            onUpdate: (counter) => draw(counter.getValue() ?? 0),
            onComplete: () => {
                draw(timeline.endMs);
                this.clear(this.effects);
                this.proceed();
            },
        });
    }

    /** The filled slot pops and then stays over the row until the next move. */
    private popSlot(owner: Owner, slot: number) {
        const { x, originX } = popAnchor(slot);
        const pip = this.add.circle(x, this.layout.rowY(owner), PIP_SIZE / 2, COLOR[owner])
            .setOrigin(originX, 0.5)
            .setStrokeStyle(PIP_STROKE, COLOR[owner])
            .setScale(PIP_POP_SCALE);
        this.popLayer.add(pip);
        this.tweens.add({ targets: pip, scale: 1, duration: PIP_POP_MS });
    }

    private addStone(cell: number, x: number, y: number, owner: Owner) {
        const stone = addMark(this, x, y, owner, STONE_RADIUS);
        this.stoneLayer.add(stone);
        this.stones.set(cell, stone);
        return stone;
    }

    private drawStones(board: State['board']) {
        this.stoneLayer.removeAll(true);
        this.stones.clear();
        board.forEach((owner, i) => {
            const { x, y } = this.layout.cell(i);
            if (owner) this.addStone(i, x, y, owner);
        });
    }

    private drawBoard() {
        const yourTurn = isHumanTurn(this.state, this.twoPlayer);
        this.clear(this.tiles);
        this.clear(this.stoneLayer);
        this.clear(this.hints);
        this.clear(this.banLayer);
        this.state.board.forEach((owner, i) => {
            const { x, y } = this.layout.cell(i);
            const tile = this.add.rectangle(x, y, CELL_SIZE - TILE_MARGIN * 2, CELL_SIZE - TILE_MARGIN * 2, TILE_COLOR);
            this.tiles.add(tile);
            // Each side's first move: pulse the empty cells.
            if (yourTurn && !owner && isFirstTurn(this.state, this.twoPlayer)) {
                this.tweens.add({ targets: tile, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
            }
        });
        this.drawStones(this.state.board);
        this.drawHud(hudOf(this.state));
        if (yourTurn && this.selected !== null) this.drawArrows(this.selected);
        this.drawBan();
        this.drawFinger();
    }

    private drawBan() {
        if (!this.canAct()) return;
        const pair = bannedPair(this.state);
        if (!pair) return;
        const [a, b] = pair.map((cell) => this.layout.cell(cell));
        this.banLayer.add(addBanMark(this, (a.x + b.x) / 2, (a.y + b.y) / 2));
    }

    /** Destroys a layer's objects together with their tweens. */
    private clear(layer: GameObjects.Container) {
        for (const child of layer.list) this.tweens.killTweensOf(child);
        layer.removeAll(true);
    }

    private drawHud(hud: Hud) {
        this.clear(this.backLayer);
        this.clear(this.frameLayer);
        this.clear(this.hudLayer);
        if (hud.active !== null) {
            this.backLayer.add(this.add.rectangle(SCREEN_WIDTH / 2, this.layout.rowY(hud.active), SCREEN_WIDTH,
                TURN_BAND_HEIGHT, COLOR[hud.active], TURN_BAND_ALPHA));
        }
        const width = turnBarWidth(hud.turns);
        if (width > 0) {
            const { x, y } = this.layout.bar;
            this.hudLayer.add(this.add.rectangle(x, y, width, TURN_BAR_HEIGHT, BAR_COLOR).setOrigin(0, 0.5));
        }
        for (const owner of [CPU, PLAYER] as const) {
            const y = this.layout.rowY(owner);
            const active = hud.active === owner;
            const mark = addMark(this, MARK_X, y, owner, active ? ACTIVE_MARK_RADIUS : IDLE_MARK_RADIUS).setAlpha(active ? 1 : 0.4);
            this.hudLayer.add(mark);
            if (active) this.tweens.add({ targets: mark, scale: MARK_PULSE_SCALE, duration: 450, yoyo: true, repeat: -1 });
            for (let i = 0; i < WIN_SCORE; i++) {
                const pip = this.add.circle(PIP_X[i], y, PIP_SIZE / 2).setStrokeStyle(PIP_STROKE, COLOR[owner]);
                if (i < hud.scores[owner]) pip.setFillStyle(COLOR[owner]);
                this.hudLayer.add(pip);
            }
        }
        const count = `${hud.turns} / ${TURN_LIMIT}`;
        this.hudLayer.add(addLabel(this, SCREEN_WIDTH / 2, this.layout.countY, count, TURN_COUNT_FONT, '#94a3b8'));
        if (hud.last !== null) {
            const last = addLabel(this, LAST_X, this.layout.rowY(hud.last), 'LAST', LAST_FONT, ACCENT_TEXT);
            this.hudLayer.add(last);
            this.tweens.add({ targets: last, scale: LAST_PULSE_SCALE, duration: LAST_PULSE_MS, yoyo: true, repeat: -1 });
            const { x, y, size } = this.layout.board;
            const inset = LAST_FRAME_WIDTH / 2;
            const frame = this.add.graphics().lineStyle(LAST_FRAME_WIDTH, COLOR[hud.last], 1)
                .strokeRect(x + inset, y + inset, size - LAST_FRAME_WIDTH, size - LAST_FRAME_WIDTH);
            this.frameLayer.add(frame);
            this.tweens.add({ targets: frame, alpha: 0.3, duration: LAST_PULSE_MS, yoyo: true, repeat: -1 });
        }
    }

    private drawArrows(from: number) {
        this.stones.get(from)?.setScale(1.25);
        const a = this.layout.cell(from);
        this.state.board.forEach((_, to) => {
            if (!isSwappable(this.state, from, to)) return;
            const b = this.layout.cell(to);
            const arrow = this.add.triangle((a.x + b.x) / 2, (a.y + b.y) / 2, 0, 0, 36, 18, 0, 36, ACCENT)
                .setRotation(Math.atan2(b.y - a.y, b.x - a.x));
            this.hints.add(arrow);
        });
    }

    private drawFinger() {
        const hint = fingerFor(this.state, this.selected, this.memory, this.twoPlayer);
        if (!hint) return;
        const from = this.layout.cell(hint.kind === 'tap' ? hint.at : hint.from);
        const finger = addFinger(this, from.x, from.y);
        this.hints.add(finger);
        if (hint.kind === 'tap') {
            finger.setPosition(from.x + FINGER_LIFT, from.y + FINGER_LIFT);
            this.tweens.add({
                targets: finger,
                x: from.x,
                y: from.y,
                duration: 450,
                yoyo: true,
                repeat: -1,
                // Called once for each tweened property: ripple for one of them only.
                onYoyo: (_tween: Tweens.Tween, _target: unknown, key: string) => {
                    if (key === 'x') this.ripple(from.x, from.y);
                },
            });
            return;
        }
        this.memory.swapHintTurn = this.state.turns;
        const to = this.layout.cell(hint.to);
        this.tweens.add({ targets: finger, x: to.x, y: to.y, duration: 800, hold: 250, repeatDelay: 400, repeat: -1 });
    }

    /** A ring spreading from the fingertip as it touches. */
    private ripple(x: number, y: number) {
        const ring = this.add.circle(x, y, 40).setStrokeStyle(6, 0xffffff).setScale(0.3);
        this.hints.addAt(ring, 0);
        this.tweens.add({ targets: ring, scale: 1.5, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
    }

    private showResult() {
        const { result } = this.state;
        if (!result) return;
        const layout = resultLayout(this.height);
        const cx = SCREEN_WIDTH / 2;
        this.add.rectangle(cx, this.height / 2, SCREEN_WIDTH, this.height, 0x020617, 0.8);
        const winners: Owner[] = result === 'draw' ? [PLAYER, CPU] : [result];
        winners.forEach((owner, i) => {
            addMark(this, cx + (i - (winners.length - 1) / 2) * RESULT_MARK_GAP, layout.marksY, owner, RESULT_MARK_RADIUS);
        });
        addLabel(this, cx, layout.labelY, resultLabel(result, this.twoPlayer), RESULT_LABEL_FONT);

        const shownAt = this.time.now;
        // The other side moves first in the next game.
        const ready = () => resultInputReady(this.time.now - shownAt);
        const retry = () => {
            if (ready()) this.exit.to('Play', { first: other(this.first), cpuLevel: this.cpuLevel, twoPlayer: this.twoPlayer });
        };
        const toTitle = () => {
            if (ready()) this.exit.to('Title');
        };
        addButton(this, cx, layout.retryY, 'RETRY', retry, ready);
        addButton(this, cx, layout.titleY, 'TITLE', toTitle, ready);
        // The next game's first side: the other side moves first after RETRY.
        addMark(this, layout.next.x, layout.next.y, nextFirst(this.first), RESULT_NEXT_MARK_RADIUS);
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') retry();
        });
    }
}
