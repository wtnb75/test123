// The drawing of the play field and the screen-fixed cues, shared by Game and the Title's Demo Scene.
import type { GameObjects, Scene } from 'phaser';
import {
    BAR_BOTTOM_MARGIN,
    BAR_MARKER_H,
    BAR_MARKER_W,
    BAR_RIGHT,
    BAR_TOP,
    BAR_W,
    BARRIER_RING_R,
    BULLET_R,
    CONFETTI_COUNT,
    CONFETTI_S,
    CONFETTI_SIZE,
    DANGER_H,
    HOMING_CORE_R,
    ITEM_R,
    PLAYER_H,
    PLAYER_W,
    SCREEN_WIDTH,
    WARN_STOP_R,
    WARN_WOBBLE_R,
} from '../params';
import { warnTilt } from '../logic/bullets';
import {
    barMarkerY,
    confettiParticle,
    dangerAlpha,
    endingDangerAlpha,
    goalBlinkAlpha,
    invulnAlpha,
    platformDrawWidth,
    platformEffectAlpha,
    playerLook,
    pulsedWarnDiamond,
    pulsedWarnMark,
    pulsedWarnTriangle,
    puffOffsets,
    puffParams,
    warnPulseScale,
} from '../logic/effects';
import { simMeters, type Sim } from '../logic/sim';
import { COLOR, DEPTH } from './ui';

const PLATFORM_COLOR = { ground: COLOR.ground, goal: COLOR.goal, built: COLOR.built } as const;
const PUFF_X = puffOffsets();
const SPIKE_TEETH = 3;
const ENEMY_EYE_R = 2;
// Item looks (docs/spec/items.md; shapes and exact colours are implementation discretion).
const HEAL_MARK_LONG = 12;
const HEAL_MARK_SHORT = 4;
const SHIELD_HALF_W = 8;
const SHIELD_TOP = 9;
const SHIELD_SHOULDER = 1;
const SHIELD_TIP = 10;
const SHIELD_RIM_W = 2;
const BARRIER_RING_W = 3;

/** A barrier item's shield (flat top, pointed bottom): blue fill with a white rim, centred on (x, y). */
function drawShield(g: GameObjects.Graphics, x: number, y: number) {
    const left = x - SHIELD_HALF_W;
    const right = x + SHIELD_HALF_W;
    const top = y - SHIELD_TOP;
    const shoulder = y + SHIELD_SHOULDER;
    const tip = y + SHIELD_TIP;
    g.fillStyle(COLOR.itemBarrier, 1);
    g.fillTriangle(left, top, right, top, right, shoulder);
    g.fillTriangle(left, top, right, shoulder, x, tip);
    g.fillTriangle(left, top, x, tip, left, shoulder);
    g.lineStyle(SHIELD_RIM_W, COLOR.itemRim, 1);
    g.beginPath();
    g.moveTo(left, top);
    g.lineTo(right, top);
    g.lineTo(right, shoulder);
    g.lineTo(x, tip);
    g.lineTo(left, shoulder);
    g.closePath();
    g.strokePath();
}

/** A dust puff: where the feet were and the effect-clock time it started. */
export interface Puff {
    x: number;
    y: number;
    t0: number;
}

/** Where a run's clear confetti starts. */
export interface ConfettiStart {
    x: number;
    y: number;
}

/** The effect-clock values the drawing reads. */
export interface WorldViewState {
    fx: number;
    puffs: Puff[];
    endingFor: number;
    confettiAt: ConfettiStart | null;
}

/** The world graphics and the screen-fixed overlays, drawn from the sim of the frame. */
export class WorldView {
    private readonly world: GameObjects.Graphics;
    private readonly overlay: GameObjects.Graphics;
    private readonly warnLayer: GameObjects.Graphics;

