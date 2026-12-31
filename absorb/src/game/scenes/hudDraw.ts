import type { GameObjects, Scene } from 'phaser';
import {
    buttonColor, buttonFillAlpha, buttonRadius, buttonStrokeAlpha, type ButtonEffects
} from '../logic/buttonFx';
import { chainBarFraction, chainColor, chainLabel, chainLayout, chainVisible } from '../logic/chain';
import {
    BOSS_BAR_HEIGHT, BOSS_BAR_WIDTH_RATIO, BOSS_LABEL_SIZE, BUTTON_RADIUS, CHAIN_BAR_W, CHAIN_FONT, CHAIN_TEXT_TOP,
    CHAIN_X, GUIDE_ARROW_RADIUS, GUIDE_RING_MAX, GUIDE_RING_MIN, HUD_HEIGHT, STOCK_MAX
} from '../logic/constants';
import { announceAlpha } from '../logic/effects';
import type { StockFlash } from '../logic/leech';
import {
    digitAlpha, digitLabel, digitScale, digitTime, goAlpha, goProgress, goScale, hudAlpha
} from '../logic/startFx';
import { guidePulse, startGuideKind } from '../logic/startGuide';
import type { World } from '../logic/world';
import { BOSS_CSS_COLOR, COLORS, FIELD_CSS_COLOR, TEXT_CSS_COLOR, cssColor } from './colors';

const GAUGE_WIDTH = 160;
const GAUGE_HEIGHT = 14;
const GAUGE_RIGHT_MARGIN = 20;
const GAUGE_Y = 22;
/** The first-operation guide sits over the play area and under the HUD; its keyboard keycap text size. */
const GUIDE_DEPTH = 9;
const GUIDE_KEY_FONT_SIZE = 30;
const GUIDE_KEY_HALF_W = 78;
const GUIDE_KEY_HALF_H = 26;
const GUIDE_KEY_OFFSET_Y = 74;
/** The full release button's burst icon: eight rays from BURST_ICON_INNER to BURST_ICON_OUTER, this wide. */
const BURST_ICON_RAYS = 8;
const BURST_ICON_INNER = 12;
const BURST_ICON_OUTER = 26;
const BURST_ICON_WIDTH = 4;

export interface HudSetup {
    width: number;
    height: number;
    touchUi: boolean;
    buttonX: number;
    buttonY: number;
    halfButtonX: number;
    halfButtonY: number;
}

/**
 * The HUD of a run: score, lives, stock gauge, release buttons, boss bar, chain, countdown text and the
 * first-operation guide. Created fresh on every `Game.create`.
 */
export class Hud {
    private readonly width: number;
    private readonly touchUi: boolean;
    private readonly buttonX: number;
    private readonly buttonY: number;
    private readonly halfButtonX: number;
    private readonly halfButtonY: number;
    private readonly hudGfx: GameObjects.Graphics;
    private readonly scoreText: GameObjects.Text;
    private readonly livesText: GameObjects.Text;
    private readonly stockText: GameObjects.Text;
    private readonly centerText: GameObjects.Text;
    private readonly halfButtonText: GameObjects.Text | null;
    /** The first-operation guide (docs/spec/effects.md): its graphics, text and latched player progress. */
    private readonly guideGfx: GameObjects.Graphics;
    private readonly guideText: GameObjects.Text;
    private guideMoved = false;
    private guideReleased = false;
    private guideClock = 0;
    private readonly chainGfx: GameObjects.Graphics;
    private readonly chainText: GameObjects.Text;
    /** The chain level the text shows, and whether the boss offset was applied; -1 while hidden. */
    private shownChain = -1;
    private shownChainBoss = false;
    private readonly bossGfx: GameObjects.Graphics;
    private readonly bossLabel: GameObjects.Text;
    /** The countdown digit and "GO!": behind everything in the play area, so the player and its field stay in front. */
    private readonly startText: GameObjects.Text;
    /** HUD opacity as last applied, so the fade-in only touches the objects while it changes. */
    private shownHudAlpha = -1;
    /** Whether the last frame drew each button mid-feedback, so the frame it ends is redrawn once more. */
    private buttonFxShown = false;
    private halfButtonFxShown = false;
    private shownScore = -1;
    private shownLives = -1;
    private shownStock = -1;
    private shownBossHp = -1;
    private shownStockRed = false;

