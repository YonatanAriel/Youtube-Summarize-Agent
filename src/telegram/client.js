const logger = require('../logger');
const { splitMessage } = require('./splitMessage');
const { sendSingleMessage } = require('./sendSingleMessage');
const { testConnection } = require('./testConnection');

// Throws if a part can't be delivered after retries, so the caller does NOT mark
// the video as processed and it is retried on the next run (previously the error
// was swallowed into an in-memory queue that died with the process).
async function sendMessage(htmlText) {
  const messages = splitMessage(htmlText);

  for (const message of messages) {
    try {
      await sendSingleMessage(message);
    } catch (error) {
      if (error.response?.status === 401 || error.response?.status === 403) {
        logger.error(`Telegram API: Invalid token or chat ID`);
      }
      throw new Error(`Telegram send failed: ${error.message}`);
    }
  }
}

module.exports = {
  sendMessage,
  testConnection
};