    constructor(private readonly scene: Scene) {
        this.world = scene.add.graphics().setDepth(DEPTH.world);
        this.overlay = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.overlay);
        this.warnLayer = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.warn);
    }

    render(s: Sim, st: WorldViewState): void {
        this.renderWorld(s, st);
        this.renderOverlay(s, st.endingFor);
    }

    /** Platforms, dust, bullets, the player and confetti, in world coordinates. */
    private renderWorld(s: Sim, st: WorldViewState): void {
        const ending = s.outcome !== null;
        const g = this.world;
        g.clear();
        g.fillStyle(COLOR.wall, 1);
        for (const w of s.walls) g.fillRect(w.x, w.y, w.w, w.h);
        for (const p of s.platforms) {
            const blinking = ending && s.outcome === 'clear' && p.kind === 'goal';
            const alpha = blinking ? goalBlinkAlpha(st.endingFor) : platformEffectAlpha(p);
            const w = p.kind === 'built' ? platformDrawWidth(p.age) : p.w;
            g.fillStyle(PLATFORM_COLOR[p.kind], alpha);
            g.fillRect(p.x - w / 2, p.y, w, p.h);
        }
        g.fillStyle(COLOR.spike, 1);
        for (const sp of s.spikes) {
            const tooth = sp.w / SPIKE_TEETH;
            for (let i = 0; i < SPIKE_TEETH; i++) {
                const left = sp.x + i * tooth;
                g.fillTriangle(left, sp.y + sp.h, left + tooth / 2, sp.y, left + tooth, sp.y + sp.h);
            }
        }
        g.fillStyle(COLOR.enemy, 1);
        for (const e of s.enemies) g.fillRect(e.x - e.w / 2, e.y, e.w, e.h);
        g.fillStyle(COLOR.enemyEye, 1);
        for (const e of s.enemies) {
            const lead = e.vx >= 0 ? 3 : -3;
            const eyeY = e.y + e.h * 0.35;
            g.fillCircle(e.x + lead - 3, eyeY, ENEMY_EYE_R);
            g.fillCircle(e.x + lead + 3, eyeY, ENEMY_EYE_R);
        }
        for (const item of s.items) {
            if (item.kind === 'heal') {
                g.fillStyle(COLOR.itemHeal, 1);
                g.fillCircle(item.x, item.y, ITEM_R);
                g.fillStyle(COLOR.itemRim, 1);
                g.fillRect(item.x - HEAL_MARK_LONG / 2, item.y - HEAL_MARK_SHORT / 2, HEAL_MARK_LONG, HEAL_MARK_SHORT);
                g.fillRect(item.x - HEAL_MARK_SHORT / 2, item.y - HEAL_MARK_LONG / 2, HEAL_MARK_SHORT, HEAL_MARK_LONG);
            } else {
                drawShield(g, item.x, item.y);
            }
        }
        for (let i = st.puffs.length - 1; i >= 0; i--) {
            const look = puffParams(st.fx - st.puffs[i].t0);
            if (!look) {
                st.puffs.splice(i, 1);
                continue;
            }
            g.fillStyle(COLOR.puff, look.alpha);
            for (const dx of PUFF_X) g.fillCircle(st.puffs[i].x + dx, st.puffs[i].y, look.radius);
        }
        for (const b of s.field.bullets) {
            if (b.homingLeft !== undefined) continue;
            g.fillStyle(b.wobble ? COLOR.wobble : b.stop ? COLOR.stop : COLOR.bullet, 1);
            g.fillCircle(b.x, b.y, BULLET_R);
        }
        for (const b of s.field.bullets) {
            if (b.homingLeft === undefined) continue;
            g.fillStyle(COLOR.homing, 1);
            g.fillCircle(b.x, b.y, BULLET_R);
            g.fillStyle(COLOR.homingCore, 1);
            g.fillCircle(b.x, b.y, HOMING_CORE_R);
        }
        const look = playerLook(s.outcome, st.endingFor);
        g.fillStyle(look === 'red' ? COLOR.playerHit : COLOR.player, s.outcome ? 1 : invulnAlpha(s.invuln));
        g.fillRect(s.player.x - PLAYER_W / 2, s.player.y - PLAYER_H, PLAYER_W, PLAYER_H);
        if (s.barrier) {
            g.lineStyle(BARRIER_RING_W, COLOR.barrierRing, 1);
            g.strokeCircle(s.player.x, s.player.y - PLAYER_H / 2, BARRIER_RING_R);
        }
        this.renderConfetti(g, st);
    }

    private renderConfetti(g: GameObjects.Graphics, st: WorldViewState): void {
        const at = st.confettiAt;
        if (!at || st.endingFor >= CONFETTI_S) return;
        for (let i = 0; i < CONFETTI_COUNT; i++) {
            const c = confettiParticle(i, st.endingFor);
            g.fillStyle(COLOR.confetti[i % COLOR.confetti.length], c.alpha);
            g.fillRect(at.x + c.x - CONFETTI_SIZE / 2, at.y + c.y - CONFETTI_SIZE / 2, CONFETTI_SIZE, CONFETTI_SIZE);
        }
    }

    /** Screen-fixed cues: the bottom band, the progress bar, and the warning marks. */
    private renderOverlay(s: Sim, endingFor: number): void {
        const height = this.scene.scale.gameSize.height;
        const o = this.overlay;
        o.clear();
        const bandAlpha =
            s.outcome === 'left-behind'
                ? endingDangerAlpha(endingFor)
                : dangerAlpha(s.player.y, s.viewTop + s.height);
        if (bandAlpha > 0) {
            o.fillStyle(COLOR.bullet, bandAlpha);
            o.fillRect(0, height - DANGER_H, SCREEN_WIDTH, DANGER_H);
        }
        if (s.mode !== 'endless') {
            const barX = SCREEN_WIDTH - BAR_RIGHT - BAR_W;
            const centreX = barX + BAR_W / 2;
            o.fillStyle(COLOR.barTrack, 0.25);
            o.fillRect(barX, BAR_TOP, BAR_W, height - BAR_BOTTOM_MARGIN - BAR_TOP);
            o.fillStyle(COLOR.goal, 1);
            o.fillRect(centreX - BAR_MARKER_W / 2, BAR_TOP - BAR_MARKER_H / 2, BAR_MARKER_W, BAR_MARKER_H);
            o.fillStyle(COLOR.barMarker, 1);
            o.fillRect(
                centreX - BAR_MARKER_W / 2,
                barMarkerY(simMeters(s), height, s.stage.goalMeters) - BAR_MARKER_H / 2,
                BAR_MARKER_W,
                BAR_MARKER_H,
            );
        }

        const w = this.warnLayer;
        w.clear();
        for (const warn of s.field.warns) {
            const scale = warnPulseScale(warn.t);
            if (warn.homing) {
                w.fillStyle(COLOR.homing, 0.85);
                const [a, b, c, d] = pulsedWarnDiamond(warn.x, scale);
                w.fillTriangle(a[0], a[1], b[0], b[1], c[0], c[1]);
                w.fillTriangle(a[0], a[1], c[0], c[1], d[0], d[1]);
            } else if (warn.wobble) {
                const m = pulsedWarnMark(warn.x, WARN_WOBBLE_R, scale);
                w.fillStyle(COLOR.wobble, 0.85);
                w.fillCircle(m.x, m.y, m.half);
            } else if (warn.stop) {
                const m = pulsedWarnMark(warn.x, WARN_STOP_R, scale);
                w.fillStyle(COLOR.stop, 0.85);
                w.fillRect(m.x - m.half, m.y - m.half, m.half * 2, m.half * 2);
            } else {
                w.fillStyle(COLOR.bullet, 0.75);
                const [a, b, c] = pulsedWarnTriangle(warn.x, warnTilt(warn), scale);
                w.fillTriangle(a[0], a[1], b[0], b[1], c[0], c[1]);
            }
        }
    }
}