    constructor(scene: Scene, setup: HudSetup) {
        this.width = setup.width;
        this.touchUi = setup.touchUi;
        this.buttonX = setup.buttonX;
        this.buttonY = setup.buttonY;
        this.halfButtonX = setup.halfButtonX;
        this.halfButtonY = setup.halfButtonY;

        const height = setup.height;
        this.hudGfx = scene.add.graphics().setDepth(10);
        const style = { fontFamily: 'monospace', fontSize: 22, color: TEXT_CSS_COLOR };
        this.scoreText = scene.add.text(20, 16, '', style).setDepth(10);
        this.livesText = scene.add.text(setup.width / 2, 16, '', style).setOrigin(0.5, 0).setDepth(10);
        this.stockText = scene.add.text(this.gaugeX() - 10, 16, '', style).setOrigin(1, 0).setDepth(10);
        this.centerText = scene.add.text(setup.width / 2, height / 2, '', {
            fontFamily: 'monospace', fontSize: 96, color: TEXT_CSS_COLOR
        }).setOrigin(0.5).setDepth(10);
        this.halfButtonText = this.touchUi
            ? scene.add.text(this.halfButtonX, this.halfButtonY, '½', { fontFamily: 'monospace', fontSize: 28, color: TEXT_CSS_COLOR })
                .setOrigin(0.5).setDepth(11)
            : null;
        this.guideGfx = scene.add.graphics().setDepth(GUIDE_DEPTH).setVisible(false);
        this.guideText = scene.add.text(0, 0, '', {
            fontFamily: 'monospace', fontSize: GUIDE_KEY_FONT_SIZE, color: TEXT_CSS_COLOR
        }).setOrigin(0.5).setDepth(GUIDE_DEPTH).setVisible(false);
        this.startText = scene.add.text(setup.width / 2, height / 2, '', {
            fontFamily: 'monospace', fontSize: 96, color: TEXT_CSS_COLOR
        // Twice the resolution, so the digits stay sharp while they pop in at 1.6x.
        }).setOrigin(0.5).setResolution(2).setDepth(-1).setVisible(false);
        this.chainGfx = scene.add.graphics().setDepth(10);
        this.chainText = scene.add.text(CHAIN_X, CHAIN_TEXT_TOP, '', {
            fontFamily: 'monospace', fontSize: CHAIN_FONT, color: TEXT_CSS_COLOR
        }).setDepth(10).setVisible(false);
        this.bossGfx = scene.add.graphics().setDepth(10);
        this.bossLabel = scene.add.text(this.bossBarX() - 8, HUD_HEIGHT + BOSS_BAR_HEIGHT / 2, 'BOSS', {
            fontFamily: 'monospace', fontSize: BOSS_LABEL_SIZE, color: BOSS_CSS_COLOR
        }).setOrigin(1, 0.5).setDepth(10).setVisible(false);
        // The HUD fades in during ready; start from invisible so the first frame never shows it whole.
        this.shownHudAlpha = -1;
        this.applyHudAlpha(0);
    }

    /** Seconds of unpaused play, driving the guide's pulse. */
    tick(dt: number): void {
        this.guideClock += dt;
    }

    noteMoved(): void {
        this.guideMoved = true;
    }

    noteReleased(): void {
        this.guideReleased = true;
    }

    setCenterVisible(visible: boolean): void {
        this.centerText.setVisible(visible);
    }

    hideStartText(): void {
        this.startText.setVisible(false);
    }

    /** Draws the HUD, countdown text and guide, in that order. */
    draw(world: World, goAge: number, buttonFx: ButtonEffects, halfButtonFx: ButtonEffects, stockFlash: StockFlash): void {
        this.drawHud(world, buttonFx, halfButtonFx, stockFlash);
        this.drawStartText(world, goAge);
        this.drawGuide(world);
    }

    private bossBarX(): number {
        return (this.width * (1 - BOSS_BAR_WIDTH_RATIO)) / 2;
    }

    private gaugeX(): number {
        return this.width - GAUGE_WIDTH - GAUGE_RIGHT_MARGIN;
    }

