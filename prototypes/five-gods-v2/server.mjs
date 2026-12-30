// PROTOTYPE - NOT FOR PRODUCTION
// Local-only static preview, scoped to this prototype directory.
import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.H3_PREVIEW_PORT ?? 8766);
const mime = {'.html':'text/html; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png'};
createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const local = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!local.startsWith(root) || path.relative(root, local).split(path.sep).some(part => part.startsWith('.'))) {
      response.writeHead(403); response.end('Forbidden'); return;
    }
    if (!(await stat(local)).isFile()) throw new Error('Not a file');
    response.writeHead(200, {'content-type': mime[path.extname(local)] ?? 'text/plain; charset=utf-8', 'cache-control':'no-store'});
    response.end(await readFile(local));
  } catch { response.writeHead(404); response.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`H3 preview http://127.0.0.1:${port}`));
