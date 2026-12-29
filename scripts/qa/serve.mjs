// Static file server for `up.sh --shared`: serves the current directory, like GitHub Pages serves the built site.
// Node only, because the newer Playwright images have no python3. Usage: node serve.mjs --port <port> --host <ip>
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const root = resolve('.');
const TYPES = {
    '.css': 'text/css',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.mjs': 'text/javascript',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.woff2': 'font/woff2',
};

createServer(async (request, response) => {
    try {
        let file = join(root, decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
        if (file !== root && !file.startsWith(root + sep)) throw new Error('outside the site');
        if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
        const body = await readFile(file);
        response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
        response.end(body);
    } catch {
        response.writeHead(404);
        response.end('not found');
    }
}).listen(Number(arg('--port')), arg('--host'));
