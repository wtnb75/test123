// brickdodge's wordless screens (AGENTS.md 4.7, B-248): the Title's moving figure (stomp, step over,
// drop through), the first-operation guide in Game and the result panel, on the four screen sizes.
//
//   scripts/qa/up.sh brickdodge
//   scripts/qa/run.sh brickdodge scripts/qa/brickdodge-wordless.mjs /tmp/brickdodge-wordless
//
// Look at the shots: no Japanese on any screen; the Title shows the three acts; the guide hand sits
// clear of the HUD, paddle, player and blocks; nothing is clipped or overlapping.
import { BASE, launch, newPage, report, setHidden, shot, sleep, tap, waitForQa } from './lib.mjs';

const SIZES = [
    ['375x550', 375, 550],
    ['667x310', 667, 310],
    ['390x844', 390, 844],
    ['1280x720', 1280, 720],
];
const START_Y = 840;
const TITLE_BUTTON = { x: 270, y: 700 };

/** The logical size portraitSize gives for a viewport (shared/screen). */
const logical = (w, h) => ({ width: 540, height: Math.min(1170, Math.max(960, Math.round((540 * h) / w))) });

const browser = await launch();
try {
    for (const [name, width, height] of SIZES) {
        const touch = width < 1000;
        const page = await newPage(browser, `brickdodge-${name}`, { viewport: { width, height }, hasTouch: touch });
        await page.goto(BASE);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
        const game = logical(width, height);

        // The three acts of the Title figure, each at the moment its popup / drop is visible.
        await waitForQa(page, () => window.__qa?.figureAct === 'stomp' && window.__qa.figureU >= 0.7, undefined, 10000);
        await shot(page, `${name}-01-title-stomp`);
        await waitForQa(page, () => window.__qa?.figureAct === 'stepOver' && window.__qa.figureU >= 0.5, undefined, 10000);
        await shot(page, `${name}-01-title-stepover`);
        await waitForQa(page, () => window.__qa?.figureAct === 'escape' && window.__qa.figureU >= 0.8, undefined, 10000);
        await shot(page, `${name}-01-title-escape`);

        // START starts the game (touch tap on the button for the small screens, Enter on the desktop).
        const dy = Math.max(0, game.height - 960) / 2;
        if (touch) await tap(page, game, 270, START_Y + dy, { touch: true });
        else await page.keyboard.press('Enter');
        await waitForQa(page, () => window.__qa?.scene === 'Game' && window.__qa.guide === true, undefined, 5000);
        await sleep(350);
        await shot(page, `${name}-02-guide-drag`);
        await sleep(1100);
        await shot(page, `${name}-02-guide-tap`);

        // The page going hidden auto-pauses: the veil shows PAUSED and the play badge, no hint text.
        await setHidden(page, true);
        await waitForQa(page, () => window.__qa?.paused === true, undefined, 5000);
        await sleep(150);
        await shot(page, `${name}-02b-pause`);
        await setHidden(page, false);
        await sleep(100);
        await page.keyboard.press('Space');
        await waitForQa(page, () => window.__qa?.paused === false, undefined, 5000);

        // Force a hit so that the result panel shows, then photograph it.
        await page.evaluate(() => {
            const s = window.__qa.state;
            Object.assign(s.balls[0], { x: s.player.x, y: s.player.y, vx: 0, vy: 0, wait: 0, side: 0, counted: false, stomped: false });
        });
        await waitForQa(page, () => window.__qa?.state?.result === 'hit', undefined, 5000);
        await sleep(900);
        await shot(page, `${name}-03-result`);

        // The TITLE button returns to the Title (the tap target is reachable on every size).
        await tap(page, game, TITLE_BUTTON.x, TITLE_BUTTON.y, { touch });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 5000);
        await page.context().close();
    }
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