    /** The first-operation guide: pulsing move arrows, then a release cue, drawn only by the real Game. */
    private drawGuide(world: World): void {
        const kind = startGuideKind(world.phase, this.guideMoved, this.guideReleased, world.stock);
        const g = this.guideGfx;
        g.clear();
        this.guideText.setVisible(false);
        g.setVisible(kind !== 'none');
        if (kind === 'none') return;
        const pulse = guidePulse(this.guideClock);
        const alpha = 0.45 + 0.55 * pulse;
        const p = world.player;
        if (kind === 'move') {
            g.lineStyle(4, COLORS.field, alpha);
            g.strokeCircle(p.x, p.y, GUIDE_RING_MIN + (GUIDE_RING_MAX - GUIDE_RING_MIN) * pulse);
            g.fillStyle(COLORS.warn, alpha);
            const dirs: readonly (readonly [number, number])[] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
            for (const [dx, dy] of dirs) {
                const bx = p.x + dx * GUIDE_ARROW_RADIUS;
                const by = p.y + dy * GUIDE_ARROW_RADIUS;
                const px = -dy * 9;
                const py = dx * 9;
                g.fillTriangle(bx + dx * 12, by + dy * 12, bx + px, by + py, bx - px, by - py);
            }
            return;
        }
        if (this.touchUi) {
            g.lineStyle(6, COLORS.releaseBullet, alpha);
            g.strokeCircle(this.buttonX, this.buttonY, BUTTON_RADIUS + 10 + pulse * 14);
            return;
        }
        const width = world.screen.width;
        const x = Math.min(Math.max(p.x, GUIDE_KEY_HALF_W + 8), width - GUIDE_KEY_HALF_W - 8);
        const y = Math.max(p.y - GUIDE_KEY_OFFSET_Y, HUD_HEIGHT + GUIDE_KEY_HALF_H + 8);
        g.fillStyle(0x263238, 0.85);
        g.fillRoundedRect(x - GUIDE_KEY_HALF_W, y - GUIDE_KEY_HALF_H, GUIDE_KEY_HALF_W * 2, GUIDE_KEY_HALF_H * 2, 10);
        g.lineStyle(3, 0xffffff, alpha);
        g.strokeRoundedRect(x - GUIDE_KEY_HALF_W, y - GUIDE_KEY_HALF_H, GUIDE_KEY_HALF_W * 2, GUIDE_KEY_HALF_H * 2, 10);
        this.guideText.setText('SPACE').setPosition(x, y).setAlpha(alpha).setVisible(true);
    }

    /** The HP bar under the HUD band, shown only while a boss is on the field. */
    private drawBossBar(world: World): void {
        const boss = world.boss;
        const hp = boss ? boss.hp : -1;
        if (hp === this.shownBossHp) return;
        this.shownBossHp = hp;
        const g = this.bossGfx;
        g.clear();
        this.bossLabel.setVisible(boss !== null);
        if (!boss) return;
        const x = this.bossBarX();
        const width = this.width * BOSS_BAR_WIDTH_RATIO;
        g.fillStyle(COLORS.gaugeBack, 1);
        g.fillRect(x, HUD_HEIGHT, width, BOSS_BAR_HEIGHT);
        g.fillStyle(COLORS.boss, 1);
        g.fillRect(x, HUD_HEIGHT, width * (boss.hp / boss.maxHp), BOSS_BAR_HEIGHT);
    }

    /** "CHAIN ×n" and the window's remaining-time bar under the score; shown while the chain runs (level 2+). */
    private drawChain(world: World): void {
        const g = this.chainGfx;
        const since = world.chainSinceKill;
        if (!chainVisible(world.chainLevel, since)) {
            if (this.shownChain !== -1) {
                this.shownChain = -1;
                g.clear();
                this.chainText.setVisible(false);
            }
            return;
        }
        const level = world.chainLevel;
        const bossOut = world.boss !== null;
        const color = chainColor(level);
        const layout = chainLayout(bossOut);
        if (level !== this.shownChain || bossOut !== this.shownChainBoss) {
            this.shownChain = level;
            this.shownChainBoss = bossOut;
            this.chainText.setText(chainLabel(level)).setColor(cssColor(color)).setY(layout.textTop).setVisible(true);
        }
        g.clear();
        g.fillStyle(color, 0.25);
        g.fillRect(CHAIN_X, layout.barTop, CHAIN_BAR_W, layout.barHeight);
        g.fillStyle(color, 1);
        g.fillRect(CHAIN_X, layout.barTop, CHAIN_BAR_W * chainBarFraction(since), layout.barHeight);
    }

