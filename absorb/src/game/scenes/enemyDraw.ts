import type { GameObjects } from 'phaser';
import type { DropFlashes } from '../logic/carrierFx';
import {
    ARMORED_SHIELD_GAP, ARMORED_SHIELD_HALF_ANGLE, ARMORED_SHIELD_WIDTH, BOSS_HIT_FLASH_WIDTH, GRUNT_WARN,
    PREVIEW_RING_ALPHA, PREVIEW_RING_COLOR, PREVIEW_RING_WIDTH, SPLITTER_CHILD_OUTLINE_ALPHA,
    SPLITTER_CHILD_OUTLINE_WIDTH
} from '../logic/constants';
import { hitFlashVisible } from '../logic/effects';
import { heavyPhase, type Enemy } from '../logic/enemy';
import { previewRingRadius } from '../logic/previewFx';
import { childFlashesWhite } from '../logic/splitFx';
import { COLORS } from './colors';

/** Carrier hexagon: half-height relative to its half-width (the hit radius), and the cargo mark's radius within it. */
const CARRIER_HEIGHT_RATIO = 0.55;
/** HP pip spacing; the carrier's 12 pips are packed a little tighter to stay within its hull width. */
const PIP_PITCH = 6;
const CARRIER_PIP_PITCH = 5;
/** Half-width of the carrier's flat top and bottom edges relative to its half-width. */
const CARRIER_TOP_RATIO = 0.5;
const CARRIER_MARK_RATIO = 0.6;
/** Half-width of the splitter diamond relative to its (vertical) half-height, the hit radius. */
const DIAMOND_WIDTH_RATIO = 0.8;
/** Armored pentagon: half-width, shoulder height and bottom height relative to the hit radius. */
const ARMORED_WIDTH_RATIO = 0.87;
const ARMORED_SHOULDER_RATIO = 0.3;
const ARMORED_BOTTOM_RATIO = 0.5;
/** Leech ellipse: half-height relative to its half-width (the hit radius), and the eye's radius within it. */
const LEECH_HEIGHT_RATIO = 0.7;
const LEECH_EYE_RATIO = 0.35;

/** A thin ring around an enemy the current stock would finish (release preview). Drawing only. */
export function drawPreviewRing(g: GameObjects.Graphics, e: Enemy, previewHits: readonly Enemy[]): void {
    if (!previewHits.includes(e)) return;
    g.lineStyle(PREVIEW_RING_WIDTH, PREVIEW_RING_COLOR, PREVIEW_RING_ALPHA);
    g.strokeCircle(e.x, e.y, previewRingRadius(e));
}

/** One enemy with its remaining HP pips; the boss shows its HP on the HUD bar instead. */
export function drawEnemy(
    g: GameObjects.Graphics,
    e: Enemy,
    elapsed: number,
    dropFlashes: DropFlashes,
    spinClock: number,
    hitFlashAge: number
): void {
    const r = e.radius;
    switch (e.kind) {
        case 'grunt': {
            const shake = e.state === 'warn' ? Math.sin((e.stateTime / GRUNT_WARN) * Math.PI * 16) * 3 : 0;
            const x = e.x + shake;
            g.fillStyle(COLORS.grunt, 1);
            g.fillTriangle(x - r, e.y - r * 0.7, x + r, e.y - r * 0.7, x, e.y + r);
            break;
        }
        case 'shooter': {
            const blinking = e.state === 'sweep-warn' && Math.floor(e.stateTime * 10) % 2 === 0;
            g.fillStyle(blinking ? COLORS.warn : COLORS.shooter, 1);
            g.fillRect(e.x - r, e.y - r, r * 2, r * 2);
            break;
        }
        case 'heavy': {
            // All chasing heavies flash together from the warning until the charge ends.
            const t = elapsed;
            const blinking = e.state === 'chase' && heavyPhase(t) !== 'surround' && Math.floor(t * 10) % 2 === 0;
            g.fillStyle(blinking ? COLORS.warn : COLORS.heavy, 1);
            g.fillCircle(e.x, e.y, r);
            g.lineStyle(3, 0xffffff, 0.6);
            g.strokeCircle(e.x, e.y, r * 0.6);
            break;
        }
        case 'splitter':
        case 'splitterChild':
        {
            // Parent and children share the same diamond, the children just smaller. The fill stays within the
            // hit radius; a child's outline is centred on the edge, so half its width pokes out.
            const w = r * DIAMOND_WIDTH_RATIO;
            // A child blinks white just before its dash, and keeps a white outline so it stays visible.
            g.fillStyle(e.kind === 'splitterChild' && childFlashesWhite(e) ? COLORS.warn : COLORS.splitter, 1);
            g.fillTriangle(e.x, e.y - r, e.x + w, e.y, e.x - w, e.y);
            g.fillTriangle(e.x, e.y + r, e.x + w, e.y, e.x - w, e.y);
            if (e.kind === 'splitterChild') {
                g.lineStyle(SPLITTER_CHILD_OUTLINE_WIDTH, COLORS.childOutline, SPLITTER_CHILD_OUTLINE_ALPHA);
                g.beginPath();
                g.moveTo(e.x, e.y - r);
                g.lineTo(e.x + w, e.y);
                g.lineTo(e.x, e.y + r);
                g.lineTo(e.x - w, e.y);
                g.closePath();
                g.strokePath();
            }
            break;
        }
        case 'armored': {
            drawArmored(g, e);
            break;
        }
        case 'carrier': {
            // A wide grey hexagon with a mark in the colour of the kind it drops.
            const h = r * CARRIER_HEIGHT_RATIO;
            g.fillStyle(COLORS.carrier, 1);
            const top = r * CARRIER_TOP_RATIO;
            g.fillRect(e.x - top, e.y - h, top * 2, h * 2);
            g.fillTriangle(e.x - r, e.y, e.x - top, e.y - h, e.x - top, e.y + h);
            g.fillTriangle(e.x + r, e.y, e.x + top, e.y - h, e.x + top, e.y + h);
            g.fillStyle(dropFlashes.isFlashing(e) ? COLORS.warn : COLORS[e.cargo], 1);
            g.fillCircle(e.x, e.y, h * CARRIER_MARK_RATIO);
            break;
        }
        case 'leech': {
            // A flat ellipse with a dark eye: apart from the round heavy by shape as well as colour.
            g.fillStyle(COLORS.leech, 1);
            g.fillEllipse(e.x, e.y, r * 2, r * LEECH_HEIGHT_RATIO * 2);
            g.fillStyle(COLORS.leechEye, 1);
            g.fillCircle(e.x, e.y, r * LEECH_EYE_RATIO);
            break;
        }
        case 'boss':
            // The boss shows its HP on the HUD bar instead of pips.
            drawBoss(g, e, spinClock, hitFlashAge);
            return;
        default: {
            const blinking = e.state === 'warn' && Math.floor(e.stateTime * 10) % 2 === 0;
            g.fillStyle(blinking ? COLORS.warn : COLORS.rammer, 1);
            // Arrow head pointing along the charge direction (straight down until it locks on).
            const h = e.state === 'dash' ? e.heading : Math.PI / 2;
            const cos = Math.cos(h);
            const sin = Math.sin(h);
            g.fillTriangle(
                e.x + cos * r * 1.3, e.y + sin * r * 1.3,
                e.x - cos * r + sin * r, e.y - sin * r - cos * r,
                e.x - cos * r - sin * r, e.y - sin * r + cos * r
            );
        }
    }
    // Remaining HP as small pips under each enemy; the flat carrier hull keeps them snug and hull-wide.
    const carrier = e.kind === 'carrier';
    // The armored pips sit below its shield.
    const below = carrier ? r * CARRIER_HEIGHT_RATIO : e.kind === 'leech' ? r * LEECH_HEIGHT_RATIO
        : e.kind === 'armored' ? r + ARMORED_SHIELD_GAP + ARMORED_SHIELD_WIDTH / 2 : r;
    const pitch = carrier ? CARRIER_PIP_PITCH : PIP_PITCH;
    g.fillStyle(0xffffff, 0.8);
    for (let i = 0; i < e.hp; i++) g.fillRect(e.x - (e.hp * pitch) / 2 + i * pitch, e.y + below + 4, 4, 3);
}

