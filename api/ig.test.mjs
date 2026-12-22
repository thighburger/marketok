// node api/ig.test.mjs — 실제 인스타그램을 부르지 않는다
import assert from 'node:assert/strict';
import handler, { publish } from './ig.js';

const call = (method, body) => new Promise(done => handler({ method, body }, { status(c) { this.c = c; return this; }, json(j) { done([this.c, j]); } }));
const off = () => { throw new Error('인스타그램을 부르면 안 돼요'); };
const img = 'data:image/jpeg;base64,/9j/4AAQ';

for (const k of ['IG_TOKEN', 'IG_USER_ID', 'POST_KEY']) delete process.env[k];
globalThis.fetch = off;
assert.equal((await call('GET'))[0], 503);
assert.equal((await call('POST', { images: [img] }))[0], 503);
assert.equal((await call('PUT'))[0], 405);

Object.assign(process.env, { IG_TOKEN: 't', IG_USER_ID: '1' });
assert.equal((await call('POST', { images: [img] }))[0], 503, '비밀번호를 안 정했으면 게시를 막는다');
process.env.POST_KEY = 'k';
assert.equal((await call('POST', { images: [img] }))[0], 401);
assert.equal((await call('POST', { key: 'x', images: [img] }))[0], 401);

globalThis.fetch = async u => { assert.match(String(u), /\/1\?fields=username$/); return { ok: true, json: async () => ({ username: 'shop' }) }; };
assert.deepEqual(await call('GET'), [200, { ok: true, username: 'shop' }]);
assert.deepEqual(await call('POST', { key: 'k', dry: true }), [200, { ok: true, username: 'shop' }]);
for (const images of [undefined, [], Array(11).fill(img), ['data:image/png;base64,AA'], ['https://example.com/a.jpg'], [1]]) assert.equal((await call('POST', { key: 'k', images }))[0], 400);
assert.equal((await call('POST', { key: 'k', images: [img], caption: 'a'.repeat(2201) }))[0], 400);

// 다섯 장: 낱장 5번 → 묶음 1번 → 상태 확인 → 게시
const log = [], states = ['IN_PROGRESS', 'FINISHED'];
let n = 0;
const fake = async (path, p) => {
  log.push([path, p]);
  if (path.endsWith('status_code')) return { status_code: states.shift() };
  if (path.endsWith('permalink')) return { permalink: 'https://www.instagram.com/p/x/' };
  return { id: `c${++n}` };
};
const deps = { call: fake, put: async (_, name) => `https://blob/${name.split('-')[1]}`, wait: async () => {} };
assert.deepEqual(await publish({ uid: '1', caption: '글', images: Array(5).fill(img) }, deps), { id: 'c7', permalink: 'https://www.instagram.com/p/x/' });
assert.deepEqual(log.slice(0, 5).map(x => x[1].image_url), [1, 2, 3, 4, 5].map(i => `https://blob/${i}.jpg`));
assert.ok(log.slice(0, 5).every(x => x[1].is_carousel_item === 'true' && !('caption' in x[1])));
assert.deepEqual(log[5][1], { media_type: 'CAROUSEL', children: 'c1,c2,c3,c4,c5', caption: '글' });
assert.deepEqual(log.at(-2), ['1/media_publish', { creation_id: 'c6' }]);

// 한 장짜리와 실패
log.length = 0; states.push('FINISHED');
await publish({ uid: '1', caption: '글', images: [img] }, deps);
assert.deepEqual(log[0][1], { image_url: 'https://blob/1.jpg', caption: '글' });
states.push('ERROR'); log.length = 0;
await assert.rejects(publish({ uid: '1', caption: '', images: [img] }, deps));
assert.ok(!log.some(x => x[0].endsWith('media_publish')), '사진이 잘못되면 게시하지 않는다');
console.log('ok');
