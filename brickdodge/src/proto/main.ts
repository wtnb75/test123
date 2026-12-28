import { AUTO, Game, Scale, Types } from 'phaser';
import { PARAMS as P } from './params';
import { ProtoScene } from './ProtoScene';

const config: Types.Core.GameConfig = {
    type: AUTO,
    width: P.width,
    height: P.height,
    parent: 'game-container',
    backgroundColor: '#14181f',
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH,
    },
    scene: [ProtoScene],
};

const StartGame = (parent: string) => new Game({ ...config, parent });

export default StartGame;
