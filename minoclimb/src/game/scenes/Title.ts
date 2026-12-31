import { Scene, type GameObjects } from 'phaser';
import { P } from '../params';
import { DemoRunClock } from '../logic/demoRun';
import { DEV_MAX_STAGE, fitFontSize, titleStart, type TitleStart } from '../logic/stage';
import { DEMO_WINDOW, TITLE_LAYOUT as L } from '../logic/titleLayout';
import { titleStartStage } from '../logic/titleStart';
import { titleBestText } from '../logic/best';
import { bestStore } from './bestStore';
import { progressStore } from './progressStore';
import type { Demo } from './Demo';
import { SceneInput } from './SceneInput';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';

const DEPTH_CURTAIN = 1;
const DEPTH_UI = 2;
const BUTTON_COLOR = 0xffe040;
const SECONDARY_BUTTON_COLOR = 0x4a5368;
const PRIMARY_TEXT_COLOR = '#10131c';
const SECONDARY_TEXT_COLOR = '#f8fafc';
const BUTTON_LABEL_PAD = 8;
const BUTTON_RADIUS = 12;
const FRAME_COLOR = 0x8890a8;
const FRAME_WIDTH = 2;
const FONT = 'sans-serif';

/**
 * The first screen: the name, a small window in which a bot plays the real game (the Demo scene, drawn
 * into that window) and the start buttons: START, or (saved stage 2 or more) the resume `▶ STAGE n` and
 * `STAGE 1`. A black curtain over the window hides the rebuilds of the demo (docs/spec/title-demo.md).
 * Nothing here overlaps the demo.
 */
export class Title extends Scene {
    private clock = new DemoRunClock();
    private controls: SceneInput | null = null;
    private curtain!: GameObjects.Rectangle;
    private start: TitleStart = titleStart(null);

    constructor() {
        super('Title');
    }

    create(): void {
        showGameListLink(this);
        // The Scene instance is reused when the Title comes back, so every per-visit field is reset here.
        this.clock = new DemoRunClock();
        this.controls = new SceneInput(this);
        // The Title reads `minoclimb.progress` only; it never writes it (docs/spec.md "reached stage progress").
        this.start = titleStart(progressStore.load());

        const cx = L.centerX;
        const w = DEMO_WINDOW;
        const midX = w.x + w.width / 2;
        const midY = w.y + w.height / 2;
        this.curtain = this.add.rectangle(midX, midY, w.width, w.height, 0x000000, 1)
            .setAlpha(0).setDepth(DEPTH_CURTAIN);
        this.add.rectangle(midX, midY, w.width + FRAME_WIDTH * 2, w.height + FRAME_WIDTH * 2)
            .setStrokeStyle(FRAME_WIDTH, FRAME_COLOR).setDepth(DEPTH_UI);

        this.add.text(cx, L.nameY, 'MINOCLIMB', {
            fontFamily: FONT, fontSize: `${L.nameSize}px`, color: '#ffffff',
        }).setOrigin(0.5).setDepth(DEPTH_UI);
        // Shown only when there is a record (docs/spec.md "best record").
        const bestText = titleBestText(bestStore);
        if (bestText) {
            this.add.text(cx, L.bestY, bestText, {
                fontFamily: FONT, fontSize: `${L.bestSize}px`, color: '#ffe066',
            }).setOrigin(0.5).setDepth(DEPTH_UI);
        }
        this.buildStartButtons();

        this.events.once('shutdown', () => {
            // Whatever way the Title ends, the demo in its window does not outlive it.
            this.scene.stop('Demo');
        });
        this.scene.launch('Demo');
        this.scene.bringToTop();
    }

    /** The START button, or (saved stage 2 or more) the resume and `STAGE 1` buttons (docs/spec/title-demo.md). */
    private buildStartButtons(): void {
        const { primary, secondary } = this.start;
        if (secondary === null) {
            this.addStartButton(
                L.centerX, L.buttonY, P.START_W, P.START_H, primary.label, L.startLabelSize,
                BUTTON_COLOR, PRIMARY_TEXT_COLOR,
            );
            return;
        }
        this.addStartButton(
            L.resumePrimaryX, L.resumeY, L.resumeWidth, L.resumeHeight, primary.label, L.resumeLabelSize,
            BUTTON_COLOR, PRIMARY_TEXT_COLOR,
        );
        this.addStartButton(
            L.resumeSecondaryX, L.resumeY, L.resumeWidth, L.resumeHeight, secondary.label, L.resumeLabelSize,
            SECONDARY_BUTTON_COLOR, SECONDARY_TEXT_COLOR,
        );
    }

    /** One start button: a rounded rect and its centred label, shrunk to fit when the label is too wide. */
    private addStartButton(
        x: number, y: number, width: number, height: number, label: string, maxSize: number, fill: number, color: string,
    ): void {
        this.add.graphics().setDepth(DEPTH_UI)
            .fillStyle(fill, 1)
            .fillRoundedRect(x - width / 2, y - height / 2, width, height, BUTTON_RADIUS);
        const text = this.add.text(x, y, label, {
            fontFamily: FONT, fontSize: `${maxSize}px`, color, fontStyle: 'bold',
        }).setOrigin(0.5).setDepth(DEPTH_UI);
        const size = fitFontSize((candidate) => {
            text.setFontSize(candidate);
            return text.width;
        }, width - BUTTON_LABEL_PAD, maxSize);
        text.setFontSize(size);
    }

    update(_time: number, deltaMs: number): void {
        if (this.clock.leaving) return;

        // Presses (a key, a tap anywhere) are latched by SceneInput, so even a very short one counts.
        const stage = titleStartStage(this.controls!.read(), this.start);
        if (stage !== null && this.clock.requestStart()) {
            this.scene.stop('Demo');
            // Dev only: `?stage=N` picks the first stage (shared/dev-stage).
            const picked = import.meta.env.DEV ? stageFromQuery(window.location.search, DEV_MAX_STAGE) : null;
            this.scene.start('Game', { stage: picked ?? stage });
            return;
        }

        const demo = this.scene.get('Demo') as Demo;
        // Game time, like the Round's: a long frame (a stall, a tab coming back) is capped at MAX_DT.
        const event = this.clock.update(Math.min(deltaMs, P.MAX_DT * 1000), demo.roundEnded);
        if (event?.kind === 'fade-out') demo.dropEffects();
        if (event?.kind === 'fade-in') {
            // The window is black: a new run starts under the lifting curtain.
            this.scene.stop('Demo');
            this.scene.launch('Demo');
            this.scene.bringToTop();
        }
        this.curtain.setAlpha(1 - this.clock.opacity());

        if (import.meta.env.DEV) {
            // QA only (never part of the production bundle): a read-only view of the Title and its demo.
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Title',
                demoVisible: true,
                demoPhase: this.clock.phase,
                demoRounds: demo.roundEnded ? 1 : 0, // rounds finished in the current run (a run is one round)
                rebuilds: this.clock.rebuilds,
                clock: this.clock.clock,
                curtain: this.curtain.alpha,
                startStage: this.start.primary.stage,
                secondaryStage: this.start.secondary?.stage ?? null,
            };
        }
    }
}
