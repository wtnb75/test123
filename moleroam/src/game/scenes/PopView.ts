import { Math as PMath, type GameObjects, type Scene } from 'phaser';
import { PARAMS } from '../params';
import { holeCenter, type Pt } from '../logic/board';
import type { Layout } from '../logic/layout';
import type { Pop } from '../logic/pop';
import {
    animalShape,
    bombShape,
    clockShape,
    shadowShape,
    type AnimalKind,
    type ShapePt,
} from '../logic/popShape';
import { DEPTH } from './ui';

/** Body tones: dark rim, middle tone, light highlight. */
type Tones = readonly [number, number, number];

interface Palette {
    readonly tones: Tones;
    readonly outline: number;
    readonly nose: number;
    readonly eye: number;
    readonly innerEar: number;
}

const PALETTES: Record<AnimalKind, Palette> = {
    mole: { tones: [0x5c3716, 0x8b5a2b, 0xb8834f], outline: 0x1a0f05, nose: 0xf0a58f, eye: 0x111111, innerEar: 0xf4a6b6 },
    cat: { tones: [0x8a4a08, 0xffb74d, 0xffe0b2], outline: 0x4a2a08, nose: 0, eye: 0x111111, innerEar: 0xf4a6b6 },
    golden: { tones: [0xb07c00, 0xffc107, 0xfff59d], outline: 0x5a3d00, nose: 0xf7b89f, eye: 0x111111, innerEar: 0xf4a6b6 },
};
const RED_PALETTE: Palette = {
    tones: [0x7a0d12, 0xff1744, 0xff8a9a],
    outline: 0x3a0507,
    nose: 0xff8a9a,
    eye: 0x4a0508,
    innerEar: 0xff7a8a,
};
const CLOCK_FACE_COLOR = 0xffffff;
const CLOCK_RIM_COLOR = 0x333333;
const CLOCK_HAND_PX = 6;
const BOMB_BODY_COLOR = 0x22262d;
const BOMB_OUTLINE_COLOR = 0x0b0d10;
const BOMB_HIGHLIGHT_COLOR = 0x8a94a6;
const BOMB_FUSE_COLOR = 0x8d6e63;
const BOMB_FUSE_OUTLINE_COLOR = 0x2b1d16;
const BOMB_SPARK_COLOR = 0xff8f00;
const BOMB_SPARK_CORE_COLOR = 0xffe082;

/** Graphics only reads x and y of the points it fills, so the layout's plain points can be passed as they are. */
const vectors = (points: readonly ShapePt[]): PMath.Vector2[] => points as unknown as PMath.Vector2[];

/** The objects that show one pop: a shaking dust cloud while it telegraphs, then its body and shadow. */
export class PopView {
    readonly center: Pt;
    body: GameObjects.Container | null = null;
    /** The shadow on the hole, kept in its own layer (below dust and the body) and moved with the body. */
    private shadow: GameObjects.Graphics | null = null;
    /** The graphics of the body, redrawn red when a cat is hit. */
    private graphics: GameObjects.Graphics | null = null;
    /** The animal kind whose body is drawn (null for a clock). */
    private animal: AnimalKind | null = null;
    private dust: GameObjects.Ellipse | null;
    /** A golden mole's twinkling sparkle (null for every other kind). */
    private sparkle: GameObjects.Star | null = null;

    constructor(
        private readonly scene: Scene,
        readonly pop: Pop,
        layout: Layout,
    ) {
        this.center = holeCenter(pop.hole, layout);
        this.dust = scene.add
            .ellipse(this.center.x, this.center.y + 10, PARAMS.dustWidth, PARAMS.dustHeight, 0xd7ccc8, 0.8)
            .setDepth(DEPTH.dust);
        scene.tweens.add({ targets: this.dust, x: this.center.x + 6, scaleX: 1.2, duration: 70, yoyo: true, repeat: -1 });
    }

    get isUp(): boolean {
        return this.body !== null;
    }

    /** The objects that move and fade together with the body (the body and its shadow), for the hit effects. */
    tweenTargets(): (GameObjects.Container | GameObjects.Graphics)[] {
        const targets: (GameObjects.Container | GameObjects.Graphics)[] = [];
        if (this.body) targets.push(this.body);
        if (this.shadow) targets.push(this.shadow);
        return targets;
    }

    /** End of the telegraph: the dust goes and the body rises out of the hole. */
    rise(): void {
        this.removeDust();
        const shadow = this.scene.add
            .graphics()
            .setDepth(DEPTH.shadow)
            .setPosition(this.center.x, this.center.y)
            .setScale(1, 0.1);
        const s = shadowShape();
        shadow.fillStyle(0x000000, PARAMS.popShadowAlpha);
        shadow.fillEllipse(s.cx, s.cy, s.rx * 2, s.ry * 2);
        this.shadow = shadow;
        const container = this.scene.add
            .container(this.center.x, this.center.y)
            .setDepth(DEPTH.body)
            .setScale(1, 0.1);
        const g = this.scene.add.graphics();
        this.graphics = g;
        container.add(g);
        if (this.pop.kind === 'clock') {
            this.drawClock(g);
        } else if (this.pop.kind === 'bomb') {
            this.drawBomb(g);
        } else {
            const animal = this.pop.kind;
            this.animal = animal;
            this.drawAnimal(g, animal, PALETTES[animal]);
            if (animal === 'golden') {
                const shape = animalShape('golden');
                const star = this.scene.add.star(
                    shape.head.x - shape.head.r * 0.35,
                    shape.head.y - shape.head.r * 0.35,
                    4,
                    4,
                    14,
                    0xffffff,
                );
                container.add(star);
                this.sparkle = star;
                this.scene.tweens.add({ targets: star, alpha: 0.25, scale: 0.7, duration: 250, yoyo: true, repeat: -1 });
            }
        }
        this.body = container;
        this.scene.tweens.add({
            targets: [container, shadow],
            scaleY: 1,
            duration: PARAMS.riseMs,
            ease: 'Back.Out',
        });
    }

