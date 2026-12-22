// node ig.test.js — POST 401 보안 검사 + GET 반응 조회 테스트
import assert from 'node:assert';
import handler, { container } from './api/ig.js';

const call = (method, body) =>
  new Promise(done => {
    const res = {
      status(c) {
        this.c = c;
        return this;
      },
      json(j) {
        done([this.c ?? 200, j]);
      },
    };
    handler({ method, body }, res);
  });

// POST 검증 (기존 유지)
process.env.POST_KEY = 'secret';
globalThis.fetch = () => {
  throw new Error('Instagram을 호출하면 안 됨');
};
assert.equal((await call('POST', {}))[0], 401);
assert.equal((await call('POST', { key: 'wrong' }))[0], 401);
delete process.env.POST_KEY;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ username: 'talkmaket' }) });
const [dryCode, dryJson] = await call('POST', { dry: true });
assert.equal(dryCode, 200);
assert.equal(dryJson.ok, true);

// GET 환경변수 누락 → 503
delete process.env.IG_TOKEN;
delete process.env.IG_USER_ID;
let [gCode, gJson] = await call('GET');
assert.equal(gCode, 503);
assert.equal(gJson.ok, false);

// GET 정상 조회 → 200 (summary + posts)
process.env.IG_TOKEN = 'tok';
process.env.IG_USER_ID = '123';
globalThis.fetch = async url => {
  const u = String(url);
  if (u.includes('fields=username')) {
    return { ok: true, json: async () => ({ username: 'dalbit_bakery', followers_count: 420, media_count: 12 }) };
  }
  if (u.includes('/media?')) {
    return {
      ok: true,
      json: async () => ({
        data: [
          { id: 'm1', caption: '소금빵 굽는 중', permalink: 'https://instagram.com/p/1', timestamp: '2026-12-20T09:00:00+0000', like_count: 24, comments_count: 3 },
        ],
      }),
    };
  }
  if (u.includes('/insights?')) {
    return {
      ok: true,
      json: async () => ({
        data: [
          { name: 'reach', values: [{ value: 310 }] },
          { name: 'saved', values: [{ value: 14 }] },
        ],
      }),
    };
  }
  return { ok: false, status: 404, json: async () => ({}) };
};

[gCode, gJson] = await call('GET');
assert.equal(gCode, 200);
assert.equal(gJson.ok, true);
assert.equal(gJson.username, 'dalbit_bakery');
assert.equal(gJson.summary.likes, 24);
assert.equal(gJson.summary.reach, 310);
assert.equal(gJson.posts.length, 1);

// 카드뉴스: 낱장 5개 → 묶음 1개, 순서와 문구 확인
const sent = [];
const fake = async (path, params) => (sent.push([path, params]), { id: `c${sent.length}` });
const urls = [1, 2, 3, 4, 5].map(i => `https://blob/${i}.jpg`);
assert.equal(await container('1', urls, '글', fake), 'c6');
assert.deepEqual(sent.slice(0, 5).map(([, p]) => p), urls.map(image_url => ({ image_url, is_carousel_item: 'true' })));
assert.deepEqual(sent[5], ['1/media', { media_type: 'CAROUSEL', children: 'c1,c2,c3,c4,c5', caption: '글' }]);
sent.length = 0;
await container('1', urls.slice(0, 1), '글', fake);
assert.deepEqual(sent, [['1/media', { image_url: 'https://blob/1.jpg', caption: '글' }]]);

// 잘못된 사진은 인스타에 보내기 전에 막는다
globalThis.fetch = async u => {
  assert.match(String(u), /fields=username$/);
  return { ok: true, json: async () => ({ username: 'dalbit_bakery' }) };
};
const jpg = 'data:image/jpeg;base64,/9j/4AAQ';
for (const body of [{}, { images: [] }, { images: 'x' }, { images: [1] }, { images: [jpg, 'https://example.com/a.jpg'] }, { images: Array(11).fill(jpg) }]) {
  assert.equal((await call('POST', body))[0], 400);
}

console.log('ok');
