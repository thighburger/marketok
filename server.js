// Railway 등 일반 Node 환경용 서버: 정적 파일(index.html 등)과 /api/* (Vercel 함수 그대로)를 한 번에 서빙해요.
// 실행: npm start  (PORT 환경변수, 기본 3000)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import generate from './api/generate.js';
import ig from './api/ig.js';
import blog from './api/blog.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 20 * 1024 * 1024;
// 백엔드(marketok-be) 주소. 설정하면 index.html이 기본으로 이 백엔드를 불러요 (?be= 로 바꾼 값이 있으면 그게 우선).
const BACKEND_URL = String(process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
const BE_SNIPPET = BACKEND_URL
  ? `<script>try{var q=new URLSearchParams(location.search);if(!q.has('be')&&!localStorage.getItem('marketok.be'))localStorage.setItem('marketok.be',${JSON.stringify(BACKEND_URL)})}catch(e){}</script>`
  : '';

const API = { '/api/generate': generate, '/api/ig': ig, '/api/blog': blog };
const STATIC = new Set([
  '/index.html', '/sw.js', '/manifest.webmanifest', '/icon.svg',
  '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png',
]);
const DEMO = /^\/demo\/(index\.html|app\.html|img\/[\w-]+\.webp)$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('요청이 너무 커요'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Vercel 함수가 쓰는 res.status().json() / res.send() 흉내
function vercelRes(res) {
  res.status = code => { res.statusCode = code; return res; };
  res.json = obj => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = body => {
    if (body && typeof body === 'object' && !Buffer.isBuffer(body)) return res.json(body);
    res.end(body);
    return res;
  };
  return res;
}

const server = http.createServer(async (req, res) => {
  vercelRes(res);
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  try {
    if (p === '/healthz') return res.status(200).json({ ok: true });

    const fn = API[p.replace(/\/+$/, '')];
    if (fn) {
      req.query = Object.fromEntries(url.searchParams);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const text = (await readBody(req)).toString('utf8');
        req.body = text && /json/i.test(req.headers['content-type'] || '') ? JSON.parse(text) : (text || undefined);
      }
      return await fn(req, res);
    }
    if (p.startsWith('/api/')) return res.status(404).json({ ok: false, error: '없는 API예요' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ ok: false, error: 'GET만 돼요' });

    if (p === '/') p = '/index.html';
    if (p === '/demo' || p === '/demo/') p = '/demo/index.html';
    if (!STATIC.has(p) && !DEMO.test(p)) {
      if (path.extname(p)) return res.status(404).end('Not found');
      p = '/index.html';
    }
    let data = await readFile(path.join(ROOT, p));
    if (p === '/index.html' && BE_SNIPPET) data = data.toString('utf8').replace(/<head[^>]*>/i, m => m + BE_SNIPPET);
    res.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream');
    res.setHeader('Cache-Control', p === '/index.html' || p === '/sw.js' ? 'no-cache' : 'public, max-age=3600');
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    console.error(e);
    const status = e.status || (e instanceof SyntaxError ? 400 : 500);
    if (!res.headersSent) res.status(status).json({ ok: false, error: e.message });
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`marketok listening on :${PORT}`));