    private drawHud(world: World, buttonFx: ButtonEffects, halfButtonFx: ButtonEffects, stockFlash: StockFlash): void {
        if (world.score !== this.shownScore) {
            this.shownScore = world.score;
            this.scoreText.setText(`SCORE ${world.score}`);
        }
        if (world.player.lives !== this.shownLives) {
            this.shownLives = world.player.lives;
            this.livesText.setText(`LIFE ${'♥'.repeat(Math.max(world.player.lives, 0))}`);
        }
        const red = stockFlash.isRed;
        if (world.stock !== this.shownStock || red !== this.shownStockRed) {
            this.shownStock = world.stock;
            this.shownStockRed = red;
            this.stockText.setText(`${world.stock}/${STOCK_MAX}`).setColor(red ? cssColor(COLORS.gaugeDrained) : TEXT_CSS_COLOR);
            this.redrawGaugeAndButton(world.stock, buttonFx, halfButtonFx);
        } else if (buttonFx.playing || this.buttonFxShown || halfButtonFx.playing || this.halfButtonFxShown) {
            this.redrawGaugeAndButton(world.stock, buttonFx, halfButtonFx);
        }
        this.buttonFxShown = buttonFx.playing;
        this.halfButtonFxShown = halfButtonFx.playing;
        this.drawBossBar(world);
        this.drawChain(world);
        this.applyHudAlpha(world.phase === 'ready' ? hudAlpha(world.phaseTime) : 1);
        const center = world.bossAnnounce > 0 ? 'BOSS' : '';
        if (this.centerText.text !== center) this.centerText.setText(center).setColor(BOSS_CSS_COLOR);
        this.centerText.setAlpha(announceAlpha(world.bossAnnounce, world.phase === 'ending' || world.phase === 'over'));
    }

    /** Sets the opacity of every HUD object (score, life, stock, gauge, release button); does nothing when it is unchanged. */
    private applyHudAlpha(alpha: number): void {
        if (alpha === this.shownHudAlpha) return;
        this.shownHudAlpha = alpha;
        this.hudGfx.setAlpha(alpha);
        this.scoreText.setAlpha(alpha);
        this.livesText.setAlpha(alpha);
        this.stockText.setAlpha(alpha);
        this.halfButtonText?.setAlpha(alpha);
    }

    private redrawGaugeAndButton(stock: number, buttonFx: ButtonEffects, halfButtonFx: ButtonEffects): void {
        const g = this.hudGfx;
        const x = this.gaugeX();
        g.clear();
        g.fillStyle(COLORS.gaugeBack, 1);
        g.fillRect(x, GAUGE_Y, GAUGE_WIDTH, GAUGE_HEIGHT);
        g.fillStyle(this.shownStockRed ? COLORS.gaugeDrained : COLORS.gaugeFill, 1);
        g.fillRect(x, GAUGE_Y, GAUGE_WIDTH * (stock / STOCK_MAX), GAUGE_HEIGHT);
        if (!this.halfButtonText) return;
        // Each release button brightens once there is something to release, and reacts to its own press.
        this.drawReleaseButton(this.buttonX, this.buttonY, buttonFx, stock);
        this.drawReleaseButton(this.halfButtonX, this.halfButtonY, halfButtonFx, stock);
        this.drawBurstIcon(this.buttonX, this.buttonY);
    }

    private drawReleaseButton(x: number, y: number, fx: ButtonEffects, stock: number): void {
        const g = this.hudGfx;
        const { age, kind } = fx;
        const color = buttonColor(age, kind);
        const radius = buttonRadius(age, kind);
        g.fillStyle(color, buttonFillAlpha(age, kind, stock));
        g.fillCircle(x, y, radius);
        g.lineStyle(3, color, buttonStrokeAlpha(age, kind, stock));
        g.strokeCircle(x, y, radius);
    }

    /** The full release button's icon: a white burst of eight rays (the half-release button keeps its ½ text). */
    private drawBurstIcon(x: number, y: number): void {
        const g = this.hudGfx;
        g.lineStyle(BURST_ICON_WIDTH, COLORS.text, 1);
        for (let k = 0; k < BURST_ICON_RAYS; k++) {
            const a = (Math.PI * 2 * k) / BURST_ICON_RAYS;
            g.lineBetween(
                x + Math.cos(a) * BURST_ICON_INNER, y + Math.sin(a) * BURST_ICON_INNER,
                x + Math.cos(a) * BURST_ICON_OUTER, y + Math.sin(a) * BURST_ICON_OUTER
            );
        }
    }

    /** The countdown digit while readying, then "GO!" for a moment: one text, behind the whole play area. */
    private drawStartText(world: World, goAge: number): void {
        const t = this.startText;
        if (world.phase === 'ready') {
            const s = digitTime(world.phaseTime);
            this.setStartLabel(digitLabel(world.phaseTime), TEXT_CSS_COLOR);
            t.setScale(digitScale(s)).setAlpha(digitAlpha(s)).setVisible(true);
            return;
        }
        const p = goProgress(goAge);
        if (p < 0) {
            t.setVisible(false);
            return;
        }
        this.setStartLabel('GO!', FIELD_CSS_COLOR);
        t.setScale(goScale(p)).setAlpha(goAlpha(p)).setVisible(true);
    }

    private setStartLabel(label: string, color: string): void {
        if (this.startText.text === label) return;
        this.startText.setText(label).setColor(color);
    }
}
