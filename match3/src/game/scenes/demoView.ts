// The Title's demo window (docs/spec/title-demo.md "デモ窓の見た目"): a small copy of the board that replays the
// moves of the demo bot with the Game's order and durations (swap, clear, fall, refill; no score, no pop-ups).
import type { GameObjects, Scene, Time } from 'phaser';
import { CELL, CLEAR_MS, DEMO_HOLD_MS, FALL_MS_PER_CELL, PANEL_RADIUS, SWAP_MS } from '../params';
import type { Kind, Pos } from '../logic/board';
import type { DemoWindow } from '../logic/layout';
import { thinkTimeline, type DemoDetail } from '../logic/demo';
import type { Round, Step } from '../logic/round';
import { gemKey } from '../logic/special';
import { BG_COLOR, COLOR, STYLE } from './ui';

type Gem = GameObjects.Image;

/** Draw order inside the Title: the window, the stones, the frame, then the cover that hides refills above the window. */
export const DEMO_DEPTH = { panel: 0, gems: 1, frame: 2, cover: 3 } as const;
/** Depth of the Title's own texts: above the cover. */
export const TITLE_TEXT_DEPTH = 4;

export class DemoView {
    private readonly panel: GameObjects.Graphics;
    private readonly cover: GameObjects.Rectangle;
    private readonly layer: GameObjects.Container;
    private readonly frame: GameObjects.Rectangle;
    private gems: (Gem | null)[][] = [];
    private playing = false;
    private rest: Time.TimerEvent | null = null;
    /** Bumped by `cancel`, so a replay that was cut off does not touch the board afterwards. */
    private generation = 0;
    private readonly scale: number;

    constructor(
        private readonly scene: Scene,
        private readonly win: DemoWindow,
    ) {
        this.scale = win.cell / CELL;
        this.panel = scene.add
            .graphics()
            .fillStyle(COLOR.panel, 1)
            .fillRoundedRect(win.x, win.y, win.side, win.side, PANEL_RADIUS)
            .setDepth(DEMO_DEPTH.panel);
        this.layer = scene.add.container(win.boardX, win.boardY).setDepth(DEMO_DEPTH.gems);
        // The frame the bot "thinks" with: the Game's selection frame, one demo cell big.
        this.frame = scene.add
            .rectangle(0, 0, win.cell, win.cell)
            .setStrokeStyle(Math.max(2, Math.round((STYLE.selectionWidth * win.cell) / CELL)), COLOR.selection)
            .setVisible(false)
            .setDepth(DEMO_DEPTH.frame);
        // Refills fall in from above the window: this cover (the Title's background) hides them above its top edge.
        this.cover = scene.add
            .rectangle(0, 0, scene.scale.gameSize.width, win.y, BG_COLOR)
            .setOrigin(0, 0)
            .setDepth(DEMO_DEPTH.cover);
    }

    /** Whether the last move is still being replayed. */
    get busy(): boolean {
        return this.playing;
    }

    /** The stones' opacity (the run is being rebuilt); the window itself stays. */
    setOpacity(alpha: number): void {
        this.layer.setAlpha(alpha);
    }

    /** Drops a replay in progress. A cut-off tween usually never resolves its promise; one that resolved in the same frame is stopped by the `generation` checks. */
    cancel(): void {
        this.generation++;
        this.playing = false;
        this.frame.setVisible(false);
        this.rest?.remove(false);
        this.rest = null;
        this.scene.tweens.killTweensOf(this.layer.list);
    }

    /** Removes the window and its stones (the Title switched the demo's rule or is leaving). */
    destroy(): void {
        this.cancel();
        this.layer.destroy(true);
        this.frame.destroy();
        this.panel.destroy();
        this.cover.destroy();
    }

    /** Draws the board of `round` as it is now (a new run, a rebuilt run, or the end of a cut-off replay). */
    redraw(round: Round): void {
        this.cancel();
        this.drawBoard(round);
    }

    /** Rebuilds the stones from `round` without touching a replay in progress (the end of a move's replay). */
    private drawBoard(round: Round): void {
        this.layer.removeAll(true);
        this.gems = round.board.map((row, r) =>
            row.map((color, c) => this.spawn(r, c, color as number, round.kinds[r][c])),
        );
    }

