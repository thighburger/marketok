// 인스타그램 게시 (Facebook/통합 로그인 시스템 사용자 토큰 EAA..., graph.facebook.com)
// env: IG_TOKEN, IG_USER_ID, POST_KEY, BLOB_READ_WRITE_TOKEN
import { put } from '@vercel/blob';

const G = 'https://graph.facebook.com/v27.0';

async function ig(path, params) {
  const r = await fetch(`${G}/${path}`, {
    method: params ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${process.env.IG_TOKEN}` },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message || `Instagram ${r.status}`);
  return j;
}

const JPEG = /^data:image\/jpeg;base64,/;
const upload = async (image, name) => (await put(name, Buffer.from(image.split(',')[1], 'base64'), { access: 'public', contentType: 'image/jpeg' })).url;

// 카드뉴스: 낱장을 순서대로 만들고 한 게시물로 묶는다 (한 장이면 그냥 사진 게시물)
export async function container(uid, urls, caption, call = ig) {
  if (urls.length === 1) return (await call(`${uid}/media`, { image_url: urls[0], caption })).id;
  const children = [];
  for (const image_url of urls) children.push((await call(`${uid}/media`, { image_url, is_carousel_item: 'true' })).id);
  return (await call(`${uid}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption })).id;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    if (!process.env.IG_TOKEN || !process.env.IG_USER_ID) {
      return res.status(503).json({ ok: false, error: '인스타그램 계정이 연결되지 않았어요' });
    }
    try {
      const uid = process.env.IG_USER_ID;
      const [me, mediaRes] = await Promise.all([
        ig(`${uid}?fields=username,followers_count,media_count`),
        ig(`${uid}/media?fields=id,caption,permalink,timestamp,media_type,like_count,comments_count&limit=6`),
      ]);
      const items = Array.isArray(mediaRes?.data) ? mediaRes.data : [];
      const posts = await Promise.all(
        items.slice(0, 6).map(async (m, idx) => {
          let insights = null;
          if (idx < 5) {
            const ins = await ig(`${m.id}/insights?metric=reach,saved,shares,views`).catch(() => null);
            if (Array.isArray(ins?.data)) {
              insights = {};
              ins.data.forEach(d => {
                insights[d.name] = d.values?.[0]?.value ?? 0;
              });
            }
          }
          return {
            id: m.id,
            caption: String(m.caption || '').slice(0, 80),
            permalink: m.permalink || '',
            timestamp: m.timestamp || '',
            media_type: m.media_type || '',
            like_count: Number(m.like_count || 0),
            comments_count: Number(m.comments_count || 0),
            insights,
          };
        })
      );
      const summary = posts.reduce(
        (acc, p) => {
          acc.likes += p.like_count;
          acc.comments += p.comments_count;
          if (p.insights) {
            acc.hasInsights = true;
            acc.reach += Number(p.insights.reach || 0);
            acc.saved += Number(p.insights.saved || 0);
            acc.shares += Number(p.insights.shares || 0);
            acc.views += Number(p.insights.views || 0);
          }
          return acc;
        },
        { likes: 0, comments: 0, reach: 0, saved: 0, shares: 0, views: 0, hasInsights: false }
      );
      return res.status(200).json({
        ok: true,
        username: me.username,
        followers_count: me.followers_count ?? null,
        media_count: me.media_count ?? posts.length,
        summary,
        posts,
      });
    } catch (e) {
      return res.status(502).json({ ok: false, error: e.message });
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET 또는 POST만 돼요' });
  const { key, caption = '', image, images = [image], dry } = req.body || {}; // image: 한 장, images: 카드뉴스 여러 장
  if (process.env.POST_KEY && key !== process.env.POST_KEY) return res.status(401).json({ error: '게시 비밀번호가 틀렸어요' });
  try {
    const uid = process.env.IG_USER_ID;
    const me = await ig(`${uid}?fields=username`);
    if (dry) return res.json({ ok: true, username: me.username });
    if (!Array.isArray(images) || !images.length || !images.every(x => typeof x === 'string' && JPEG.test(x))) return res.status(400).json({ error: '사진(JPEG)이 필요해요' });
    if (images.length > 10) return res.status(400).json({ error: '사진은 10장까지 올릴 수 있어요' });
    if (caption.length > 2200) return res.status(400).json({ error: '문구는 2200자까지예요' });
    const at = Date.now();
    const urls = await Promise.all(images.map((x, i) => upload(x, `ig/${at}-${i + 1}.jpg`)));
    const creation_id = await container(uid, urls, caption);
    for (let i = 0; i < 8; i++) {
      const st = await ig(`${creation_id}?fields=status_code`).catch(() => null);
      if (!st || !st.status_code || st.status_code === 'FINISHED' || st.status_code === 'PUBLISHED') break;
      if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`인스타 이미지 처리 실패 (${st.status_code})`);
      await new Promise(r => setTimeout(r, 1200));
    }
    const { id } = await ig(`${uid}/media_publish`, { creation_id });
    const { permalink } = await ig(`${id}?fields=permalink`).catch(() => ({}));
    res.json({ ok: true, id, permalink, username: me.username });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}
