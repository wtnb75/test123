import { DT_MAX } from '../params';
import { advanceDemoRun, type DemoRun } from '../logic/demoRun';
import { FIRST_STAGE } from '../logic/stages';
import { Game } from './Game';
import { rotateNoticeActive } from './ui';

/**
 * The real game (stage 1) played by a bot behind the Title: the same world, drawing and cues as Game, but no
 * HUD, hints, input, pause or rotate notice (the Title owns the notice) and no Result. The bot's run starts
 * over when it ends; the Title rebuilds the scene now and then behind its curtain.
 */
export class Demo extends Game {
    private run!: DemoRun;

    constructor() {
        super('Demo');
    }

    create() {
        super.create({ stage: FIRST_STAGE.number });
        this.run = { sim: this.sim, elapsed: 0 };
    }

    protected override addHints(): void {
        // The Title's help lines stand in for the in-game hints.
    }

    protected override createHud(): void {
        // No height, hearts or other HUD behind the Title.
    }

    protected override setupControls(): void {
        // The bot plays; nothing here listens to the player, and the Title stops the demo with itself.
    }

    protected override drawHud(): void {
        // See createHud.
    }

    update(_time: number, deltaMs: number) {
        // Under the rotate notice the demo does not advance (the Title draws the notice over it).
        if (rotateNoticeActive(this)) return;
        const dt = Math.min(DT_MAX, Math.max(0, deltaMs) / 1000);
        this.fx += dt;
        const p = this.sim.player;
        const before = { x: p.x, y: p.y, onGround: p.onGround, vy: p.vy };
        const prev = this.sim;
        this.run = advanceDemoRun(this.run, dt, Math.random);
        this.sim = this.run.sim;
        if (this.sim !== prev) {
            // The bot's run ended and started again from the beginning: drop the old run's dust.
            this.puffs.length = 0;
        } else {
            this.moveEffects(before);
        }
        this.render();
    }
}
