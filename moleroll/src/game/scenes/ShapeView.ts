// Draws the solid, its holes, the Pops and the direction arrows with one Graphics object
// (docs/spec.md "Game の盤面", "方向矢印", docs/spec/tetrahedron.md). Point arrays are reused so a frame allocates little.
import { Math as PMath, type GameObjects, type Scene } from 'phaser';
import { CAMERA_DISTANCE, CUBE_SCALE_PX, HOLE_RADIUS, MOUND_RADIUS, POP_OUTLINE_PX } from '../params';
import { arrowFor, arrowPulseScale, arrowTriangle, hasArrow, popArrowVisible } from '../logic/arrow';
import type { Pop, Kind } from '../logic/pop';
import { popPoint } from '../logic/hit';
import { apply, isFacing, project, type Mat3, type Point, type Vec3 } from '../logic/math';
import { createPopLayout, layoutPop, type Ear, type PopLayout } from '../logic/popShape';
import type { Shape } from '../logic/shape';
import { DEPTH } from './ui';

/** What ShapeView draws: a pose, the Pops out, and the seconds played (arrow pulse). A Run or a demo frame fits. */
export interface BoardFrame {
    readonly rot: Mat3;
    readonly pops: readonly Pop[];
    readonly elapsed: number;
}

const CIRCLE_SEGMENTS = 20;
const CIRCLE_COS_SIN: readonly (readonly [number, number])[] = Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
    const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)] as const;
});
/** Light from the upper left, in front (unit length after normalising below). */
const LIGHT: Vec3 = (() => {
    const l: [number, number, number] = [-0.35, -0.6, 0.72];
    const n = Math.hypot(...l);
    return [l[0] / n, l[1] / n, l[2] / n];
})();
const ARROW_COLOR = 0xffa733;
const HOLE_COLOR = 0x1a1208;
/** The soil mound is the face's shade plus this step, so it also shows on dark faces. */
const MOUND_LIGHTEN = 36;
const OUTLINE_COLOR = 0x1a0f05;
const EYE_COLOR = 0x111111;
const NOSE_COLOR = 0xf0a58f;
const INNER_EAR_COLOR = 0xf4a6b6;
/** Clock face and hands (blue-white face, dark blue rim and hands, so it reads apart from mole and cat). */
const CLOCK_DETAIL_COLOR = 0x123a4d;
const SHADOW_ALPHA = 0.35;
/** Body tones: shaded side, lit side, highlight. */
const TONES: Record<Kind, readonly [number, number, number]> = {
    mole: [0x5c3716, 0x8b5a2b, 0xb8834f],
    cat: [0x6c7278, 0x9aa0a6, 0xd2d6da],
    clock: [0x2f6f8f, 0xeaf6ff, 0xffffff],
};

/** Graphics only reads x and y of the points it fills, so the layout's plain points can be passed as they are. */
const vectors = (points: readonly Point[]): PMath.Vector2[] => points as PMath.Vector2[];

export class ShapeView {
    private readonly g: GameObjects.Graphics;
    private readonly circle: PMath.Vector2[] = Array.from({ length: CIRCLE_SEGMENTS }, () => new PMath.Vector2());
    /** Reused point arrays by corner count (4 for the cube's faces, 3 for the tetrahedron's). */
    private readonly polygons = new Map<number, PMath.Vector2[]>();
    private readonly tri: PMath.Vector2[] = Array.from({ length: 3 }, () => new PMath.Vector2());
    /** Pops in drawing order, reused every frame. */
    private readonly order: { pop: Pop; z: number }[] = [];
    /** One layout per Pop in drawing order; grows to the most Pops seen, then reused. */
    private readonly layouts: PopLayout[] = [];
    private readonly innerEar: PMath.Vector2[] = Array.from({ length: 3 }, () => new PMath.Vector2());

    constructor(scene: Scene, private readonly shape: Shape, private readonly origin: Point) {
        this.g = scene.add.graphics().setDepth(DEPTH.cube);
    }

    private polygon(size: number): PMath.Vector2[] {
        let pts = this.polygons.get(size);
        if (!pts) {
            pts = Array.from({ length: size }, () => new PMath.Vector2());
            this.polygons.set(size, pts);
        }
        return pts;
    }

