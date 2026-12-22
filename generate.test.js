// node generate.test.js — 키 누락 503, 503 모델 체인 우회 200, 전부 실패 시 502
import assert from 'node:assert';
import handler from './api/generate.js';

const call = (method, body) =>
  new Promise(done => {
    const res = {
      status(c) {
        this.c = c;
        return this;
      },
      json(j) {
        done([this.c, j]);
      },
    };
    handler({ method, body }, res);
  });

// 1. 키 누락 → 503
delete process.env.GEMINI_API_KEY;
let [code, json] = await call('POST', { prompt: '테스트' });
assert.equal(code, 503);
assert.equal(json.ok, false);

// 2. 1순위(gemini-3.5-flash-lite) 503 2회 → 2순위(gemini-flash-lite-latest) 200 우회
process.env.GEMINI_API_KEY = 'test-key';
const calledUrls = [];
globalThis.fetch = async url => {
  calledUrls.push(String(url));
  if (String(url).includes('gemini-3.5-flash-lite')) {
    return {
      ok: false,
      status: 503,
      json: async () => ({ error: { message: 'high demand' } }),
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '```json\n{"hook":"테스트 훅"}\n```' }] } }],
    }),
  };
};

[code, json] = await call('POST', { prompt: '문구 써줘', kind: 'post' });
assert.equal(code, 200);
assert.equal(json.ok, true);
assert.equal(json.model, 'gemini-flash-lite-latest');
assert.equal(json.result.hook, '테스트 훅');
assert.equal(calledUrls.filter(u => u.includes('gemini-3.5-flash-lite')).length, 2);

// 3. 모든 모델 실패 → 502
globalThis.fetch = async () => ({
  ok: false,
  status: 503,
  json: async () => ({ error: { message: 'all down' } }),
});
[code, json] = await call('POST', { prompt: '문구 써줘' });
assert.equal(code, 502);
assert.equal(json.ok, false);

// 4. 이미지 첨부 시 inlineData 파트 전달 확인
let capturedBody = null;
globalThis.fetch = async (url, init) => {
  capturedBody = JSON.parse(init.body);
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '{"hook":"사진 보고 쓴 훅"}' }] } }],
    }),
  };
};
[code, json] = await call('POST', { prompt: '이 사진으로 써줘', image: 'data:image/jpeg;base64,AAAA' });
assert.equal(code, 200);
assert.equal(capturedBody.contents[0].parts[0].inlineData.mimeType, 'image/jpeg');
assert.equal(capturedBody.contents[0].parts[0].inlineData.data, 'AAAA');

console.log('ok');
