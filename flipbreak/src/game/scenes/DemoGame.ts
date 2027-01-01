import { addHand } from 'gesture-guide';
import type { GameObjects } from 'phaser';
import { DEMO_FINGER_LEFT, DEMO_FINGER_R, DEMO_FINGER_RIGHT, FRAME_DT_MAX } from '../params';
import { decideDemoInput, demoRunParams, newDemoBotState, takeDemoStep, DEMO_STEP_SECONDS, type DemoBotParams, type DemoBotState } from '../logic/demoBot';
import { demoGuideFrame, newDemoGuideState, PLUNGER_FINGER, stepDemoGuide, type DemoGuideFrame, type DemoGuideView } from '../logic/demoGuide';
import type { FrameInput } from '../logic/session';
import { Game } from './Game';
import { DEPTH } from './ui';

/** What the Title hands over when it starts (or rebuilds) the demo: which run this is. */
export interface DemoData {
    run?: number;
}

/**
 * The real game played by a bot behind the Title: the same table, ball, blocks and effects as Game, but with
 * no HUD, no input of its own, no pause, no fade-in and no Result. The Title restarts it now and then with
 * the next run number, which changes how the bot charges the plunger and where it flips (docs/spec/title-demo.md).
 * Virtual fingers show the bot's flipper presses and its hold-then-release of the plunger, so the operations
 * read without words.
 */
export class DemoGame extends Game {
    private botParams: DemoBotParams = demoRunParams(0);
    private botState: DemoBotState = newDemoBotState(0);
    private stepAcc = 0;
    private readonly botInput: FrameInput = { left: false, right: false, charge: false };
    private guideState = newDemoGuideState();
    private leftFinger!: GameObjects.Container;
    private rightFinger!: GameObjects.Container;
    private plungerFinger!: GameObjects.Container;
    private releaseRing!: GameObjects.Graphics;
    /** The fingers shown this frame (also in the dev-only QA snapshot). */
    private guideFrame: DemoGuideFrame = { left: false, right: false, plunger: 'none', releaseRadius: 0, releaseAlpha: 0 };

    constructor() {
        super('Demo');
    }

    init(data?: unknown): void {
        const run = (data as DemoData | undefined)?.run ?? 0;
        this.botParams = demoRunParams(run);
        this.botState = newDemoBotState(run);
        this.stepAcc = 0;
    }

    override create(data?: { stage?: number }) {
        super.create(data);
        this.guideState = newDemoGuideState();
        this.leftFinger = addHand(this, DEMO_FINGER_R)
            .setPosition(DEMO_FINGER_LEFT.x, DEMO_FINGER_LEFT.y)
            .setDepth(DEPTH.pop)
            .setVisible(false);
        this.rightFinger = addHand(this, DEMO_FINGER_R)
            .setPosition(DEMO_FINGER_RIGHT.x, DEMO_FINGER_RIGHT.y)
            .setDepth(DEPTH.pop)
            .setVisible(false);
        // The plunger finger points right at the lane ball, its hand reaching left over the field.
        this.plungerFinger = addHand(this, DEMO_FINGER_R, { angle: Math.PI / 2 })
            .setPosition(PLUNGER_FINGER.x, PLUNGER_FINGER.y)
            .setDepth(DEPTH.pop)
            .setVisible(false);
        this.releaseRing = this.add.graphics().setDepth(DEPTH.pop).setVisible(false);
    }

    update(time: number, deltaMs: number) {
        super.update(time, deltaMs);
        const view: DemoGuideView = {
            left: this.botInput.left,
            right: this.botInput.right,
            ready: this.session.ready,
            charge: this.botInput.charge,
            phase: this.session.phase,
        };
        stepDemoGuide(this.guideState, view, Math.min(deltaMs / 1000, FRAME_DT_MAX));
        this.renderGuide(demoGuideFrame(this.guideState, view));
    }

    /** Shows the fingers for this frame and the ring left by a release of the plunger. */
    private renderGuide(frame: DemoGuideFrame): void {
        this.guideFrame = frame;
        this.leftFinger.setVisible(frame.left);
        this.rightFinger.setVisible(frame.right);
        this.plungerFinger.setVisible(frame.plunger === 'hold');
        this.releaseRing.setVisible(frame.plunger === 'release');
        if (frame.plunger !== 'release') return;
        this.releaseRing.clear();
        this.releaseRing.lineStyle(2, 0xffffff, frame.releaseAlpha);
        this.releaseRing.strokeCircle(PLUNGER_FINGER.x, PLUNGER_FINGER.y, frame.releaseRadius);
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

    protected override qaExtra(): Record<string, unknown> {
        return { guide: this.guideFrame };
    }

    protected override createHud(): void {
        // No score, balls, stage or first-operation guide.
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

    protected override onStageCleared(): void {
        // The demo never writes reached-stage progress either (docs/spec/title-demo.md).
    }
}
