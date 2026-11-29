// Phase 0 試作を手元で配るだけの小さな静的サーバー（依存なし）。
// 使い方: node spikes/serve.mjs [port]   → http://localhost:5180/
import { createServer } from 'node:http';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 5180);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.aac': 'audio/aac',
};

createServer(async (req, res) => {
  // 試作ページが結果を手元に書き出す口（localhost のときだけ使われる）。POST /report?name=v09
  if (req.method === 'POST' && req.url.startsWith('/report')) {
    const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'result').replace(/[^\w-]/g, '').slice(0, 40);
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 5e6) { res.writeHead(413).end(); return; } chunks.push(c); }
    await mkdir(join(root, 'results'), { recursive: true });
    await writeFile(join(root, 'results', `${name}.json`), Buffer.concat(chunks));
    res.writeHead(204).end();
    return;
  }
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not file');
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
  }
}).listen(port, () => console.log(`spikes: http://localhost:${port}/`));