    /**
     * Plays one move: the frame's rests, the swap, every step of the chain, then the hold. `round` already holds the
     * final board. `busy` is true from the first line (before any await) until the hold is over.
     */
    async play(detail: DemoDetail, round: Round): Promise<void> {
        const generation = ++this.generation;
        this.playing = true;
        for (const rest of thinkTimeline(detail.decoys, detail.a)) {
            const at = this.centre(rest.cell.r, rest.cell.c);
            this.frame.setPosition(this.win.boardX + at.x, this.win.boardY + at.y).setVisible(true);
            await this.wait(rest.endMs - rest.startMs);
            if (generation !== this.generation) return;
        }
        this.frame.setVisible(false);
        await this.swap(detail.a, detail.b);
        for (const step of detail.steps) {
            if (generation !== this.generation) return;
            await this.playStep(step, round.board[0].length, generation);
        }
        if (generation !== this.generation) return;
        if (detail.shuffled) this.drawBoard(round);
        await this.wait(DEMO_HOLD_MS);
        if (generation !== this.generation) return;
        this.playing = false;
    }

    private centre(r: number, c: number): { x: number; y: number } {
        return { x: (c + 0.5) * this.win.cell, y: (r + 0.5) * this.win.cell };
    }

    private spawn(row: number, c: number, color: number, kind: Kind): Gem {
        const at = this.centre(row, c);
        const gem = this.scene.add.image(at.x, at.y, gemKey(color, kind)).setScale(this.scale);
        this.layer.add(gem);
        return gem;
    }

    /** Waits on the Scene's clock (it stops with the rotate notice). A cut-off wait never resolves. */
    private wait(ms: number): Promise<void> {
        return new Promise((resolve) => {
            this.rest = this.scene.time.delayedCall(ms, () => {
                this.rest = null;
                resolve();
            });
        });
    }

    private tween(targets: object | object[], props: object, duration: number): Promise<void> {
        return new Promise((resolve) => {
            this.scene.tweens.add({ targets, ...props, duration, onComplete: () => resolve() });
        });
    }

    private async swap(a: Pos, b: Pos): Promise<void> {
        const ga = this.gems[a.r][a.c] as Gem;
        const gb = this.gems[b.r][b.c] as Gem;
        this.gems[a.r][a.c] = gb;
        this.gems[b.r][b.c] = ga;
        await Promise.all([
            this.tween(ga, this.centre(b.r, b.c), SWAP_MS),
            this.tween(gb, this.centre(a.r, a.c), SWAP_MS),
        ]);
    }

    private async playStep(step: Step, cols: number, generation: number): Promise<void> {
        // The stones that turn into special stones stay; they change their look as the others shrink.
        for (const s of step.spawned) (this.gems[s.r][s.c] as Gem).setTexture(gemKey(s.color, s.kind));
        const dying = step.cleared.map((p) => this.gems[p.r][p.c] as Gem);
        step.cleared.forEach((p) => (this.gems[p.r][p.c] = null));
        await this.tween(dying, { scale: 0, alpha: 0 }, CLEAR_MS);
        // The replay may have been cut off in this very frame (the tween update runs before the Scene's update, the
        // continuation after it): the board was rebuilt, so the rest of this step must not touch it.
        if (generation !== this.generation) return;
        dying.forEach((g) => g.destroy());

        const jobs: Promise<void>[] = [];
        for (const f of step.falls) {
            const g = this.gems[f.from][f.c] as Gem;
            this.gems[f.from][f.c] = null;
            this.gems[f.to][f.c] = g;
            const y = this.centre(f.to, f.c).y;
            jobs.push(this.tween(g, { y, ease: 'Quad.easeIn' }, FALL_MS_PER_CELL * (f.to - f.from)));
        }
        const perColumn = new Array<number>(cols).fill(0);
        step.added.forEach((a) => perColumn[a.c]++);
        for (const a of step.added) {
            const g = this.spawn(a.r - perColumn[a.c], a.c, a.color, 'normal');
            this.gems[a.r][a.c] = g;
            jobs.push(this.tween(g, { y: this.centre(a.r, a.c).y, ease: 'Quad.easeIn' }, FALL_MS_PER_CELL * perColumn[a.c]));
        }
        await Promise.all(jobs);
    }
}