/** A pointed pentagon with its shield, an arc that always faces screen-down, under it. */
function drawArmored(g: GameObjects.Graphics, e: Enemy): void {
    const r = e.radius;
    const w = r * ARMORED_WIDTH_RATIO;
    const shoulder = e.y - r * ARMORED_SHOULDER_RATIO;
    const bottom = e.y + r * ARMORED_BOTTOM_RATIO;
    g.fillStyle(COLORS.armored, 1);
    g.fillTriangle(e.x, e.y - r, e.x + w, shoulder, e.x - w, shoulder);
    g.fillRect(e.x - w, shoulder, w * 2, bottom - shoulder);
    g.lineStyle(ARMORED_SHIELD_WIDTH, COLORS.shield, 1);
    g.beginPath();
    g.arc(e.x, e.y, r + ARMORED_SHIELD_GAP, Math.PI / 2 - ARMORED_SHIELD_HALF_ANGLE, Math.PI / 2 + ARMORED_SHIELD_HALF_ANGLE);
    g.strokePath();
}

/** A spiked gold disc with a dark core; flashes white while telegraphing a charge. */
function drawBoss(g: GameObjects.Graphics, e: Enemy, spinClock: number, hitFlashAge: number): void {
    const r = e.radius;
    const blinking = e.state === 'warn' && Math.floor(e.stateTime * 10) % 2 === 0;
    g.fillStyle(blinking ? COLORS.warn : COLORS.boss, 1);
    const spikes = 10;
    // The scene's own clock keeps the spin going through ending (the world's playing clock stops there)
    // and holds it still while paused.
    const spin = spinClock * 0.5;
    for (let i = 0; i < spikes; i++) {
        const a = (Math.PI * 2 * i) / spikes + spin;
        const b = Math.PI / spikes;
        g.fillTriangle(
            e.x + Math.cos(a) * r * 1.25, e.y + Math.sin(a) * r * 1.25,
            e.x + Math.cos(a - b) * r * 0.8, e.y + Math.sin(a - b) * r * 0.8,
            e.x + Math.cos(a + b) * r * 0.8, e.y + Math.sin(a + b) * r * 0.8
        );
    }
    g.fillCircle(e.x, e.y, r);
    // The warning flash turns the whole boss white, core included.
    g.fillStyle(blinking ? COLORS.warn : COLORS.bossCore, 1);
    g.fillCircle(e.x, e.y, r * 0.45);
    if (hitFlashVisible(hitFlashAge)) {
        // On a white warning frame a white ring would vanish, so use the dark core color there.
        g.lineStyle(BOSS_HIT_FLASH_WIDTH, blinking ? COLORS.bossCore : COLORS.warn, 1);
        g.strokeCircle(e.x, e.y, r);
    }
}
