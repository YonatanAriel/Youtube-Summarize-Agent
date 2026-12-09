// Node 20+ tries IPv6/IPv4 in parallel with a 250ms per-attempt timeout. On GitHub
// runners (no IPv6) that aborts slow-but-fine IPv4 connects to Telegram with
// "connect ETIMEDOUT ...; connect ENETUNREACH <ipv6>". Prefer IPv4 and give it time.
const dns = require('dns');
const net = require('net');
dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

// Only load .env file if it exists (for local development)
// In GitHub Actions, environment variables are passed directly
if (process.env.NODE_ENV !== 'production') {
  try {
    require('dotenv').config();
  } catch (e) {
    // dotenv not available or .env file doesn't exist
  }
}

const requiredKeys = ['GEMINI_API_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'];

// Debug logging
if (process.env.DEBUG === 'true') {
  console.log('[CONFIG] DEBUG mode enabled');
  console.log('[CONFIG] Checking required environment variables...');
  requiredKeys.forEach(key => {
    const isSet = !!process.env[key];
    console.log(`[CONFIG] ${key}: ${isSet ? 'SET' : 'NOT SET'}`);
  });
}

for (const key of requiredKeys) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

module.exports = {
  geminiApiKey: process.env.GEMINI_API_KEY,
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN,
  telegramChatId: process.env.TELEGRAM_CHAT_ID,
  youtubeApiKey: process.env.YOUTUBE_API_KEY,
  youtubeChannelId: 'UCbRP3c757lWg9M-U7TyEkXA'
};
