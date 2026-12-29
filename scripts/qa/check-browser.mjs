// Launch Chromium once and close it. up.sh runs a copy of this in the local-mode work directory, before it starts a
// server, to tell whether the browser can run here (the error message says what is missing).
import { chromium } from 'playwright';

const browser = await chromium.launch();
await browser.close();
