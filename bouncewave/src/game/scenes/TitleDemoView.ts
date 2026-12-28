import type { GameObjects, Scene } from 'phaser';
import {
    DEMO_BORDER,
    DEMO_CROP_TOP,
    DEMO_FIELD_HEIGHT,
    DEMO_VIEW_HEIGHT,
    FIELD_LEFT,
    FIELD_RIGHT,
    FIELD_TOP,
    FRAME_WIDTH,
    ITEM_SIZE,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
    SCREEN_WIDTH,
} from '../params';
import { paddleWidth } from '../logic/items';
import type { DemoLayout, DemoState } from '../logic/titleDemo';
import { FormationView } from './formationView';
import { ItemView } from './itemView';
import { ObstacleView } from './obstacleView';
import { BG_COLOR, ENEMY_RED, FRAME_COLOR, myBallTexture, TEX } from './ui';

const WINDOW_BG = 0x0a101c; // a shade darker than the Scene background, so the window reads as a frame
/** Draw order on the Title: the picture, then the strip hiding balls below the window, then the frame; all above the texts (depth 0). */
const DEPTH_PICTURE = 1;
const DEPTH_BOTTOM_STRIP = 2;
const DEPTH_FRAME = 3;
/** Draw order for the Title's texts, above the demo view's strip and frame. */
export const DEPTH_TITLE_TEXT = 4;
const DANGER_THICKNESS = 4; // Run px (the game's 2 would be under 1 on-screen px in the window)

/**
 * The Title's demo window: a reduced picture of the demo Run, drawn with the game's own textures. The picture
 * (background, walls, danger line, sprites) lives in one container so it fades as a whole; the frame around it,
 * and a strip hiding balls that leave through the open bottom, stay put.
 */
export class TitleDemoView {
    private readonly content: GameObjects.Container;
    private readonly obstacleLayer: GameObjects.Container;
    private readonly enemyLayer: GameObjects.Container;
    private readonly enemyBallLayer: GameObjects.Container;
    private readonly myBallLayer: GameObjects.Container;
    private readonly itemLayer: GameObjects.Container;
    private readonly paddle: GameObjects.Image;
    private readonly formation: FormationView;
    private readonly obstacles: ObstacleView;
    private readonly items: ItemView;
    private readonly balls = new Map<number, GameObjects.Image>();
    /** Width the paddle sprite was last sized to (the wide item changes it). */
    private shownPaddleWidth = PADDLE_WIDTH;

    constructor(
        private readonly scene: Scene,
        layout: DemoLayout,
        dangerY: number,
    ) {
        // Run (0, DEMO_CROP_TOP) sits at the window's top-left: nothing above the top wall is shown.
        this.content = scene.add.container(layout.x, layout.y - DEMO_CROP_TOP * layout.scale).setScale(layout.scale).setDepth(DEPTH_PICTURE);
        this.content.add(scene.add.rectangle(0, DEMO_CROP_TOP, SCREEN_WIDTH, DEMO_VIEW_HEIGHT, WINDOW_BG).setOrigin(0, 0));
        this.content.add(this.drawFrame());
        this.content.add(this.drawDangerLine(dangerY));
        this.obstacleLayer = scene.add.container(0, 0);
        this.enemyLayer = scene.add.container(0, 0);
        this.paddle = scene.add.image(SCREEN_WIDTH / 2, 0, TEX.paddle);
        this.enemyBallLayer = scene.add.container(0, 0);
        this.myBallLayer = scene.add.container(0, 0);
        this.itemLayer = scene.add.container(0, 0);
        this.content.add([
            this.obstacleLayer,
            this.enemyLayer,
            this.paddle,
            this.enemyBallLayer,
            this.myBallLayer,
            this.itemLayer,
        ]);
        this.formation = new FormationView(scene, (s) => this.enemyLayer.add(s), false);
        this.obstacles = new ObstacleView(scene, (s) => this.obstacleLayer.add(s));
        this.items = new ItemView(scene, (s) => this.itemLayer.add(s));

        // Hides what overshoots the window's bottom edge: a ball is drawn until its centre is a radius below the
        // field (2 radii stick out); an item until its centre is half ITEM_SIZE below it (ITEM_SIZE sticks out),
        // so an item reaches further than a ball. The strip may cover the top of the best-score row on tight
        // heights, so Title draws its texts above it.
        const overshoot = ITEM_SIZE * layout.scale;
        scene.add
            .rectangle(layout.x + layout.width / 2, layout.y + layout.height + overshoot / 2, layout.width, overshoot, BG_COLOR)
            .setDepth(DEPTH_BOTTOM_STRIP);
        // The frame sits outside the content (the stroke is centred on the edge of a rectangle B larger).
        scene.add
            .rectangle(layout.x + layout.width / 2, layout.y + layout.height / 2, layout.width + DEMO_BORDER, layout.height + DEMO_BORDER)
            .setStrokeStyle(DEMO_BORDER, FRAME_COLOR)
            .setDepth(DEPTH_FRAME);
    }

