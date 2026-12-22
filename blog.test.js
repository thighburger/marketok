// node blog.test.js — 가드·이스케이프·발행 테스트 (fetch를 막아 실제 게시 안 함)
import assert from 'node:assert';
import handler from './api/blog.js';

const call = (body, method = 'POST') =>
  new Promise(done => {
    const res = { status(c) { this.c = c; return this; }, json(j) { done([this.c, j]); } };
    handler({ method, body }, res);
  });
const blog = {
  title: '소금빵 이야기',
  intro: '안녕하세요\n반가워요',
  sections: [{ h: '굽는 <b>법</b>', body: '<script>alert(1)</script>', photoTip: '오븐 사진' }],
  outro: '놀러 오세요',
  tags: ['#소금빵', '동네,빵집'],
};
const ENV = ['BLOGGER_BLOG_ID', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'];
ENV.forEach(k => delete process.env[k]);
globalThis.fetch = () => { throw new Error('외부를 호출하면 안 됨'); };

process.env.POST_KEY = 'secret';
assert.equal((await call({ blog }))[0], 401);
assert.equal((await call({ blog, key: 'wrong' }))[0], 401);
delete process.env.POST_KEY;
assert.equal((await call({}, 'GET'))[0], 405);
assert.equal((await call({ blog }))[0], 503);

ENV.forEach(k => (process.env[k] = 'x'));
assert.equal((await call({}))[0], 400);
assert.equal((await call({ blog: { title: '제목만', sections: [null] } }))[0], 400);

let sent;
globalThis.fetch = async (url, opt) => {
  if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'tok' }) };
  sent = { url, auth: opt.headers.Authorization, ...JSON.parse(opt.body) };
  return { ok: true, json: async () => ({ id: '1', url: 'http://x.blogspot.com/1' }) };
};
assert.deepEqual(await call({ blog }), [200, { ok: true, id: '1', url: 'http://x.blogspot.com/1' }]);
assert.equal(sent.url, 'https://www.googleapis.com/blogger/v3/blogs/x/posts');
assert.equal(sent.auth, 'Bearer tok');
assert.deepEqual(sent.labels, ['소금빵', '동네빵집']);
assert.ok(!/<script|<b>|오븐 사진/.test(sent.content));
assert.ok(sent.content.includes('안녕하세요<br>반가워요'));

globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) });
const [code, j] = await call({ blog });
assert.equal(code, 502);
assert.match(j.error, /만료/);

console.log('ok');