    /** Fills the reused points with a circle on the surface (tangents u, v) round `center`. */
    private setCircle(m: Mat3, center: Vec3, u: Vec3, v: Vec3, r: number): void {
        // Rotate the centre and the two tangents once; each vertex is then plain arithmetic.
        const c = apply(m, center);
        const ru = apply(m, u);
        const rv = apply(m, v);
        for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
            const k = CIRCLE_COS_SIN[i];
            const a = k[0] * r;
            const b = k[1] * r;
            const x = c[0] + ru[0] * a + rv[0] * b;
            const y = c[1] + ru[1] * a + rv[1] * b;
            const z = c[2] + ru[2] * a + rv[2] * b;
            const f = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
            this.circle[i].set(this.origin.x + x * CUBE_SCALE_PX * f, this.origin.y + y * CUBE_SCALE_PX * f);
        }
    }

    /** `arrows` is off for the Title demo, which turns the cube instead of showing direction arrows. */
    draw(board: BoardFrame, arrows = true): void {
        const g = this.g;
        const m = board.rot;
        g.clear();
        this.drawFaces(m);
        this.drawPops(board);
        if (arrows) this.drawArrows(board);
    }

    setAlpha(alpha: number): void {
        this.g.setAlpha(alpha);
    }

    private drawFaces(m: Mat3): void {
        const g = this.g;
        for (const f of this.shape.faces) {
            if (!isFacing(m, f)) continue;
            const n = apply(m, f.normal);
            const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
            const shade = Math.floor(70 + 150 * lit);
            const poly = this.polygon(f.corners.length);
            f.corners.forEach((c, i) => {
                const s = project(apply(m, c), this.origin);
                poly[i].set(s.x, s.y);
            });
            g.fillStyle((shade << 16) | (Math.floor(shade * 0.78) << 8) | Math.floor(shade * 0.5), 1);
            g.fillPoints(poly, true);
            g.lineStyle(3, 0x2a1d0c, 1);
            g.strokePoints(poly, true);
            const soil = Math.min(255, shade + MOUND_LIGHTEN);
            g.fillStyle((soil << 16) | (Math.floor(soil * 0.72) << 8) | Math.floor(soil * 0.42), 1);
            for (const h of this.shape.holes) {
                if (this.shape.faces[h.faceIndex] !== f) continue;
                this.setCircle(m, h.center, h.u, h.v, MOUND_RADIUS);
                g.fillPoints(this.circle, true);
            }
        }
        g.fillStyle(HOLE_COLOR, 1);
        for (const h of this.shape.holes) {
            if (!isFacing(m, h)) continue;
            this.setCircle(m, h.center, h.u, h.v, HOLE_RADIUS);
            g.fillPoints(this.circle, true);
        }
    }

    private drawPops(board: BoardFrame): void {
        const m = board.rot;
        this.order.length = 0;
        for (const pop of board.pops) {
            if (isFacing(m, pop.hole)) this.order.push({ pop, z: popPoint(pop, m)[2] });
        }
        this.order.sort((a, b) => a.z - b.z);
        this.order.forEach(({ pop }, i) => {
            this.layouts[i] ??= createPopLayout();
            layoutPop(this.layouts[i], pop, m, this.origin);
        });
        // every shadow first, so none falls over a Pop behind it
        this.g.fillStyle(0x000000, SHADOW_ALPHA);
        this.order.forEach((_, i) => {
            if (this.layouts[i].drawn) this.g.fillPoints(vectors(this.layouts[i].shadow), true);
        });
        this.order.forEach(({ pop }, i) => {
            if (this.layouts[i].drawn) this.drawPop(this.layouts[i], pop.kind);
        });
    }

    private drawEar(ear: Ear, kind: Kind): void {
        const g = this.g;
        const [, mid] = TONES[kind];
        const [a, b, c] = ear.points;
        g.fillStyle(mid, 1);
        g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
        g.lineStyle(POP_OUTLINE_PX, OUTLINE_COLOR, 1);
        g.strokeTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
        // the pink inside: the same triangle pulled towards its middle
        const cx = (a.x + b.x + c.x) / 3;
        const cy = (a.y + b.y + c.y) / 3;
        ear.points.forEach((p, i) => this.innerEar[i].set(cx + (p.x - cx) * 0.55, cy + (p.y - cy) * 0.55));
        g.fillStyle(INNER_EAR_COLOR, 1);
        g.fillPoints(this.innerEar, true);
    }

    private drawPop(layout: PopLayout, kind: Kind): void {
        const g = this.g;
        const [dark, mid, light] = TONES[kind];
        const { head } = layout;
        if (kind === 'cat') for (const ear of layout.ears) if (!ear.front) this.drawEar(ear, kind);
        g.fillStyle(dark, 1);
        g.fillPoints(vectors(layout.hull), true);
        g.fillStyle(mid, 1);
        g.fillPoints(vectors(layout.inner), true);
        g.fillStyle(light, 1);
        g.fillCircle(head.x - head.r * 0.3, head.y - head.r * 0.35, head.r * 0.32);
        g.lineStyle(POP_OUTLINE_PX, kind === 'clock' ? CLOCK_DETAIL_COLOR : OUTLINE_COLOR, 1);
        g.strokePoints(vectors(layout.hull), true);
        if (kind === 'cat') for (const ear of layout.ears) if (ear.front) this.drawEar(ear, kind);
        if (kind === 'clock') {
            // Two hands from the centre of the face: up and to the right.
            g.lineStyle(POP_OUTLINE_PX, CLOCK_DETAIL_COLOR, 1);
            g.lineBetween(head.x, head.y, head.x, head.y - head.r * 0.6);
            g.lineBetween(head.x, head.y, head.x + head.r * 0.45, head.y);
            g.fillStyle(CLOCK_DETAIL_COLOR, 1);
            g.fillCircle(head.x, head.y, Math.max(2, head.r * 0.12));
            return;
        }
        g.fillStyle(EYE_COLOR, 1);
        for (const eye of layout.eyes) if (eye.visible) g.fillCircle(eye.x, eye.y, head.r * 0.14);
        if (kind === 'mole' && layout.nose.visible) {
            g.fillStyle(NOSE_COLOR, 1);
            g.fillCircle(layout.nose.x, layout.nose.y, head.r * 0.22);
        }
    }

    private drawArrows(board: BoardFrame): void {
        const g = this.g;
        g.fillStyle(ARROW_COLOR, 1);
        const pulse = arrowPulseScale(board.elapsed);
        for (const pop of board.pops) {
            if (!hasArrow(pop, board.rot) || !popArrowVisible(pop)) continue;
            const [tip, b1, b2] = arrowTriangle(arrowFor(pop, board.rot, this.origin), pulse);
            this.tri[0].set(tip.x, tip.y);
            this.tri[1].set(b1.x, b1.y);
            this.tri[2].set(b2.x, b2.y);
            g.fillPoints(this.tri, true);
        }
    }
}
