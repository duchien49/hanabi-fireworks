import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { resolve, extname, sep } from 'node:path';

const root = resolve('.');
const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.json':'application/json', '.wasm':'application/wasm', '.svg':'image/svg+xml',
  '.m4a':'audio/mp4', '.lrc':'text/plain; charset=utf-8' };
const port = Number(process.env.PORT || 5173);
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if(path==='/favicon.ico') { res.writeHead(204); res.end(); return; }
    const relative = path === '/' ? 'index.html' : path.slice(1);
    const bundled = relative==='assets/music/Uchiage_Hanabi.m4a' || relative==='assets/lyrics/uchiage_hanabi.lrc';
    if (!bundled && !/^(index\.html$|src\/|public\/|config\/)/.test(relative)) throw new Error('Not found');
    const file = resolve(root, relative);
    if (!file.startsWith(root + sep)) throw new Error('Not found');
    const info=await stat(file);
    if(!info.isFile()) throw new Error('Not found');
    if(bundled && extname(file)==='.m4a') {
      const headers={'Content-Type':'audio/mp4','Accept-Ranges':'bytes','Cache-Control':'no-cache'};
      const range=req.headers.range;
      if(range) {
        const match=/^bytes=(\d+)-(\d*)$/.exec(range);
        const start=match?Number(match[1]):-1, end=match&&match[2]?Math.min(Number(match[2]),info.size-1):info.size-1;
        if(start<0||start>=info.size||end<start) { res.writeHead(416,{'Content-Range':`bytes */${info.size}`}); res.end(); return; }
        res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${info.size}`,'Content-Length':end-start+1});
        createReadStream(file,{start,end}).pipe(res); return;
      }
      res.writeHead(200,{...headers,'Content-Length':info.size}); createReadStream(file).pipe(res); return;
    }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Hanabi is running at http://127.0.0.1:${port}`));
