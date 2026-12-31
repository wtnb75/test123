import { MAX_DT, PLAYER_SPEED } from '../core/constants';
import { decideDemoInput, demoMineHazards } from '../core/demoBot';
import { frameRuns } from '../core/pause';
import { Game } from './Game';

/**
 * The real game played by the bot behind the Title: the same world, drawing and effects as Game,
 * but with no HUD, no virtual controller, no pause, no keys or pointer and no game-over screen.
 * The Title scene restarts it.
 */
export class Demo extends Game {
    private demoVx = 0;
    private demoVy = 0;
    private demoMine = false;

    constructor() {
        super('Demo');
    }

    override create(): void {
        this.resetRun();
        this.createWorld();
        this.events.once('shutdown', () => {
            if (import.meta.env.DEV) {
                delete (window as unknown as Record<string, unknown>).__qaDemo;
            }
        });

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the demo's run (never part of the production bundle).
            const qa = {};
            Object.defineProperties(qa, {
                scene: { enumerable: true, get: () => 'Demo' },
                px: { enumerable: true, get: () => this.px },
                py: { enumerable: true, get: () => this.py },
                elapsedMs: { enumerable: true, get: () => this.elapsedMs },
                gameOver: { enumerable: true, get: () => this.gameOver },
                enemies: {
                    enumerable: true,
                    get: () => this.field.enemies.map((e) => ({ kind: e.kind, x: e.x, y: e.y }))
                },
                bullets: { enumerable: true, get: () => this.field.bullets.length },
                mines: {
                    enumerable: true,
                    get: () => this.minefield.mines.map((m) => ({ x: m.x, y: m.y, age: m.age }))
                },
                mineStock: { enumerable: true, get: () => this.mineState.count }
            });
            (window as unknown as { __qaDemo?: unknown }).__qaDemo = qa;
        }
    }

    override update(_time: number, delta: number): void {
        if (!frameRuns(this.pause, this.gameOver)) return;
        this.frameDt = Math.min(Math.max(0, delta), MAX_DT * 1000) / 1000;
        const input = decideDemoInput({
            px: this.px,
            py: this.py,
            elapsedSec: this.elapsedMs / 1000,
            enemies: this.field.enemies,
            bullets: this.field.bullets,
            mines: demoMineHazards(this.minefield.mines),
            mineState: this.mineState
        });
        this.demoVx = input.moveX * PLAYER_SPEED;
        this.demoVy = input.moveY * PLAYER_SPEED;
        this.demoMine = input.placeMine;
        this.stepUpdate();
    }

    protected override readMoveVelocity(): { x: number; y: number } {
        return { x: this.demoVx, y: this.demoVy };
    }

    protected override consumeMineRequest(): boolean {
        const place = this.demoMine;
        this.demoMine = false;
        return place;
    }

    protected override updateHud(): void {
        // The demo draws no HUD.
    }

    protected override setFinalHudScore(): void {
        // The demo draws no HUD.
    }

    protected override drawCauseText(): void {
        // No Japanese cause text on the Title screen.
    }

    protected override onGameOver(): void {
        // The demo never ends in GameOver: the last picture stays until the Title rebuilds it.
    }
}