    /** The walls, as the Game draws them (the bottom stays open). */
    private drawFrame(): GameObjects.Graphics {
        const top = FIELD_TOP - FRAME_WIDTH;
        return this.scene.add
            .graphics()
            .fillStyle(FRAME_COLOR)
            .fillRect(0, top, SCREEN_WIDTH, FRAME_WIDTH)
            .fillRect(0, top, FIELD_LEFT, DEMO_FIELD_HEIGHT - top)
            .fillRect(FIELD_RIGHT, top, SCREEN_WIDTH - FIELD_RIGHT, DEMO_FIELD_HEIGHT - top);
    }

    private drawDangerLine(y: number): GameObjects.Graphics {
        const g = this.scene.add.graphics().fillStyle(ENEMY_RED, 0.45);
        const dash = 12;
        const gap = 8;
        for (let x = FIELD_LEFT; x < FIELD_RIGHT; x += dash + gap) {
            g.fillRect(x, y - DANGER_THICKNESS / 2, Math.min(dash, FIELD_RIGHT - x), DANGER_THICKNESS);
        }
        return g;
    }

    /** Opacity of the picture (the frame, texts and START are not part of it). */
    setAlpha(alpha: number): void {
        this.content.setAlpha(alpha);
    }

    /** Starts over for a new Run: drops every sprite and draws the formation. Call before any `sync`. */
    reset(demo: DemoState): void {
        for (const s of this.balls.values()) s.destroy();
        this.balls.clear();
        this.paddle.setPosition(demo.paddleX, demo.run.paddleY);
        this.syncPaddleWidth(demo.run.wideTimer);
        this.formation.reset(demo.run);
        this.obstacles.reset(demo.run);
        this.items.reset(demo.run);
    }

    /** Draws the state after a `stepDemo` (reads that step's outputs: killed enemies, removed balls, new wave). */
    sync(demo: DemoState): void {
        const run = demo.run;
        this.formation.sync(run);
        this.obstacles.sync(run);
        this.items.sync(run);
        this.paddle.x = demo.paddleX;
        this.syncPaddleWidth(run.wideTimer);

        for (const id of run.removedBallIds) {
            this.balls.get(id)?.destroy();
            this.balls.delete(id);
        }
        for (const b of run.balls) {
            const tex = b.owner === 'mine' ? myBallTexture(b.tier) : TEX.enemyBall;
            let s = this.balls.get(b.id);
            if (!s) {
                s = this.scene.add.image(b.x, b.y, tex);
                (b.owner === 'mine' ? this.myBallLayer : this.enemyBallLayer).add(s);
                this.balls.set(b.id, s);
            } else if (s.texture.key !== tex) {
                s.setTexture(tex);
                // An enemy ball turns into an own ball when the paddle catches it: move it to the own-ball layer.
                if (b.owner === 'mine') this.myBallLayer.add(s);
            }
            s.setPosition(b.x, b.y);
        }
    }

    /** Resizes the paddle sprite when the wide item changes its width. */
    private syncPaddleWidth(wideTimer: number): void {
        const width = paddleWidth(wideTimer);
        if (width === this.shownPaddleWidth) return;
        this.shownPaddleWidth = width;
        this.paddle.setDisplaySize(width, PADDLE_HEIGHT);
    }
}
