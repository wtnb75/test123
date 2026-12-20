import { AUTO, Game, Scale, Types } from 'phaser';
import { PARAMS } from './params';
import { pickLayout } from './logic/layout';
import { DemoGame } from './scenes/DemoGame';
import { Game as GameScene } from './scenes/Game';
import { Result } from './scenes/Result';
import { StageClear } from './scenes/StageClear';
import { Title } from './scenes/Title';

const StartGame = (parent: string) => {
    // The first Scene starts with the layout for the window's current shape; every later Scene picks again.
    const layout = pickLayout(window.innerWidth, window.innerHeight);
    const config: Types.Core.GameConfig = {
        type: AUTO,
        width: layout.viewW,
        height: layout.viewH,
        parent,
        backgroundColor: '#1f5a27',
        scale: {
            mode: Scale.FIT,
            autoCenter: Scale.CENTER_BOTH,
        },
        // One Pointer object per touch finger the Game follows (the mouse has its own). Phaser normally
        // reports no finger beyond this; PointerTracker enforces the same PARAMS.maxTouchPointers on its own so its rule is testable.
        input: { activePointers: PARAMS.maxTouchPointers },
        // Title is first and launches Demo (the real game played by a bot) behind itself.
        scene: [Title, GameScene, StageClear, Result, DemoGame],
    };
    return new Game(config);
};

export default StartGame;
