// The stone textures (docs/spec.md "石の形", docs/spec/special-gems.md): drawn once into the texture manager, so
// the Game and the Title's demo share them. No files to load.
import type { GameObjects, Scene } from 'phaser';
import { CELL, GEM_INSET, GEM_SHINE_ALPHA, MARK_OUTLINE, MARK_THICKNESS } from '../params';
import { RAINBOW, type Kind } from '../logic/board';
import { gemShape, markSpec, shapeOutline, shinePlacement, type Mark, type Pt } from '../logic/shape';
import { gemKey } from '../logic/special';
import { COLOR, STYLE } from './ui';

/** The kinds that keep their colour; the colour stone has its own texture. */
const COLOURED_KINDS: Kind[] = ['normal', 'lineRow', 'lineCol', 'bomb', 'cross'];

/**
 * One texture per (colour, kind): the colour's silhouette (circle, square, triangle, diamond, hexagon or star;
 * docs/spec.md "石の形") with a highlight, plus the mark of a special stone (a bar for a line, a ring for a
 * bomb, a cross for a cross stone) inside it, and one colour wheel for the colour stone. Made once and kept for
 * the whole page.
 */
export function makeGemTextures(scene: Scene): void {
    const make = (key: string, draw: (g: GameObjects.Graphics) => void) => {
        if (scene.textures.exists(key)) return;
        const g = scene.add.graphics();
        draw(g);
        g.generateTexture(key, CELL, CELL);
        g.destroy();
    };
    const mid = CELL / 2;
    COLOR.gems.forEach((color, i) => {
        const shape = gemShape(i);
        for (const kind of COLOURED_KINDS) {
            make(gemKey(i, kind), (g) => {
                const shine = shinePlacement(shape);
                fillOutline(g, color, shapeOutline(shape));
                g.fillStyle(0xffffff, GEM_SHINE_ALPHA).fillCircle(shine.x, shine.y, shine.r);
                drawMark(g, markSpec(shape, kind));
            });
        }
    });
    make(gemKey(RAINBOW, 'rainbow'), (g) => {
        const radius = mid - GEM_INSET;
        const slice = (Math.PI * 2) / COLOR.gems.length;
        COLOR.gems.forEach((color, i) => {
            const from = -Math.PI / 2 + i * slice;
            g.fillStyle(color, 1).slice(mid, mid, radius, from, from + slice, false).fillPath();
        });
        g.lineStyle(STYLE.wheelRim, COLOR.mark, 1).strokeCircle(mid, mid, radius - STYLE.wheelRim / 2);
    });
}

/** Fills a silhouette as one path (separate triangles leave faint seams where their edges meet). */
function fillOutline(g: GameObjects.Graphics, color: number, outline: readonly Pt[]) {
    g.fillStyle(color, 1).fillPoints(outline as unknown as Parameters<GameObjects.Graphics['fillPoints']>[0], true);
}

/** The white mark (with a dark outline, so it reads on every colour) of a line, bomb or cross stone; null for none. */
function drawMark(g: GameObjects.Graphics, mark: Mark | null) {
    if (mark === null) return;
    const out = MARK_OUTLINE;
    if (mark.type === 'bar') {
        g.fillStyle(COLOR.markOutline, 1).fillRect(mark.x - out, mark.y - out, mark.w + 2 * out, mark.h + 2 * out);
        g.fillStyle(COLOR.mark, 1).fillRect(mark.x, mark.y, mark.w, mark.h);
    } else if (mark.type === 'cross') {
        const half = mark.len / 2;
        const ht = mark.t / 2;
        g.fillStyle(COLOR.markOutline, 1);
        g.fillRect(mark.x - half - out, mark.y - ht - out, mark.len + 2 * out, mark.t + 2 * out);
        g.fillRect(mark.x - ht - out, mark.y - half - out, mark.t + 2 * out, mark.len + 2 * out);
        g.fillStyle(COLOR.mark, 1);
        g.fillRect(mark.x - half, mark.y - ht, mark.len, mark.t);
        g.fillRect(mark.x - ht, mark.y - half, mark.t, mark.len);
    } else {
        g.lineStyle(MARK_THICKNESS + 2 * MARK_OUTLINE, COLOR.markOutline, 1).strokeCircle(mark.x, mark.y, mark.r);
        g.lineStyle(MARK_THICKNESS, COLOR.mark, 1).strokeCircle(mark.x, mark.y, mark.r);
    }
}

