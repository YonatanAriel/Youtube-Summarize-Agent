const { sendTelegramMessage } = require('../api/telegram/send');
const { withRetry } = require('./withRetry');

async function sendSingleMessage(text) {
  const response = await withRetry(() => sendTelegramMessage(text), 'Telegram send');
  return response;
}

module.exports = {
  sendSingleMessage
};