    /** A cat hit turns the whole body red (the cat is never a clock or a golden mole). */
    reddenBody(): void {
        if (this.animal !== 'cat' || !this.graphics) return;
        this.graphics.clear();
        this.drawAnimal(this.graphics, 'cat', RED_PALETTE);
    }

    /** Pop timed out: the body sinks back into the hole. */
    retract(): void {
        this.removeDust();
        if (!this.body) return;
        const targets = this.tweenTargets();
        for (const t of targets) this.scene.tweens.killTweensOf(t);
        this.stopSparkle();
        this.scene.tweens.add({
            targets,
            scaleY: 0.1,
            duration: PARAMS.retractMs,
            onComplete: () => this.destroy(),
        });
    }

    destroy(): void {
        this.removeDust();
        this.stopSparkle();
        for (const t of this.tweenTargets()) this.scene.tweens.killTweensOf(t);
        this.body?.destroy();
        this.shadow?.destroy();
        this.body = null;
        this.shadow = null;
        this.graphics = null;
        this.animal = null;
    }

    private drawAnimal(g: GameObjects.Graphics, kind: AnimalKind, palette: Palette): void {
        const shape = animalShape(kind);
        const [dark, mid, light] = palette.tones;
        if (shape.ears) {
            for (const ear of shape.ears) {
                const [a, b, c] = ear.points;
                g.fillStyle(mid, 1);
                g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
                g.lineStyle(PARAMS.popOutlinePx, palette.outline, 1);
                g.strokeTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
                const [ia, ib, ic] = ear.inner;
                g.fillStyle(palette.innerEar, 1);
                g.fillTriangle(ia.x, ia.y, ib.x, ib.y, ic.x, ic.y);
            }
        }
        g.fillStyle(dark, 1);
        g.fillPoints(vectors(shape.hull), true);
        g.fillStyle(mid, 1);
        g.fillPoints(vectors(shape.inner), true);
        g.fillStyle(light, 1);
        g.fillCircle(shape.highlight.x, shape.highlight.y, shape.highlight.r);
        g.lineStyle(PARAMS.popOutlinePx, palette.outline, 1);
        g.strokePoints(vectors(shape.hull), true);
        g.fillStyle(palette.eye, 1);
        for (const eye of shape.eyes) g.fillCircle(eye.x, eye.y, eye.r);
        if (shape.nose) {
            g.fillStyle(palette.nose, 1);
            g.fillCircle(shape.nose.x, shape.nose.y, shape.nose.r);
        }
    }

    private drawClock(g: GameObjects.Graphics): void {
        const c = clockShape();
        g.fillStyle(CLOCK_RIM_COLOR, 1);
        g.fillCircle(c.cx, c.cy, c.r);
        g.fillStyle(CLOCK_FACE_COLOR, 1);
        g.fillCircle(c.cx, c.cy, c.r - c.rimPx);
        g.lineStyle(CLOCK_HAND_PX, CLOCK_RIM_COLOR, 1);
        g.lineBetween(c.cx, c.cy, c.cx, c.cy - c.r * 0.6);
        g.lineBetween(c.cx, c.cy, c.cx + c.r * 0.45, c.cy);
    }

    private drawBomb(g: GameObjects.Graphics): void {
        const b = bombShape();
        g.fillStyle(BOMB_BODY_COLOR, 1);
        g.fillCircle(b.cx, b.cy, b.r);
        g.lineStyle(PARAMS.popOutlinePx, BOMB_OUTLINE_COLOR, 1);
        g.strokeCircle(b.cx, b.cy, b.r);
        g.fillStyle(BOMB_HIGHLIGHT_COLOR, 0.9);
        g.fillCircle(b.highlight.x, b.highlight.y, b.highlight.r);
        const [from, to] = b.fuse;
        g.lineStyle(6, BOMB_FUSE_OUTLINE_COLOR, 1);
        g.lineBetween(from.x, from.y, to.x, to.y);
        g.lineStyle(3, BOMB_FUSE_COLOR, 1);
        g.lineBetween(from.x, from.y, to.x, to.y);
        g.fillStyle(BOMB_SPARK_COLOR, 1);
        g.fillCircle(b.spark.x, b.spark.y, b.spark.r);
        g.fillStyle(BOMB_SPARK_CORE_COLOR, 1);
        g.fillCircle(b.spark.x, b.spark.y, b.spark.r * 0.45);
    }

    private stopSparkle(): void {
        if (!this.sparkle) return;
        this.scene.tweens.killTweensOf(this.sparkle);
        this.sparkle = null;
    }

    private removeDust(): void {
        if (!this.dust) return;
        this.scene.tweens.killTweensOf(this.dust);
        this.dust.destroy();
        this.dust = null;
    }
}
