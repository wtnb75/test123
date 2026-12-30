import type { GameObjects, Scene } from 'phaser';
import { PARAMS } from '../params';
import { placeFloatText } from '../logic/float';
import { MARK_HIT } from '../logic/marks';
import type { Layout } from '../logic/layout';
import type { PopView } from './PopView';
import { DEPTH, UI_FONT } from './ui';

/**
 * A text that rises and fades. (x, y) is where it would start, in board coordinates; the start is moved
 * so that it, and where it rises to, stay inside the screen.
 */
const floatText = (scene: Scene, layout: Layout, x: number, y: number, text: string, color: string, size: number): void => {
    const cam = scene.cameras.main;
    const t = scene.add
        .text(x, y, text, { fontFamily: UI_FONT, fontSize: `${size}px`, color, stroke: '#000000', strokeThickness: 5 })
        .setOrigin(0.5)
        .setDepth(DEPTH.text);
    const at = placeFloatText({ x: x - cam.scrollX, y: y - cam.scrollY }, t.width, t.height, layout);
    const startY = at.y + cam.scrollY;
    t.setPosition(at.x + cam.scrollX, startY);
    scene.tweens.add({
        targets: t,
        y: startY - PARAMS.floatTextRisePx,
        alpha: 0,
        duration: PARAMS.floatTextMs,
        onComplete: () => t.destroy(),
    });
};

/** The red veil of a cat hit: fixed to the screen, invisible until used, below the HUD. */
export const createCatVeil = (scene: Scene, layout: Layout): GameObjects.Rectangle => {
    const { r, g, b } = PARAMS.catFlashColor;
    // a little larger than the screen so a camera shake never shows its edge
    return scene.add
        .rectangle(layout.viewW / 2, layout.viewH / 2, layout.viewW + 40, layout.viewH + 40, (r << 16) | (g << 8) | b)
        .setScrollFactor(0)
        .setDepth(DEPTH.overlay)
        .setAlpha(0);
};

/**
 * A mole, a golden mole or a clock was whacked: squash, star burst, the floating label, a light shake (ignored while
 * a cat shake runs). `color` is the label's colour: yellow for a mole's "+N" (the default), gold for a golden mole's
 * "+50", blue for a clock's "+Ns".
 */
export const playMoleHit = (scene: Scene, view: PopView, label: string, layout: Layout, color = '#ffee58'): void => {
    const { x, y } = view.center;
    scene.cameras.main.shake(PARAMS.hitShakeMs, PARAMS.hitShakeIntensity, false);
    floatText(scene, layout, x, y - 90, label, color, 40);
    for (let i = 0; i < PARAMS.starCount; i++) {
        const a = (i / PARAMS.starCount) * Math.PI * 2;
        const star = scene.add.circle(x, y - 10, 7, 0xffee58).setDepth(DEPTH.fx);
        scene.tweens.add({
            targets: star,
            x: x + Math.cos(a) * PARAMS.starSpread,
            y: y - 10 + Math.sin(a) * PARAMS.starSpread,
            alpha: 0,
            duration: PARAMS.starMs,
            onComplete: () => star.destroy(),
        });
    }
    squash(scene, view);
};

/**
 * A bomb was whacked: a light shake, a ring spreading from it, the bomb's squash and each cleared pop's
 * squash (no red veil or flight for the cats). A "+total" label floats up when the blast scored.
 */
export const playBombHit = (
    scene: Scene,
    bomb: PopView,
    cleared: readonly PopView[],
    gained: number,
    layout: Layout,
): void => {
    const { x, y } = bomb.center;
    scene.cameras.main.shake(PARAMS.hitShakeMs, PARAMS.hitShakeIntensity, false);
    const ring = scene.add.circle(x, y, 30).setStrokeStyle(6, 0xffab40).setDepth(DEPTH.fx);
    scene.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: PARAMS.starMs, onComplete: () => ring.destroy() });
    if (gained > 0) floatText(scene, layout, x, y - 90, `${MARK_HIT} +${gained}`, '#ffee58', 40);
    squash(scene, bomb);
    for (const view of cleared) squash(scene, view);
};

const squash = (scene: Scene, view: PopView): void => {
    if (!view.body) {
        view.destroy();
        return;
    }
    const targets = view.tweenTargets();
    for (const target of targets) scene.tweens.killTweensOf(target);
    scene.tweens.add({
        targets,
        scaleY: 0.2,
        scaleX: 1.4,
        alpha: 0,
        duration: PARAMS.squashMs,
        onComplete: () => view.destroy(),
    });
};

/** A cat was hit: red veil, hard shake (overrides a mole shake), "-N", the cat flies off. */
export const playCatHit = (
    scene: Scene,
    view: PopView,
    label: string,
    veil: GameObjects.Rectangle,
    layout: Layout,
): void => {
    const { x, y } = view.center;
    scene.tweens.killTweensOf(veil);
    veil.setAlpha(PARAMS.catFlashAlpha);
    scene.tweens.add({ targets: veil, alpha: 0, duration: PARAMS.catFlashMs });
    scene.cameras.main.shake(PARAMS.catShakeMs, PARAMS.catShakeIntensity, true);
    floatText(scene, layout, x, y - 90, label, '#ff5252', 40);
    if (!view.body) {
        view.destroy();
        return;
    }
    view.reddenBody();
    const targets = view.tweenTargets();
    for (const target of targets) scene.tweens.killTweensOf(target);
    scene.tweens.add({
        targets,
        y: view.body.y - PARAMS.catFlyHeight,
        alpha: 0,
        angle: 180,
        duration: PARAMS.catFlyMs,
        onComplete: () => view.destroy(),
    });
};

/** The streak multiplier went up: "×N!" above the screen center, fixed to the screen, rising and fading. */
export const playStreakAnnounce = (scene: Scene, layout: Layout, multiplier: number): void => {
    const y = layout.viewH / 2 - PARAMS.streakTextOffsetY;
    const t = scene.add
        .text(layout.viewW / 2, y, `×${multiplier}!`, {
            fontFamily: UI_FONT,
            fontSize: `${PARAMS.streakTextSize}px`,
            color: '#ffee58',
            stroke: '#000000',
            strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(DEPTH.streak);
    scene.tweens.add({
        targets: t,
        y: y - PARAMS.streakTextRisePx,
        alpha: 0,
        duration: PARAMS.streakTextMs,
        onComplete: () => t.destroy(),
    });
};

/** A whiff (also a tap on a telegraphing hole): a white ring and a small "miss" where the player tapped. */
export const playMiss = (scene: Scene, x: number, y: number, layout: Layout): void => {
    const ring = scene.add.circle(x, y, 20).setStrokeStyle(4, 0xffffff).setDepth(DEPTH.fx);
    scene.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: PARAMS.ringMs, onComplete: () => ring.destroy() });
    floatText(scene, layout, x, y - 30, 'miss', '#cfd8dc', 22);
};
