import { Scene } from 'phaser';
import type { Input } from 'phaser';
import { showGameListLink } from 'game-list-link';
import { loadBest } from '../logic/best';
import { isForPage } from '../logic/controls';
import { titleOffset } from '../logic/layout';
import { SCREEN_WIDTH } from '../params';
import { addLabel, applyScreenSize, listen } from './ui';

const HOW_TO = [
    '球をよけて足場の下へ脱出！',
    '上から踏むと跳ね返せる',
    '球を飛び越すと点が入る',
    '下まで抜けたら次の面へ',
    '3 面抜けたら全クリア',
    '',
    'ドラッグ・← → で移動',
    'タップ・Space・↑ でジャンプ',
];

export class Title extends Scene {
    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        applyScreenSize(this);
        const cx = SCREEN_WIDTH / 2;
        const dy = titleOffset(this.scale.height);
        addLabel(this, cx, 160 + dy, 'BRICK DODGE', 68, '#00e5ff');
        addLabel(this, cx, 420 + dy, HOW_TO.join('\n'), 36).setLineSpacing(10);
        const best = loadBest();
        if (best !== null) addLabel(this, cx, 700 + dy, `自己ベスト ${best} 点`, 44, '#ffeb3b');

        const start = () => {
            // A still-focused game-list link would take Enter away from the game.
            (document.activeElement as HTMLElement | null)?.blur();
            this.scene.start('Game');
        };

        const button = this.add.rectangle(cx, 840 + dy, 400, 150, 0x2e7d32).setInteractive();
        addLabel(this, cx, 840 + dy, 'START', 60);
        // Start on release, so that the finger is not carried into the game.
        let pressed = false;
        button.on('pointerdown', (pointer: Input.Pointer) => (pressed = pointer.button === 0));
        button.on('pointerout', () => (pressed = false));
        button.on('pointerup', () => {
            if (pressed) start();
        });
        listen(this, 'keydown', (event) => {
            if (isForPage(event) || event.repeat || (event.code !== 'Space' && event.code !== 'Enter')) return;
            event.preventDefault();
            start();
        });
    }
}
