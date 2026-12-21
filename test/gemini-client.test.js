// Regression tests for the runs that failed on 16 and 18 Dec 2026 (Gemini 503 "high demand").
// Only Node built-ins: the two API modules are replaced, so nothing touches the network.
const { test, beforeEach, mock } = require('node:test');
const assert = require('node:assert');

const MAIN = 'https://example.test/v1beta/models/main-model:generateContent';
const FALLBACK = 'https://example.test/v1beta/models/gemini-3.5-flash-lite:generateContent';
process.env.GEMINI_ENDPOINT = MAIN;
process.env.GEMINI_API_KEY = process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_CHAT_ID = 'test';
process.env.LOG_LEVEL = 'error';

function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

let answer; // (endpoint) => status code, 200 = success
let calls;

function respond(endpoint, text) {
  calls.push(endpoint);
  const status = answer(endpoint);
  if (status === 200) return { data: { candidates: [{ content: { parts: [{ text }] } }] } };
  const error = new Error(`Request failed with status code ${status}`);
  if (status) error.response = { status, data: { error: { message: 'high demand' } } };
  throw error;
}

stub('../src/api/gemini/summarize', {
  callGeminiAPI: async (prompt, schema, url, endpoint) => respond(endpoint, '{"english":"en","hebrew":"he"}')
});
stub('../src/api/gemini/test', {
  testGeminiConnection: async () => respond(process.env.GEMINI_ENDPOINT, 'OK')
});

const { summarizeUrl, testConnection } = require('../src/gemini/client');

beforeEach(() => {
  calls = [];
  delete process.env.GEMINI_FALLBACK_MODEL;
  mock.restoreAll();
  mock.method(global, 'setTimeout', (fn) => setImmediate(fn)); // skip the real waits
  mock.method(console, 'error', () => {});
});

test('uses only the main model when it works', async () => {
  answer = () => 200;
  assert.strictEqual((await summarizeUrl('video')).english, 'en');
  assert.deepStrictEqual(calls, [MAIN]);
});

test('18 Dec: main model stays overloaded, fallback model writes the summary', async () => {
  answer = (endpoint) => (endpoint === MAIN ? 503 : 200);
  assert.strictEqual((await summarizeUrl('video')).hebrew, 'he');
  assert.deepStrictEqual(calls, [MAIN, MAIN, MAIN, MAIN, FALLBACK]);
});

test('fails only after both models failed', async () => {
  answer = () => 503;
  await assert.rejects(summarizeUrl('video'), /503/);
  assert.strictEqual(calls.filter((c) => c === FALLBACK).length, 3);
});

test('never falls back on a bad key or missing credit', async () => {
  for (const status of [401, 402, 403]) {
    calls = [];
    answer = () => status;
    await assert.rejects(summarizeUrl('video'));
    assert.deepStrictEqual(calls, [MAIN]);
  }
});

test('GEMINI_FALLBACK_MODEL picks another model, and the main one disables the fallback', async () => {
  answer = (endpoint) => (endpoint === MAIN ? 503 : 200);
  process.env.GEMINI_FALLBACK_MODEL = 'other-model';
  await summarizeUrl('video');
  assert.match(calls.at(-1), /models\/other-model:/);

  process.env.GEMINI_FALLBACK_MODEL = 'main-model';
  await assert.rejects(summarizeUrl('video'), /503/);
});

test('16 Dec: a busy or slow startup check does not stop the run', async () => {
  for (const status of [503, 429, 0]) {
    answer = () => status;
    assert.strictEqual(await testConnection(), false);
  }
});

test('a real setup error still stops the run at the startup check', async () => {
  for (const status of [400, 401, 402, 403, 404]) {
    answer = () => status;
    await assert.rejects(testConnection());
  }
  answer = () => 200;
  assert.strictEqual(await testConnection(), true);
});
