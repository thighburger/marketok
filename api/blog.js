// Blogger 글 발행 (Blogger API v3)
// env: BLOGGER_BLOG_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, POST_KEY(선택)
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const para = s => (s ? `<p>${esc(s).replace(/\n/g, '<br>')}</p>` : '');

async function accessToken() {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const j = await r.json();
  if (j.error === 'invalid_grant') throw new Error('구글 연결이 만료됐어요. 토큰을 다시 발급해주세요');
  if (!r.ok || !j.access_token) throw new Error(j.error_description || `Google ${r.status}`);
  return j.access_token;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 돼요' });
  const { key, blog } = req.body || {};
  if (process.env.POST_KEY && key !== process.env.POST_KEY) return res.status(401).json({ error: '게시 비밀번호가 틀렸어요' });
  const { BLOGGER_BLOG_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!BLOGGER_BLOG_ID || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    return res.status(503).json({ error: '블로그 계정이 연결되지 않았어요' });
  }
  const title = str(blog?.title, 100);
  // photoTip은 사장님용 메모라 발행하지 않는다
  const sections = (Array.isArray(blog?.sections) ? blog.sections : [])
    .slice(0, 10)
    .map(s => ({ h: str(s?.h, 100), body: str(s?.body, 3000) }))
    .filter(s => s.body);
  if (!title || !sections.length) return res.status(400).json({ error: '제목과 본문이 필요해요' });
  const content = [
    para(str(blog.intro, 3000)),
    ...sections.map(s => (s.h ? `<h2>${esc(s.h)}</h2>` : '') + para(s.body)),
    para(str(blog.outro, 3000)),
  ].join('\n');
  // 쉼표는 Blogger에서 라벨 구분자라 뺀다
  const labels = (Array.isArray(blog.tags) ? blog.tags : []).slice(0, 10).map(t => str(t, 30).replace(/[#,]/g, '')).filter(Boolean);
  try {
    const token = await accessToken();
    const r = await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(BLOGGER_BLOG_ID)}/posts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, content, labels }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `Blogger ${r.status}`);
    res.status(200).json({ ok: true, id: j.id, url: j.url });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}
