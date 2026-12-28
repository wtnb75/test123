import { decideDemoInput, demoRunParams, newDemoBotState, takeDemoStep, DEMO_STEP_SECONDS, type DemoBotParams, type DemoBotState } from '../logic/demoBot';
import type { FrameInput } from '../logic/session';
import { Game } from './Game';

/** What the Title hands over when it starts (or rebuilds) the demo: which run this is. */
export interface DemoData {
    run?: number;
}

/**
 * The real game played by a bot behind the Title: the same table, ball, blocks and effects as Game, but with
 * no HUD, no input of its own, no pause, no fade-in and no Result. The Title restarts it now and then with the
 * next run number, which changes how the bot charges the plunger and where it flips (docs/spec/title-demo.md).
 */
export class DemoGame extends Game {
    private botParams: DemoBotParams = demoRunParams(0);
    private botState: DemoBotState = newDemoBotState(0);
    private stepAcc = 0;
    private readonly botInput: FrameInput = { left: false, right: false, charge: false };

    constructor() {
        super('Demo');
    }

    init(data?: unknown): void {
        const run = (data as DemoData | undefined)?.run ?? 0;
        this.botParams = demoRunParams(run);
        this.botState = newDemoBotState(run);
        this.stepAcc = 0;
    }

    protected override beginScene(): void {
        // The Title fades in over the demo (its camera covers this one too).
    }

    protected override setupControls(): void {
        // The bot plays; nothing here listens to the player.
    }

    protected override setupPause(): void {
        // The demo never pauses.
    }

    protected override createGuard(): void {
        // The Title in front owns the "rotate to portrait" notice.
    }

    protected override createHud(): void {
        // No score, balls, stage or charge hint.
    }

    protected override drawHud(): void {
        // See createHud.
    }

    protected override frameInput(deltaMs: number): { input: FrameInput; dt: number } | null {
        const next = takeDemoStep(this.stepAcc, deltaMs / 1000);
        this.stepAcc = next.acc;
        if (!next.step) return null;
        const dt = DEMO_STEP_SECONDS;
        decideDemoInput(this.session, this.botParams, this.botState, dt, this.botInput);
        return { input: this.botInput, dt };
    }

    protected override onResult(): void {
        // The demo keeps its last picture until the Title rebuilds it, so it never opens Result or records a best.
    }
}
