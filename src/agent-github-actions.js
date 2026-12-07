const logger = require('./logger');
const { testConnection: testGemini } = require('./gemini/client');
const { testConnection: testTelegram } = require('./telegram/client');
const rssMonitor = require('./rssMonitor');
const db = require('./db');
const { processVideo } = require('./video/processor');

async function runOnce() {
  try {
    logger.info('GitHub Actions: Starting YouTube Summarizer...');
    
    if (process.env.DEBUG === 'true') {
      logger.info('[DEBUG] Debug mode enabled');
      logger.info(`[DEBUG] YOUTUBE_API_KEY: ${process.env.YOUTUBE_API_KEY ? 'SET' : 'NOT SET'}`);
      logger.info(`[DEBUG] GEMINI_API_KEY: ${process.env.GEMINI_API_KEY ? 'SET' : 'NOT SET'}`);
      logger.info(`[DEBUG] TELEGRAM_BOT_TOKEN: ${process.env.TELEGRAM_BOT_TOKEN ? 'SET' : 'NOT SET'}`);
    }

    // Validate API connections
    try {
      logger.info('Testing Gemini API connection...');
      await testGemini();
      logger.info('✓ Gemini API connection successful');
      
      logger.info('Testing Telegram API connection...');
      await testTelegram();
      logger.info('✓ Telegram API connection successful');
    } catch (e) {
      logger.error(`API validation failed: ${e.message}`);
      process.exit(1);
    }

    // Load database
    logger.info('Loading database...');
    await db.init();
    const processed = await db.getAllProcessed();
    logger.info(`Loaded ${processed.length} previously processed videos`);

    // Fetch new videos
    logger.info('Fetching new videos from YouTube...');
    const videos = await rssMonitor.checkNewVideos();
    logger.info(`Found ${videos.length} videos since last check`);
    
    if (process.env.DEBUG === 'true' && videos.length > 0) {
      logger.info(`[DEBUG] First video: ${videos[0].title}`);
    }

    // Process each new video
    let processedCount = 0;
    let failedCount = 0;
    // Oldest first, so summaries arrive in upload order
    const pending = videos
      .filter(v => !processed.includes(v.videoId))
      .sort((a, b) => a.publishedAt - b.publishedAt);
    for (const video of pending) {
      logger.info(`Processing: ${video.title}`);
      if (await processVideo(video)) processedCount++;
      else failedCount++;
    }

    logger.info(`✓ Processed ${processedCount} new videos, ${failedCount} failed`);
    logger.info('GitHub Actions: Workflow complete');
    // Fail the run (so GitHub notifies) if any video failed; data is still committed
    process.exit(failedCount > 0 ? 1 : 0);

  } catch (e) {
    logger.error(`Fatal error: ${e.message}`);
    if (process.env.DEBUG === 'true') {
      logger.error(`[DEBUG] Stack trace: ${e.stack}`);
    }
    process.exit(1);
  }
}

runOnce();
