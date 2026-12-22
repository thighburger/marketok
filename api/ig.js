// 인스타그램 게시. gloryrla/marketok의 api/ig.js를 바탕으로 카드뉴스(여러 장)를 한 게시물로 올리게 했다.
// 환경 변수: IG_TOKEN, IG_USER_ID, POST_KEY(게시 비밀번호, 없으면 게시를 막는다), BLOB_READ_WRITE_TOKEN(Vercel Blob)
// GET  → { ok, username }                       연결된 계정 확인
// POST { key, caption, images: [JPEG data URL] } → { ok, id, permalink, username }   dry: true면 비밀번호와 계정만 확인
import { createHash, timingSafeEqual } from 'node:crypto';

const G = 'https://graph.facebook.com/v27.0';
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;

async function ig(path, params) {
  const r = await fetch(`${G}/${path}`, {
    method: params ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${process.env.IG_TOKEN}` },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Instagram ${r.status}`);
  return j;
}

// 인스타는 공개 주소에 있는 사진만 가져간다
async function upload(dataUrl, name) {
  const { put } = await import('@vercel/blob');
  const { url } = await put(name, Buffer.from(dataUrl.split(',')[1], 'base64'), { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true });
  return url;
}

const hash = s => createHash('sha256').update(String(s)).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));

export async function publish({ uid, caption, images }, { call = ig, put = upload, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const at = Date.now();
  const urls = await Promise.all(images.map((x, i) => put(x, `ig/${at}-${i + 1}.jpg`)));
  let creation_id;
  if (urls.length === 1) {
    ({ id: creation_id } = await call(`${uid}/media`, { image_url: urls[0], caption }));
  } else {
    const children = []; // 순서가 곧 장 순서라서 하나씩 만든다
    for (const image_url of urls) children.push((await call(`${uid}/media`, { image_url, is_carousel_item: 'true' })).id);
    ({ id: creation_id } = await call(`${uid}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption }));
  }
  for (let n = 0; ; n++) {
    const { status_code } = await call(`${creation_id}?fields=status_code`);
    if (!status_code || status_code === 'FINISHED') break;
    if (status_code !== 'IN_PROGRESS' || n >= 8) throw new Error('인스타그램이 사진을 받지 못했어요. 잠시 뒤에 다시 해 주세요');
    await wait(1500);
  }
  const { id } = await call(`${uid}/media_publish`, { creation_id });
  // 게시는 끝났으니 주소를 못 받아도 성공이다
  const { permalink } = await call(`${id}?fields=permalink`).catch(() => ({}));
  return { id, permalink };
}

export default async function handler(req, res) {
  const { IG_TOKEN, IG_USER_ID: uid, POST_KEY } = process.env;
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ ok: false, error: 'GET 또는 POST만 돼요' });
  if (!IG_TOKEN || !uid) return res.status(503).json({ ok: false, error: '인스타그램 계정이 연결되지 않았어요' });
  try {
    if (req.method === 'GET') return res.status(200).json({ ok: true, username: (await ig(`${uid}?fields=username`)).username });
    const { key = '', caption = '', images, dry } = req.body || {};
    if (!POST_KEY) return res.status(503).json({ ok: false, error: '게시 비밀번호(POST_KEY)를 먼저 정해 주세요' });
    if (!same(key, POST_KEY)) return res.status(401).json({ ok: false, error: '게시 비밀번호가 달라요' });
    const { username } = await ig(`${uid}?fields=username`);
    if (dry) return res.status(200).json({ ok: true, username });
    if (!Array.isArray(images) || !images.length || images.length > 10 || !images.every(x => typeof x === 'string' && JPEG.test(x))) return res.status(400).json({ ok: false, error: '사진(JPEG)은 1장부터 10장까지 올릴 수 있어요' });
    if (typeof caption !== 'string' || caption.length > 2200) return res.status(400).json({ ok: false, error: '문구는 2200자까지예요' });
    return res.status(200).json({ ok: true, username, ...(await publish({ uid, caption, images })) });
  } catch (e) {
    console.error('ig', e.message);
    return res.status(502).json({ ok: false, error: e.message });
  }
}
