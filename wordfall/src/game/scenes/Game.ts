import { Scenes, Scene, type GameObjects, type Input, type Time, type Tweens } from 'phaser';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import {
    COLUMNS,
    COMPLETE_FLASH_MS,
    FONT_HINT,
    FONT_HUD,
    FONT_LETTER,
    FONT_MEANING,
    FONT_MEANING_SPELL,
    FONT_POP,
    FONT_TARGET,
    FONT_TRAY,
    FULL_RIM_MS,
    FULL_SHAKE_INTENSITY,
    FULL_SHAKE_MS,
    HUD_Y,
    LETTER_SIZE,
    MEANING_OFFSET,
    NEAR_RIM_W,
    PANEL_RATIO,
    REACH_HALO_PAD,
    REACH_RIM_W,
    REACH_ROW_DY,
    REACH_ROW_H,
    REACH_ROW_PAD,
    REACH_ROW_RIM_W,
    RESULT_DELAY,
    SCREEN_WIDTH,
    SPAWN_INTERVAL_MS,
    TARGET_LETTER_STEP,
    TARGET_ROW_STEP,
    TARGET_Y0,
    TRAY_CAPACITY,
} from '../params';
import {
    haloAlpha,
    NO_CUE,
    nextReachClock,
    pulse,
    reachScale,
    rowRimAlpha,
    type CueState,
} from '../logic/chance';
import {
    bumpTween,
    effectCounts,
    flyPlan,
    ghostTween,
    isLowTime,
    multiPopText,
    popText,
    popTween,
    shouldBumpTime,
    type EffectCounts,
} from '../logic/effects';
import { fallDistance, hasLanded, stepSpawn } from '../logic/falling';
import { cueFor, modeOf, panelRatioFor, targetFaces, type Mode } from '../logic/mode';
import { planSpawn } from '../logic/panel';
import {
    createPause,
    PAUSE_DIM_ALPHA,
    PAUSE_HINT,
    PAUSE_HINT_COLOR,
    PAUSE_HINT_OFFSET_Y,
    PAUSE_HINT_SIZE,
    PAUSE_LAYER_DEPTH,
    PAUSE_TITLE,
    PAUSE_TITLE_COLOR,
    PAUSE_TITLE_OFFSET_Y,
    PAUSE_TITLE_SIZE,
    pauseKeyDown,
    acceptPointerDown,
} from '../logic/pause';
import { columnX, fieldGeometry, panelBandW, panelX, traySlotAt, traySlotRect, type FieldGeometry } from '../logic/layout';
import { buildResultList } from '../logic/results';
import { Round, type DiscardResult, type PickResult } from '../logic/round';
import { scoreFor } from '../logic/scoring';
import { letterAtPoint, lowestLetterWithChar, type FallingLetter } from '../logic/targeting';
import { isPanel } from '../logic/tray';
import { WORDS, type Word } from '../logic/words';
import {
    addLabel,
    applyScreenSize,
    BG_COLOR,
    COLOR,
    DEPTH,
    MONO_FONT,
    POP_STROKE_WIDTH,
    RotateGuard,
    SLOT_STROKE,
    UI_FONT,
    wordbook,
} from './ui';

type CueStyle = 'none' | 'near' | 'reach';

/** A pick or discard that changed the tray (the results that carry completed words and rows). */
type TrayChangeResult = Extract<PickResult | DiscardResult, { kind: 'picked' | 'discarded' }>;

/** What a single letter shows for the aim cue; a panel has none. */
interface CueParts {
    /** Thin white rim (near letter) and thick one (reach letter), both inside the tile; hidden by default. */
    nearRim: GameObjects.Rectangle;
    reachRim: GameObjects.Rectangle;
    /** Glow behind a reach letter; follows the tile's y while visible. */
    halo: GameObjects.Rectangle;
}

