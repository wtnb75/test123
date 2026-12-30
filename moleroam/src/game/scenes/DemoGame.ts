import type { GameObjects } from 'phaser';
import { PARAMS } from '../params';
import type { Pt } from '../logic/board';
import { isInView } from '../logic/arrow';
import { decideDemo, newDemoMove, type DemoSight } from '../logic/demoBot';
import { placeFloatText } from '../logic/float';
import type { Layout } from '../logic/layout';
import { demoMark } from '../logic/marks';
import type { Pop } from '../logic/pop';
import { Game } from './Game';
import { DEPTH, UI_FONT } from './ui';

/** What the Title hands over when it starts (or restarts) the demo. */
export interface DemoData {
    layout: Layout;
}

/** Font size of the rule mark floating over a pop in the demo (logical px; about 15 px at 375 x 550). */
const DEMO_MARK_SIZE = 36;
/** How far above the hole centre the mark floats. */
const DEMO_MARK_OFFSET_Y = 112;

/**
 * The real game played by a bot behind the Title: the same board, pops, arrows and effects as Game, but no
 * HUD, no input of its own, no fade-in, no stages and no Result. The Title restarts it now and then.
 */
export class DemoGame extends Game {
    private readonly move = newDemoMove();
    private readonly sightPops: Pop[] = [];
    private readonly marks = new Map<Pop, GameObjects.Text>();
    private readonly sight: DemoSight = {
        now: 0,
        view: { x: 0, y: 0, w: 0, h: 0 },
        layout: this.layout,
        pops: this.sightPops,
    };

    constructor() {
        super('Demo');
    }

    override create(data?: unknown) {
        this.marks.clear();
        super.create(data);
    }

    /** The Title decides the size once; the demo uses the layout it is given and never picks again. */
    protected override chooseLayout(data?: unknown): Layout {
        return (data as DemoData).layout;
    }

    protected override beginScene(): void {
        // The Title fades in (its camera covers this one too).
    }

    protected override setupInput(): void {
        // The bot plays; nothing here listens to the player.
    }

    protected override teardownInput(): void {
        // Nothing was registered.
    }

    protected override setupPause(): void {
        // The demo behind the Title never pauses: it has no veil and no triggers.
    }

    protected override setupGuide(): void {
        // The first-operation guide belongs to the real Game; the Title's demo does not show it.
    }

    protected override updateGuide(_dtMs: number): void {
        // See setupGuide.
    }

    protected override frameTimeMs(deltaMs: number): number {
        // The demo plays with the whole delta the Title hands it, as it did before auto-pause.
        return deltaMs;
    }

    protected override createHud(): void {
        // No score, time or aiming ring.
    }

    protected override updateHud(): void {
        // No HUD in the demo; the rule marks float over the pops instead (docs/spec/title-demo.md).
        this.updateDemoMarks();
    }

    protected override announceStreak(): void {
        // The "×N!" message belongs to the HUD layer, which the demo does not draw.
    }

    protected override timeUp(): void {
        // The run is rebuilt long before the clock runs out; should it ever run out, the last picture stays.
    }

    protected override reachedTarget(): boolean {
        return false; // the demo has no stages and no target
    }

    /**
     * Shows ✓ +10 over each up mole and ✗ -20 over each up cat (and the clock's seconds) while the pop is in
     * view; removes the rest. Off-screen pops get no mark: clamping one to the edge would float it over nothing.
     */
    private updateDemoMarks(): void {
        const seen = new Set<Pop>();
        const cam = this.cameras.main;
        const screen = { x: cam.scrollX, y: cam.scrollY, w: this.layout.viewW, h: this.layout.viewH };
        for (const view of this.live) {
            const mark = demoMark(view.pop, this.elapsedMs);
            if (!mark || !isInView(view.center, screen)) continue;
            seen.add(view.pop);
            let text = this.marks.get(view.pop);
            if (!text) {
                text = this.add
                    .text(0, 0, mark.text, {
                        fontFamily: UI_FONT,
                        fontSize: `${DEMO_MARK_SIZE}px`,
                        color: mark.color,
                        stroke: '#000000',
                        strokeThickness: 5,
                    })
                    .setOrigin(0.5)
                    .setDepth(DEPTH.text);
                this.marks.set(view.pop, text);
            }
            text.setText(mark.text).setColor(mark.color);
            // Keep the mark inside the screen, like the floating hit texts, so it is never cut at an edge.
            const shown = placeFloatText(
                {
                    x: view.center.x - cam.scrollX,
                    y: view.center.y - DEMO_MARK_OFFSET_Y - cam.scrollY,
                },
                text.width,
                text.height,
                this.layout,
            );
            text.setPosition(shown.x + cam.scrollX, shown.y + cam.scrollY);
        }
        for (const [pop, text] of this.marks) {
            if (seen.has(pop)) continue;
            text.destroy();
            this.marks.delete(pop);
        }
    }

    /**
     * The bot taps first, then scrolls like the arrow keys, only slower. It judges at the start of the frame, before
     * this frame's time step (update adds the step to elapsedMs before this runs), as docs/spec.md requires.
     */
    protected override scrollStep(delta: number): void {
        const cam = this.cameras.main;
        const frameStartMs = this.elapsedMs - delta;
        this.sightPops.length = 0;
        for (const v of this.live) this.sightPops.push(v.pop);
        this.sight.now = frameStartMs;
        this.sight.layout = this.layout;
        this.sight.view.x = cam.scrollX;
        this.sight.view.y = cam.scrollY;
        this.sight.view.w = this.layout.viewW;
        this.sight.view.h = this.layout.viewH;
        decideDemo(this.sight, this.move);
        if (this.move.strike) this.strike(this.move.strikeX, this.move.strikeY, frameStartMs);
        const step = (PARAMS.scrollSpeed * PARAMS.demoScrollRatio * delta) / 1000;
        const by: Pt = { x: this.move.moveX * step, y: this.move.moveY * step };
        this.scrollBy(by);
    }
}
