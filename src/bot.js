require('dotenv').config();

const express = require('express');
const config = require('./config');
const db = require('./database');
const wa = require('./whatsapp');
const tg = require('./telegram');

// ─── Catch-all error handlers ────────────────────────────────────────────────
process.on('uncaughtException', (err) => {
  console.error('[BOT] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[BOT] Unhandled rejection:', reason);
});

// ─── Boot sequence ───────────────────────────────────────────────────────────
async function main() {
  console.log('[BOT] Starting WhatsApp Card Monitor Bot...');

  // 1. Database
  db.initDatabase();

  // 2. Telegram bot
  tg.initTelegram();

  // 3. WhatsApp: register message handler before connecting
  wa.onMessage(async (groupJid, groupName, sender, senderName, text, timestamp) => {
    // Update message count in the database
    db.incrementMessageCount(groupJid);

    // Check every keyword against the message (case-sensitive, partial match)
    const keywords = db.getWords().map((w) => w.word);
    for (const keyword of keywords) {
      if (text.includes(keyword)) {
        console.log(`[BOT] Match — keyword "${keyword}" in "${groupName}" from ${senderName}`);
        await tg.sendNotification({ groupName, text, senderName, keyword, timestamp });
      }
    }
  });

  await wa.connect();

  // 4. Health-check endpoint (required by Railway to keep the process alive)
  const app = express();
  app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime() }));
  app.listen(config.port, () => {
    console.log(`[BOT] Health endpoint listening on port ${config.port}`);
  });

  console.log('[BOT] Bot is running. Scan the QR code above if this is a first run.');
}

// ─── Graceful shutdown ───────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`[BOT] Received ${signal}, shutting down gracefully...`);
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  console.error('[BOT] Fatal startup error:', err);
  process.exit(1);
});
