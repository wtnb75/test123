// Shared Vite dev config for every game. Games re-export this from
// their own vite/config.dev.mjs and may extend it (see kogodrop).
import { safeArea } from './safe-area.mjs';

// Extra Host headers, each only for the script that needs it, so a plain `npm run dev` keeps Vite's default check:
// scripts/qa/share.sh (Cloudflare Quick Tunnel, random subdomain each run) sets SHARE_TUNNEL, and scripts/qa/up.sh
// sets QA_HOST_DOCKER when its browser container connects to the host.
const allowedHosts = [
    ...(process.env.SHARE_TUNNEL ? ['.trycloudflare.com'] : []),
    ...(process.env.QA_HOST_DOCKER ? ['host.docker.internal'] : [])
];

export default {
    base: './',
    plugins: [safeArea()],
    build: {
        rollupOptions: {
            output: {
                manualChunks: {
                    phaser: ['phaser']
                }
            }
        }
    },
    server: {
        port: 8080,
        ...(allowedHosts.length ? { allowedHosts } : {})
    }
};