/** A falling single letter, or a panel (`ch` is its whole text and `span` its letter count). */
interface Letter extends FallingLetter {
    /** Left column, and how many columns it spans. */
    col: number;
    span: number;
    obj: GameObjects.Container;
    cueParts?: CueParts;
    style: CueStyle;
}

/** A target row's Text objects: its letters (and which are green now) and the meaning line. */
interface TargetRowView {
    en: string;
    letters: GameObjects.Text[];
    matched: boolean[];
    meaning: GameObjects.Text;
}

interface TraySlotView {
    box: GameObjects.Rectangle;
    label: GameObjects.Text;
    /** The letter shown ('' when empty). */
    ch: string;
}

export class Game extends Scene {
    private round!: Round;
    private geom!: FieldGeometry;
    private height = 0;
    private letters: Letter[] = [];
    private spawnAcc = 0;
    private endElapsed = 0;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private scoreText!: GameObjects.Text;
    private timeText!: GameObjects.Text;
    private targetRows: TargetRowView[] = [];
    private traySlots: TraySlotView[] = [];
    private shownScore = -1;
    private shownTime = -1;
    private timeBump?: Tweens.Tween;
    private rimTimer?: Time.TimerEvent;
    private cue: CueState = NO_CUE;
    /** ms since the reach set became non-empty; -1 while it is empty. */
    private reachClock = -1;
    private rowRims: GameObjects.Rectangle[] = [];
    private panelRatio = PANEL_RATIO;
    private mode: Mode = 'normal';
    /** Shared auto-pause state, recreated on every play start (docs/spec/pause.md). */
    private pause = createPause();
    /** Veil and texts shown over everything while auto-paused. */
    private pauseLayer!: GameObjects.Container;
    /** Whether the pause's freeze was applied to timers and tweens (compared on every frame). */
    private pauseApplied = false;
    /** Seconds to advance the game by this frame, set in `onPreUpdate` (0 while paused). */
    private frameDt = 0;

    constructor() {
        super('Game');
    }

