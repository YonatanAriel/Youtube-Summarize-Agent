const logger = require('../logger');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retry network errors, timeouts, 429 and 5xx. Auth/bad-request errors fail immediately.
function isTransient(error) {
  const status = error.response?.status;
  if (!status) return true;
  return status === 429 || status >= 500;
}

async function withRetry(fn, label, attempts = 4) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === attempts || !isTransient(error)) throw error;
      const retryAfter = error.response?.data?.parameters?.retry_after;
      const wait = retryAfter ? retryAfter * 1000 : 5000 * i;
      logger.warn(`${label} failed (${error.message}), retry ${i}/${attempts - 1} in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

module.exports = { withRetry };
