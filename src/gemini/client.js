const logger = require('../logger');
const config = require('../config');
const { summaryPrompt } = require('./prompts');
const { summarySchema } = require('./schema');
const { callGeminiAPI } = require('../api/gemini/summarize');
const { testGeminiConnection } = require('../api/gemini/test');

const BILLING_402_MESSAGE = 'Gemini API billing: prepay credits depleted (402) — top up in Google AI Studio';

function describeError(error) {
  const detail = error.response?.data?.error?.message || error.response?.data;
  if (!detail) return error.message;
  const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
  return `${error.message} - ${text.slice(0, 300)}`;
}

// Free-tier models, no pricier than the main one. The first that isn't the main model is used.
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Network errors, timeouts, 429 and 5xx (e.g. 503 "high demand") clear up by themselves.
function isTransient(error) {
  const status = error.response?.status;
  return !status || status === 429 || status >= 500;
}

// An overload hits one model at a time, so a second model usually still answers.
function getFallbackEndpoint() {
  const main = process.env.GEMINI_ENDPOINT || '';
  return FALLBACK_MODELS
    .map((model) => main.replace(/\/models\/[^/:]+:/, `/models/${model}:`))
    .find((endpoint) => endpoint !== main);
}

function parseSummary(response) {
  const responseText = response.data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!responseText) {
    throw new Error('No summary text in Gemini response');
  }

  const summary = JSON.parse(responseText);
  return {
    english: summary.english,
    hebrew: summary.hebrew,
    tokens: response.data.usageMetadata?.totalTokenCount || 0
  };
}

async function summarizeWithRetries(youtubeUrl, endpoint, maxAttempts) {
  for (let attempt = 1; ; attempt++) {
    try {
      return parseSummary(await callGeminiAPI(summaryPrompt, summarySchema, youtubeUrl, endpoint));
    } catch (error) {
      const status = error.response?.status;
      if (status === 401 || status === 403) {
        logger.error(`Gemini API: Invalid API key (${status})`);
        throw error;
      }
      if (status === 402) {
        logger.error(BILLING_402_MESSAGE);
        error.message = BILLING_402_MESSAGE;
        throw error;
      }
      if (attempt >= maxAttempts) throw error;

      // Rate limits reset per minute; everything else backs off 30s, 60s, 90s
      const waitMs = status === 429 ? 60000 : 30000 * attempt;
      logger.warn(`Gemini API error: ${describeError(error)}. Retry ${attempt}/${maxAttempts - 1} in ${waitMs / 1000}s`);
      await sleep(waitMs);
    }
  }
}

async function summarizeUrl(youtubeUrl) {
  try {
    return await summarizeWithRetries(youtubeUrl, process.env.GEMINI_ENDPOINT, 4);
  } catch (error) {
    const fallback = getFallbackEndpoint();
    if (!fallback || !isTransient(error)) throw error;

    logger.warn(`Gemini API: main model still failing (${describeError(error)}). Switching to the fallback model...`);
    try {
      return await summarizeWithRetries(youtubeUrl, fallback, 3);
    } catch (fallbackError) {
      logger.error(`Gemini API: fallback model failed too: ${describeError(fallbackError)}`);
      throw fallbackError;
    }
  }
}

// Returns false when Gemini is only temporarily unavailable: summarizeUrl has its own
// retries, so a busy moment here must not cancel the whole run. Real setup errors throw.
async function testConnection() {
  try {
    const response = await testGeminiConnection();

    if (!response.data.candidates?.[0]?.content?.parts?.[0]?.text) {
      throw new Error('Invalid response from Gemini API');
    }
    return true;
  } catch (error) {
    if (error.response?.status === 401 || error.response?.status === 403) {
      throw new Error(`Gemini API key is invalid`);
    }
    if (error.response?.status === 402) {
      throw new Error(BILLING_402_MESSAGE);
    }
    if (isTransient(error)) {
      logger.warn(`Gemini is busy right now, continuing anyway: ${describeError(error)}`);
      return false;
    }
    throw new Error(`Gemini API test failed: ${describeError(error)}`);
  }
}

module.exports = {
  summarizeUrl,
  testConnection
};