    create(data?: { mode?: Mode }) {
        this.mode = modeOf(data);
        // The logical size is re-decided every time a play starts, and kept until its Result.
        const size = applyScreenSize(this);
        this.height = size.height;
        this.geom = fieldGeometry(size.height);
        this.round = new Round(Math.random);
        let panelRatio = PANEL_RATIO; // the Scene instance is reused: decided anew for every play
        if (import.meta.env.DEV) {
            // Dev-only QA aid: `?qatime=<seconds>` shortens the clock (set before the HUD is first drawn).
            const qaTime = Number(new URLSearchParams(window.location.search).get('qatime'));
            if (qaTime > 0) this.round.timeLeft = qaTime;
            // `?qapanel=<ratio>` replaces the panel chance (0 = no panels, 1 = every spawn tries a panel).
            const qaPanel = new URLSearchParams(window.location.search).get('qapanel');
            if (qaPanel && !Number.isNaN(Number(qaPanel))) panelRatio = Number(qaPanel);
        }
        this.panelRatio = panelRatioFor(this.mode, panelRatio);
        this.letters = [];
        this.spawnAcc = 0;
        this.endElapsed = 0;
        this.shownScore = -1;
        this.shownTime = -1;
        this.timeBump = undefined; // the Scene instance is reused: nothing from the last play survives
        this.rimTimer = undefined;
        this.cue = NO_CUE;
        this.reachClock = -1;
        this.rowRims = []; // the Scene instance is reused: the last play's frames are gone
        this.pause = createPause();
        this.pauseApplied = false;
        this.frameDt = 0;
        this.time.paused = false;
        this.cameras.main.setBackgroundColor(BG_COLOR);

        this.scoreText = this.add
            .text(10, HUD_Y, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD}px`, color: COLOR.text })
            .setOrigin(0, 0)
            .setDepth(DEPTH.hud);
        this.timeText = this.add
            .text(SCREEN_WIDTH - 10, HUD_Y, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD}px`, color: COLOR.text })
            .setOrigin(1, 0)
            .setDepth(DEPTH.hud);
        this.add.rectangle(SCREEN_WIDTH / 2, this.geom.floorY, SCREEN_WIDTH, 2, COLOR.floor);
        addLabel(this, SCREEN_WIDTH / 2, this.geom.hintY, 'トレイの文字をタップで捨てる', FONT_HINT, COLOR.muted);
        this.targetRows = [];
        this.buildTray();
        this.buildRowRims();
        this.refreshTargets();
        this.refreshTray();
        this.refreshCue();
        this.updateHud();
        this.createPauseLayer();
        bindPauseTriggers(this, this.pause);

        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        this.input.on('pointerdown', this.onPointer, this);
        onKeyDown(this, (key) => this.onKey(key));
        this.events.on(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onPointer, this);
            this.events.off(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
        });

        this.spawn(); // the first letter appears when play starts

        if (import.meta.env.DEV) {
            // Dev-only QA hook: a read-only view of the play.
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Game' },
                mode: { get: () => this.mode },
                faces: { get: () => this.targetRows.map((r) => r.letters.map((t) => t.text).join('')) },
                phase: { get: () => this.round.phase },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                timeLeft: { get: () => this.round.timeLeft },
                score: { get: () => this.round.score },
                tray: { get: () => [...this.round.tray] },
                targets: { get: () => this.round.targets.map((t) => t.en) },
                letters: { get: () => this.letters.map((l) => ({ ch: l.ch, x: l.x, y: l.y, style: l.style })) },
                cue: {
                    get: () => ({
                        reach: [...this.cue.reach],
                        reachRows: [...this.cue.reachRows],
                        near: [...this.cue.near],
                    }),
                },
                guard: { get: () => this.guard.active },
                paused: { get: () => this.pause.isPaused },
                // Fixes the three words and the tray (e.g. `set(['CAT', 'CUP', 'DOG'], ['UP', 'A', 'T'])`) so a
                // scenario can check one hand-worked pick without waiting for the right letters to fall.
                set: {
                    value: (words: string[], tray: string[]) => {
                        this.round.targets = words.map((en) => WORDS.find((w) => w.en === en) ?? { en, ja: '' });
                        this.round.tray = [...tray];
                        this.refreshAfterTrayChange();
                    },
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    /**
     * Runs before the Scene's Clock and Tween updates, so a pause applies on its first frame (no timer or
     * tween ticks while paused) and a resumed frame advances everything normally.
     */
    private onPreUpdate = (_time: number, delta: number) => {
        this.frameDt = this.pause.frame(delta);
        this.syncPause();
    };

    update(_time: number, _delta: number) {
        if (this.guard.active) return; // the rotate notice holds the whole Scene
        if (this.pause.isPaused) return; // time stands still; the last frame stays on screen
        const dt = this.frameDt;
        const dtMs = dt * 1000;
        if (this.round.isOver) {
            this.endElapsed += dt;
            if (this.endElapsed >= RESULT_DELAY) this.toResult();
            return;
        }
        this.round.tick(dt);
        // The TIME pulse for a drop in the warning range; not for the drop that ends the play. (Checked only when
        // the displayed seconds changed, so no object is built on most frames.)
        const shown = this.round.timeShown;
        if (
            shown !== this.shownTime &&
            shouldBumpTime({ completed: false, prevShown: this.shownTime, shown, entersEnding: this.round.isOver })
        ) {
            this.bumpTime();
        }
        this.updateHud();
        if (this.round.isOver) {
            this.clearLetters();
            this.clearCue();
            return;
        }
        if (this.reachClock >= 0) {
            this.reachClock += dtMs;
            this.pulseReach();
        }
        const due = stepSpawn(this.spawnAcc, dtMs, SPAWN_INTERVAL_MS);
        this.spawnAcc = due.accMs;
        for (let i = 0; i < due.count; i++) this.spawn();
        this.fall(dt);
    }

    /** The veil: a dark layer with the title and the hint, fixed to the logical screen. */
    private createPauseLayer() {
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: SCREEN_WIDTH / 2,
            y: this.height / 2 + offsetY,
            text: content,
            style: { fontFamily: UI_FONT, fontSize: `${fontSize}px`, color, align: 'center' as const },
        });
        this.pauseLayer = createPauseOverlay(this, {
            width: SCREEN_WIDTH,
            height: this.height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: text(PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE, PAUSE_TITLE_SIZE, PAUSE_TITLE_COLOR),
            hint: text(PAUSE_HINT_OFFSET_Y, PAUSE_HINT, PAUSE_HINT_SIZE, PAUSE_HINT_COLOR),
        });
    }

    /**
     * Shows the veil while paused and freezes timers and tweens with the game. On pause start a running
     * camera shake or flash is cut, so the still frame under the veil stays still.
     */
    private syncPause() {
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        if (paused === this.pauseApplied) return;
        this.pauseApplied = paused;
        this.time.paused = paused;
        for (const tween of this.tweens.getTweens()) {
            if (paused) tween.pause();
            else tween.resume();
        }
        if (paused) {
            this.cameras.main.shakeEffect.reset();
            this.cameras.main.flashEffect.reset();
        }
    }

    // ---- input -------------------------------------------------------------------------------------

    private onPointer(p: Input.Pointer) {
        if (!acceptPointerDown(this.pause, this.guard.active)) return; // a resume tap neither picks nor discards
        if (this.guard.active || this.round.phase !== 'playing') return;
        const slot = traySlotAt(p.x, p.y, this.height);
        if (slot >= 0) {
            this.discard(this.round.discardAt(slot));
            return;
        }
        const letter = letterAtPoint(this.letters, p.x, p.y);
        if (letter) this.take(letter);
    }

    private onKey(key: string) {
        // The pause (or the rotate notice) may take the press: a resume key is not letter input.
        if (!pauseKeyDown(this.pause, key, this.guard.active)) return;
        if (this.guard.active || this.round.phase !== 'playing') return;
        if (key === 'Backspace') {
            this.discard(this.round.discardLast());
            return;
        }
        if (!/^[a-zA-Z]$/.test(key)) return;
        const letter = lowestLetterWithChar(this.letters, key.toUpperCase());
        if (letter) this.take(letter);
    }

    private take(letter: Letter) {
        const trayBefore = this.round.tray.length;
        const result = this.round.pick(letter.ch);
        const fx = effectCounts(result);
        if (fx.shake > 0) this.cameras.main.shake(FULL_SHAKE_MS, FULL_SHAKE_INTENSITY);
        if (fx.fullHint > 0) this.showFullRim();
        if (result.kind !== 'picked') return;
        if (fx.fly > 0) this.flyLetter(letter, trayBefore);
        this.destroyLetter(letter);
        this.letters.splice(this.letters.indexOf(letter), 1);
        this.refreshAfterTrayChange();
        this.updateHud();
        this.playCompletionEffects(result, fx);
    }

    /** Applies a discard: refreshes the view and plays the same completion effects as a pick. */
    private discard(result: DiscardResult) {
        if (result.kind !== 'discarded') return;
        this.refreshAfterTrayChange();
        this.updateHud();
        this.playCompletionEffects(result, effectCounts(result));
    }

    /** Flash, completed-row highlights, pop-ups and the TIME pulse for the words one pick or discard completed. */
    private playCompletionEffects(result: TrayChangeResult, fx: EffectCounts) {
        if (fx.flash > 0) this.cameras.main.flash(COMPLETE_FLASH_MS); // ignored while a flash is still playing
        for (let k = 0; k < fx.ghosts; k++) this.spawnGhost(result.rows[k], result.completed[k]);
        for (let k = 0; k < fx.pops; k++) this.spawnPop(k, popText(result.completed[k].en.length));
        // The extra line for completing several words at once follows the per-word pop-ups (k = n).
        if (fx.multiPop > 0) this.spawnPop(result.completed.length, multiPopText(result.completed.length));
        // The TIME pulse after a completion goes through the same rule as the warning pulse in update().
        const timeUp = shouldBumpTime({
            completed: fx.ghosts > 0,
            prevShown: this.shownTime,
            shown: this.round.timeShown,
            entersEnding: false,
        });
        if (timeUp) this.bumpTime();
    }

    // ---- effects (docs/spec.md "演出・UI（Game）"); none of them waits on input ---------------------------

    /** The TIME text pulses (restarting from normal size if one is still playing). */
    private bumpTime() {
        this.timeBump?.stop();
        this.timeText.setScale(1);
        const bump = bumpTween();
        this.timeBump = this.tweens.add({ targets: this.timeText, scale: bump.scaleTo, duration: bump.halfMs, yoyo: true });
    }

    /** The tray's slot borders turn red for FULL_RIM_MS; a new refusal restarts the count. */
    private showFullRim() {
        this.rimTimer?.remove(false);
        this.traySlots.forEach((s) => s.box.setStrokeStyle(SLOT_STROKE.full.width, SLOT_STROKE.full.color));
        this.rimTimer = this.time.delayedCall(FULL_RIM_MS, () => {
            this.traySlots.forEach((s) => s.box.setStrokeStyle(SLOT_STROKE.normal.width, SLOT_STROKE.normal.color));
        });
    }

    /** The picked letter's tile flies from where it was to the tray slot it lands in. */
    private flyLetter(letter: Letter, trayBefore: number) {
        const plan = flyPlan(trayBefore, this.height);
        let shapes: GameObjects.GameObject[];
        let scaleTo = plan.scaleTo;
        if (isPanel(letter.ch)) {
            shapes = this.buildPanelShapes(letter.ch);
            // The joined tiles shrink to fit the slot (never larger than a single letter's shrink).
            const bandW = panelBandW(letter.span, COLUMNS);
            scaleTo = Math.min(scaleTo, traySlotRect(trayBefore, this.height).w / bandW);
        } else {
            const tile = this.add.rectangle(0, 0, LETTER_SIZE, LETTER_SIZE, COLOR.tile);
            const label = this.add
                .text(0, 0, letter.ch, { fontFamily: MONO_FONT, fontSize: `${FONT_LETTER}px`, color: COLOR.tileText })
                .setOrigin(0.5);
            shapes = [tile, label];
        }
        const flying = this.add.container(letter.x, letter.y, shapes).setDepth(DEPTH.fly);
        this.tweens.add({
            targets: flying,
            x: plan.toX,
            y: plan.toY,
            scale: scaleTo,
            duration: plan.durationMs,
            onComplete: () => flying.destroy(),
        });
    }

    /** A completed word's letters, drawn in green over its row, grow and fade out. */
    private spawnGhost(row: number, word: Word) {
        const ghost = ghostTween();
        const n = word.en.length;
        const letters = [...word.en].map((c, i) =>
            addLabel(this, (i - (n - 1) / 2) * TARGET_LETTER_STEP, 0, c, FONT_TARGET, COLOR.good, MONO_FONT),
        );
        const y = TARGET_Y0 + TARGET_ROW_STEP * row;
        const shape = this.add.container(SCREEN_WIDTH / 2, y, letters).setDepth(DEPTH.ghost).setAlpha(ghost.alphaFrom);
        this.tweens.add({
            targets: shape,
            scale: ghost.scaleTo,
            alpha: ghost.alphaTo,
            duration: ghost.durationMs,
            onComplete: () => shape.destroy(),
        });
    }

    /** `+170  +7s` rises near the top of the field (the k-th pop-up of one pick starts later and lower). */
    private spawnPop(k: number, label: string) {
        const pop = popTween(k);
        const text = addLabel(this, SCREEN_WIDTH / 2, pop.fromY, label, FONT_POP, COLOR.accent)
            .setDepth(DEPTH.pop)
            .setStroke(COLOR.popStroke, POP_STROKE_WIDTH)
            .setVisible(false); // nothing shows during the start delay
        this.tweens.add({
            targets: text,
            y: pop.toY,
            alpha: { from: pop.alphaFrom, to: pop.alphaTo },
            duration: pop.durationMs,
            delay: pop.delayMs,
            onStart: () => text.setVisible(true),
            onComplete: () => text.destroy(),
        });
    }

    // ---- falling letters -----------------------------------------------------------------------------

    private spawn() {
        const plan = planSpawn(
            Math.random,
            this.round.tray,
            this.round.targets,
            this.letters,
            this.geom.spawnY,
            this.panelRatio,
        );
        if (!plan) return;
        if (plan.text.length > 1) this.spawnPanel(plan.text, plan.col);
        else this.spawnSingle(plan.text, plan.col);
    }

    /** A panel's tiles joined by one band, a letter over each column; `bandW` wide. */
    private buildPanelShapes(text: string): GameObjects.GameObject[] {
        const colW = SCREEN_WIDTH / COLUMNS;
        const n = text.length;
        const band = this.add
            .rectangle(0, 0, panelBandW(n, COLUMNS), LETTER_SIZE, COLOR.panel)
            .setStrokeStyle(2, COLOR.panelRim);
        const labels = [...text].map((c, i) =>
            this.add
                .text((i - (n - 1) / 2) * colW, 0, c, {
                    fontFamily: MONO_FONT,
                    fontSize: `${FONT_LETTER}px`,
                    color: COLOR.tileText,
                })
                .setOrigin(0.5),
        );
        return [band, ...labels];
    }

    private spawnPanel(text: string, col: number) {
        const span = text.length;
        const x = panelX(col, span, COLUMNS);
        const y = this.geom.spawnY;
        const obj = this.add.container(x, y, this.buildPanelShapes(text)).setDepth(DEPTH.letters);
        this.letters.push({ ch: text, x, y, col, span, obj, style: 'none' });
    }

    private spawnSingle(ch: string, col: number) {
        const x = columnX(col, COLUMNS);
        const y = this.geom.spawnY;
        const tile = this.add.rectangle(0, 0, LETTER_SIZE, LETTER_SIZE, COLOR.tile);
        const label = this.add
            .text(0, 0, ch, { fontFamily: MONO_FONT, fontSize: `${FONT_LETTER}px`, color: COLOR.tileText })
            .setOrigin(0.5);
        const nearRim = this.add
            .rectangle(0, 0, LETTER_SIZE - NEAR_RIM_W, LETTER_SIZE - NEAR_RIM_W)
            .setStrokeStyle(NEAR_RIM_W, COLOR.cue)
            .setVisible(false);
        const reachRim = this.add
            .rectangle(0, 0, LETTER_SIZE - REACH_RIM_W, LETTER_SIZE - REACH_RIM_W)
            .setStrokeStyle(REACH_RIM_W, COLOR.cue)
            .setVisible(false);
        const obj = this.add.container(x, y, [tile, label, nearRim, reachRim]).setDepth(DEPTH.letters);
        const halo = this.add
            .rectangle(x, y, LETTER_SIZE + REACH_HALO_PAD, LETTER_SIZE + REACH_HALO_PAD, COLOR.tile)
            .setDepth(DEPTH.halo)
            .setVisible(false);
        const letter: Letter = { ch, x, y, col, span: 1, obj, cueParts: { nearRim, reachRim, halo }, style: 'none' };
        this.letters.push(letter);
        this.styleLetter(letter);
        this.pulseReach();
    }

    private destroyLetter(l: Letter) {
        l.obj.destroy();
        l.cueParts?.halo.destroy();
    }

    // ---- aim cue (docs/spec/multi-complete.md) ---------------------------------------------------------

    /** Recomputes the cue from the tray and the words (after any change of either) and restyles what shows it. */
    private refreshCue() {
        this.cue = cueFor(this.mode, this.round.tray, this.round.targets);
        this.reachClock = nextReachClock(this.reachClock, this.cue.reach);
        this.letters.forEach((l) => this.styleLetter(l));
        this.rowRims.forEach((r, row) => r.setVisible(this.cue.reachRows.includes(row)));
        this.pulseReach();
    }

    private clearCue() {
        this.cue = NO_CUE;
        this.reachClock = -1;
        this.rowRims.forEach((r) => r.setVisible(false));
    }

    private styleLetter(l: Letter) {
        if (!l.cueParts) return; // a panel gets no cue
        const style: CueStyle = this.cue.reach.has(l.ch) ? 'reach' : this.cue.near.has(l.ch) ? 'near' : 'none';
        if (style === l.style) return;
        l.style = style;
        l.cueParts.nearRim.setVisible(style === 'near');
        l.cueParts.reachRim.setVisible(style === 'reach');
        l.cueParts.halo.setVisible(style === 'reach');
        if (style !== 'reach') l.obj.setScale(1);
    }

    /** Sets the reach tiles, halos and row frames to the current point of the pulse. */
    private pulseReach() {
        if (this.reachClock < 0) return;
        const p = pulse(this.reachClock);
        for (const l of this.letters) {
            if (l.style !== 'reach' || !l.cueParts) continue;
            l.obj.setScale(reachScale(p));
            l.cueParts.halo.setAlpha(haloAlpha(p));
        }
        const rimAlpha = rowRimAlpha(p);
        for (const r of this.rowRims) r.setAlpha(rimAlpha);
    }

    /** One frame per target row, hidden until that row completes with a reach letter. */
    private buildRowRims() {
        this.rowRims = this.round.targets.map((_, row) =>
            this.add
                .rectangle(
                    SCREEN_WIDTH / 2,
                    TARGET_Y0 + TARGET_ROW_STEP * row + REACH_ROW_DY,
                    SCREEN_WIDTH - 2 * REACH_ROW_PAD,
                    REACH_ROW_H,
                )
                .setStrokeStyle(REACH_ROW_RIM_W, COLOR.tile)
                .setDepth(DEPTH.rowRim)
                .setVisible(false),
        );
    }

    private fall(dt: number) {
        const step = fallDistance(this.round.fallSpeed, this.geom.fieldHeight, dt);
        for (let i = this.letters.length - 1; i >= 0; i--) {
            const l = this.letters[i];
            l.y += step;
            if (hasLanded(l.y, this.geom.removeY)) {
                this.destroyLetter(l);
                this.letters.splice(i, 1);
            } else {
                l.obj.y = l.y;
                if (l.cueParts) l.cueParts.halo.y = l.y;
            }
        }
    }

    private clearLetters() {
        this.letters.forEach((l) => this.destroyLetter(l));
        this.letters = [];
    }

    // ---- drawing -------------------------------------------------------------------------------------

    private updateHud() {
        if (this.round.score !== this.shownScore) {
            this.shownScore = this.round.score;
            this.scoreText.setText(`SCORE ${this.round.score}`);
        }
        if (this.round.timeShown !== this.shownTime) {
            this.shownTime = this.round.timeShown;
            this.timeText.setText(`TIME ${this.round.timeShown}`);
            this.timeText.setColor(isLowTime(this.round.timeShown) ? COLOR.warn : COLOR.text);
        }
    }

    /** The tray changed: refresh it and the targets (their letter colours depend on the tray). */
    private refreshAfterTrayChange() {
        this.refreshTray();
        this.refreshTargets();
        this.refreshCue();
    }

    /**
     * The three targets: letters green where the tray covers them, grey otherwise, and the meaning line. The spell
     * mode also hides the letters not covered yet (see `targetFaces`).
     * A row's Text objects are rebuilt only when its word changes; otherwise only letters that changed are set.
     */
    private refreshTargets() {
        this.round.targets.forEach((word, row) => {
            let view = this.targetRows[row];
            if (!view || view.en !== word.en) {
                view?.letters.forEach((t) => t.destroy());
                view?.meaning.destroy();
                view = this.buildTargetRow(row, word);
                this.targetRows[row] = view;
            }
            const faces = targetFaces(this.mode, this.round.tray, word.en);
            view.letters.forEach((t, i) => {
                const face = faces[i];
                if (view.matched[i] === face.matched) return;
                view.matched[i] = face.matched;
                t.setText(face.ch);
                t.setColor(face.matched ? COLOR.good : COLOR.muted);
            });
        });
    }

    private buildTargetRow(row: number, word: Word): TargetRowView {
        const y = TARGET_Y0 + TARGET_ROW_STEP * row;
        const x0 = SCREEN_WIDTH / 2 - (word.en.length * TARGET_LETTER_STEP) / 2 + TARGET_LETTER_STEP / 2;
        // Built as for an empty tray (nothing matched); refreshTargets then applies the tray.
        const letters = targetFaces(this.mode, [], word.en).map((face, i) =>
            addLabel(this, x0 + i * TARGET_LETTER_STEP, y, face.ch, FONT_TARGET, COLOR.muted, MONO_FONT).setDepth(
                DEPTH.targets,
            ),
        );
        const meaning = addLabel(
            this,
            SCREEN_WIDTH / 2,
            y + MEANING_OFFSET,
            `${word.ja}（${word.en.length}文字 +${scoreFor(word.en.length)}）`,
            this.mode === 'spell' ? FONT_MEANING_SPELL : FONT_MEANING,
            this.mode === 'spell' ? COLOR.text : COLOR.sub,
        ).setDepth(DEPTH.targets);
        return { en: word.en, letters, matched: letters.map(() => false), meaning };
    }

    /** The tray's slots exist from the start; a slot is updated only when its letter changed. */
    private buildTray() {
        this.traySlots = [];
        for (let i = 0; i < TRAY_CAPACITY; i++) {
            const r = traySlotRect(i, this.height);
            const cx = r.x + r.w / 2;
            const cy = r.y + r.h / 2;
            const box = this.add
                .rectangle(cx, cy, r.w, r.h, COLOR.slot)
                .setStrokeStyle(SLOT_STROKE.normal.width, SLOT_STROKE.normal.color)
                .setDepth(DEPTH.tray);
            const label = addLabel(this, cx, cy, '', FONT_TRAY, COLOR.text, MONO_FONT).setDepth(DEPTH.tray);
            this.traySlots.push({ box, label, ch: '' });
        }
    }

    private refreshTray() {
        this.traySlots.forEach((slot, i) => {
            const ch = this.round.tray[i] ?? '';
            if (slot.ch === ch) return;
            slot.ch = ch;
            slot.label.setText(ch);
            slot.label.setColor(isPanel(ch) ? COLOR.tileText : COLOR.text); // dark on the panel's light fill
            slot.box.setFillStyle(isPanel(ch) ? COLOR.panel : ch ? COLOR.slotFilled : COLOR.slot);
        });
    }

    // ---- ending --------------------------------------------------------------------------------------

    private toResult() {
        wordbook.add(this.round.completedWords);
        this.exit.to('Result', {
            mode: this.mode,
            score: this.round.score,
            completedCount: this.round.completedCount,
            rows: buildResultList(this.round.appeared, this.round.completedWords),
        });
    }
}
