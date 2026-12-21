// Temporary live check: no Telegram messages, no data changes.
process.env.LOG_LEVEL = 'warn';
const summarize = require('../src/api/gemini/summarize');
const real = summarize.callGeminiAPI;
const main = process.env.GEMINI_ENDPOINT;
const realSetTimeout = setTimeout;
let fast = false;
global.setTimeout = (fn, ms, ...a) => realSetTimeout(fn, ms >= 30000 && ms <= 90000 && fast ? 10 : ms, ...a);

const used = [];
summarize.callGeminiAPI = async (p, s, u, endpoint) => {
  used.push(endpoint.match(/models\/([^:]+):/)[1]);
  if (endpoint === main) { fast = true; const e = new Error('simulated 503'); e.response = { status: 503 }; throw e; }
  fast = false;
  return real(p, s, u, endpoint);
};
const { summarizeUrl, testConnection } = require('../src/gemini/client');
const { searchYoutubeVideos } = require('../src/api/youtube/search');
const processed = new Map(require('../data/processed.json').map((v) => [v.videoId, v]));
(async () => {
  console.log('CHECK main model:', main.match(/models\/([^:]+):/)[1]);
  const videos = await searchYoutubeVideos(new Date(Date.now() - 60 * 864e5).toISOString());
  console.log(`CHECK channel videos last 60 days (max 50): ${videos.length}, oldest ${videos.at(-1)?.snippet.publishedAt}`);
  for (const v of videos) if (!processed.has(v.id.videoId)) console.log(`CHECK not summarized: ${v.id.videoId} ${v.snippet.publishedAt} ${v.snippet.title}`);
  console.log('CHECK startup check:', await testConnection());
  const s = await summarizeUrl('https://www.youtube.com/watch?v=8m89zd891xo');
  console.log('CHECK models tried:', used.join(', '));
  console.log('CHECK summary ok:', !!s.english.overview, s.english.keyPoints.length, 'EN points,', s.hebrew.keyPoints.length, 'HE points,', s.tokens, 'tokens');
  console.log('CHECK sample:', s.english.overview);
  console.log('CHECK sample:', s.hebrew.overview);
})().catch((e) => { console.log('CHECK FAILED:', e.message, JSON.stringify(e.response?.data?.error?.message || '')); process.exit(1); });
