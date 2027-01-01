// mazetd's wordless screens (AGENTS.md 4.7, B-253): Title cards, the first-placement finger guide,
// the failure cues (S/G cell, coin HUD, path), the icon tool buttons and start/speed buttons, the
// next-wave preview with enemy shapes, the pause play icon, the rotate notice icon, and the Result
// screen with English words. Run on the portrait phone, iPhone SE and PC sizes, plus SE landscape.
//
//   scripts/qa/up.sh mazetd
//   scripts/qa/run.sh mazetd scripts/qa/mazetd-wordless.mjs /tmp/mazetd-wordless
//
// Look at the shots: no Japanese on any screen, the guide points at a cell, the three failure cues
// differ, and no icon or text is clipped or overlapping.
import { BASE, launch, newPage, report, setHidden, shot, sleep, tap, waitForQa } from './lib.mjs';

const GAME = { width: 540, height: 960 };
const cell = (col, row) => [46 + 56 * col, 124 + 56 * row];
const POINTS = {
    card1: [98, 470],
    card2: [270, 470],
    start: [270, 748],
    startButton: [186, 904],
    speedButton: [442, 904],
    wallButton: [54, 820],
    turretButton: [162, 820],
    sellButton: [486, 820]
};

const SIZES = [
    ['phone-390x844', { viewport: { width: 390, height: 844 }, hasTouch: true }],
    ['se-375x550', { viewport: { width: 375, height: 550 }, hasTouch: true }],
    ['pc-1280x720', { viewport: { width: 1280, height: 720 } }]
];

const browser = await launch();
try {
    for (const [name, opts] of SIZES) {
        const page = await newPage(browser, name, opts);
        await page.goto(BASE);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
        await sleep(200);
        await shot(page, `${name}-01-title`);

        await tap(page, GAME, POINTS.card2[0], POINTS.card2[1]);
        await sleep(100);
        await shot(page, `${name}-02-title-selected`);
        // Back to the first map (S at col 4 row 0) so the S-cell cue below targets its start cell.
        await tap(page, GAME, POINTS.card1[0], POINTS.card1[1]);
        await sleep(100);
        await tap(page, GAME, POINTS.start[0], POINTS.start[1]);
        await waitForQa(page, () => window.__qa?.scene === 'Game', undefined, 5000);
        await waitForQa(page, () => window.__qa?.guideTarget !== null, undefined, 2000);
        await sleep(500);
        const target = await page.evaluate(() => window.__qa.guideTarget);
        const preview = await page.evaluate(() => window.__qa.preview);
        console.log(`${name} guide target ${JSON.stringify(target)}, preview ${JSON.stringify(preview)}`);
        await shot(page, `${name}-03-game-guide`);

        const [gx, gy] = cell(target.col, target.row);
        await tap(page, GAME, gx, gy);
        await waitForQa(page, () => window.__qa?.coins === 55, undefined, 3000);
        await sleep(150);
        await shot(page, `${name}-04-placed`);

        // Failure cue 1: S cell blinks red.
        const [sx, sy] = cell(4, 0);
        await tap(page, GAME, sx, sy);
        await sleep(50);
        await shot(page, `${name}-05-fail-ends`);
        await sleep(450);

        // Failure cue 2: the coin icon in HUD row 2 and the coin count blink red.
        await page.evaluate(() => window.__qa.setup(1, 10, 1));
        await tap(page, GAME, ...cell(0, 1));
        await sleep(50);
        await shot(page, `${name}-06-fail-coins`);
        await sleep(450);
        await page.evaluate(() => window.__qa.setup(1, 10, 60));

        // Failure cue 3: sealing S off flashes the whole remaining path red.
        await tap(page, GAME, ...cell(3, 0));
        await waitForQa(page, () => window.__qa?.coins === 55, undefined, 3000);
        await tap(page, GAME, ...cell(5, 0));
        await waitForQa(page, () => window.__qa?.coins === 50, undefined, 3000);
        await tap(page, GAME, ...cell(4, 1));
        await sleep(50);
        await shot(page, `${name}-07-fail-blocked`);
        await sleep(450);
        await page.evaluate(() => window.__qa.setup(1, 10, 60));

        // Select turret: the icon is highlighted; select the tower panel buttons later.
        await tap(page, GAME, POINTS.turretButton[0], POINTS.turretButton[1]);
        await sleep(100);
        await shot(page, `${name}-08-tool-turret`);

        // Start the wave, pause it with the play icon, then let the single life go to reach Result.
        await tap(page, GAME, POINTS.startButton[0], POINTS.startButton[1]);
        await waitForQa(page, () => window.__qa?.phase === 'wave', undefined, 3000);
        await sleep(500);
        await shot(page, `${name}-09-wave`);
        await setHidden(page, true);
        await sleep(200);
        await shot(page, `${name}-10-paused`);
        await setHidden(page, false);
        await sleep(100);
        await tap(page, GAME, ...cell(4, 6));
        await page.evaluate(() => window.__qa.setup(1, 1, 60));
        await waitForQa(page, () => window.__qa?.scene === 'Result', undefined, 25000);
        await sleep(200);
        await shot(page, `${name}-11-result`);
        await page.context().close();
    }

    // The busiest next-wave preview (wave 10: four kinds, HP 612 and the boss icon) must fit the HUD row.
    for (const [name, opts] of SIZES) {
        const page = await newPage(browser, `${name}-wave10`, opts);
        await page.goto(`${BASE}?stage=10`);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
        await tap(page, GAME, POINTS.start[0], POINTS.start[1]);
        await waitForQa(page, () => window.__qa?.scene === 'Game' && window.__qa?.preview?.boss === true, undefined, 5000);
        await sleep(150);
        await shot(page, `${name}-12-preview-wave10`);
        await page.context().close();
    }

    // SE landscape: the rotate notice icon covers Title and ignores taps.
    const rotate = await newPage(browser, 'se-landscape', { viewport: { width: 667, height: 310 }, hasTouch: true });
    await rotate.goto(BASE);
    await rotate.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(rotate, () => window.__qa?.scene === 'Title', undefined, 15000);
    await sleep(200);
    await shot(rotate, 'se-landscape-01-rotate-title');
    console.log(`se-landscape guard ${await rotate.evaluate(() => window.__qa?.guard)}`);
    await rotate.setViewportSize({ width: 375, height: 550 });
    await sleep(300);
    await shot(rotate, 'se-landscape-02-portrait-again');
    await rotate.context().close();
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
