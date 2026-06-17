const TelegramBot = require('node-telegram-bot-api');
const config = require('./config');
const db = require('./database');
const wa = require('./whatsapp');

const AUTHORIZED_ID = String(config.telegram.chatId);

let bot = null;

function initTelegram() {
  bot = new TelegramBot(config.telegram.token, { polling: true });

  bot.on('polling_error', (err) => {
    console.error('[TG] Polling error:', err.message || err);
  });

  // Guard: only respond to the authorized chat
  function isAuthorized(chatId) {
    return String(chatId) === AUTHORIZED_ID;
  }

  async function reply(chatId, text) {
    try {
      await bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
    } catch (err) {
      console.error('[TG] Failed to send message:', err.message);
    }
  }

  // ─── /help ───────────────────────────────────────────────────────────────────
  bot.onText(/^\/help$/, async (msg) => {
    if (!isAuthorized(msg.chat.id)) return;
    await reply(
      msg.chat.id,
      `<b>WhatsApp Card Monitor Bot</b>\n\n` +
      `<b>Keywords</b>\n` +
      `/addword &lt;word&gt; — Add a trigger keyword\n` +
      `/removeword &lt;word&gt; — Remove a trigger keyword\n` +
      `/listwords — List all active keywords\n\n` +
      `<b>Groups</b>\n` +
      `/addgroup &lt;name&gt; — Add a WhatsApp group to monitor (partial name match)\n` +
      `/removegroup &lt;name&gt; — Remove a monitored group (partial name match)\n` +
      `/listgroups — List all monitored groups\n\n` +
      `<b>Info</b>\n` +
      `/status — Bot connection and stats\n` +
      `/help — Show this message`
    );
  });

  // ─── /status ─────────────────────────────────────────────────────────────────
  bot.onText(/^\/status$/, async (msg) => {
    if (!isAuthorized(msg.chat.id)) return;

    const sock = wa.getSocket();
    const startTime = wa.getStartTime();
    const connected = !!sock;
    const uptime = startTime
      ? formatDuration(Date.now() - startTime.getTime())
      : 'Not connected yet';

    const groups = db.getGroups();
    const words = db.getWords();

    await reply(
      msg.chat.id,
      `<b>Bot Status</b>\n\n` +
      `📡 WhatsApp: ${connected ? '✅ Connected' : '❌ Disconnected'}\n` +
      `⏱ Uptime: ${uptime}\n` +
      `👥 Monitored groups: ${groups.length}\n` +
      `🔑 Active keywords: ${words.length}`
    );
  });

  // ─── /addword <word> ─────────────────────────────────────────────────────────
  bot.onText(/^\/addword (.+)$/, async (msg, match) => {
    if (!isAuthorized(msg.chat.id)) return;
    const word = match[1].trim();
    if (!word) {
      await reply(msg.chat.id, '❌ Usage: /addword &lt;word&gt;');
      return;
    }
    const added = db.addWord(word);
    if (added) {
      await reply(msg.chat.id, `✅ Keyword <b>${escapeHtml(word)}</b> added`);
    } else {
      await reply(msg.chat.id, `⚠️ Keyword <b>${escapeHtml(word)}</b> already exists`);
    }
  });

  // ─── /removeword <word> ──────────────────────────────────────────────────────
  bot.onText(/^\/removeword (.+)$/, async (msg, match) => {
    if (!isAuthorized(msg.chat.id)) return;
    const word = match[1].trim();
    const removed = db.removeWord(word);
    if (removed) {
      await reply(msg.chat.id, `✅ Keyword <b>${escapeHtml(word)}</b> removed`);
    } else {
      await reply(msg.chat.id, `❌ Keyword <b>${escapeHtml(word)}</b> not found`);
    }
  });

  // ─── /listwords ──────────────────────────────────────────────────────────────
  bot.onText(/^\/listwords$/, async (msg) => {
    if (!isAuthorized(msg.chat.id)) return;
    const words = db.getWords();
    if (words.length === 0) {
      await reply(msg.chat.id, '📋 No keywords yet. Use /addword &lt;word&gt; to add one.');
      return;
    }
    const list = words
      .map((w, i) => `${i + 1}. <b>${escapeHtml(w.word)}</b> — added ${formatDate(w.created_at)}`)
      .join('\n');
    await reply(msg.chat.id, `<b>Active Keywords (${words.length})</b>\n\n${list}`);
  });

  // ─── /addgroup <name> ────────────────────────────────────────────────────────
  bot.onText(/^\/addgroup (.+)$/, async (msg, match) => {
    if (!isAuthorized(msg.chat.id)) return;
    const query = match[1].trim().toLowerCase();

    let allGroups;
    try {
      allGroups = await wa.fetchAllGroups();
    } catch (err) {
      await reply(msg.chat.id, `❌ Failed to fetch groups: ${err.message}\n\nMake sure WhatsApp is connected (/status).`);
      return;
    }

    const matches = allGroups.filter((g) => g.name.toLowerCase().includes(query));

    if (matches.length === 0) {
      const available = allGroups
        .slice(0, 20)
        .map((g, i) => `${i + 1}. ${escapeHtml(g.name)}`)
        .join('\n');
      await reply(
        msg.chat.id,
        `❌ No group found matching <b>${escapeHtml(match[1].trim())}</b>\n\n` +
        `<b>Available groups (first 20):</b>\n${available || 'None found'}`
      );
      return;
    }

    if (matches.length > 1) {
      const list = matches
        .slice(0, 10)
        .map((g, i) => `${i + 1}. ${escapeHtml(g.name)}`)
        .join('\n');
      await reply(
        msg.chat.id,
        `⚠️ Multiple matches for <b>${escapeHtml(match[1].trim())}</b>. Be more specific:\n\n${list}`
      );
      return;
    }

    const group = matches[0];
    const added = db.addGroup(group.jid, group.name);
    if (added) {
      await reply(msg.chat.id, `✅ Now monitoring group: <b>${escapeHtml(group.name)}</b>`);
    } else {
      await reply(msg.chat.id, `⚠️ Group <b>${escapeHtml(group.name)}</b> is already monitored`);
    }
  });

  // ─── /removegroup <name> ─────────────────────────────────────────────────────
  bot.onText(/^\/removegroup (.+)$/, async (msg, match) => {
    if (!isAuthorized(msg.chat.id)) return;
    const query = match[1].trim().toLowerCase();
    const groups = db.getGroups();
    const matches = groups.filter((g) => g.groupName.toLowerCase().includes(query));

    if (matches.length === 0) {
      await reply(msg.chat.id, `❌ No monitored group matching <b>${escapeHtml(match[1].trim())}</b>`);
      return;
    }
    if (matches.length > 1) {
      const list = matches.map((g, i) => `${i + 1}. ${escapeHtml(g.groupName)}`).join('\n');
      await reply(msg.chat.id, `⚠️ Multiple matches. Be more specific:\n\n${list}`);
      return;
    }

    const group = matches[0];
    db.removeGroup(group.groupJid);
    await reply(msg.chat.id, `✅ Stopped monitoring: <b>${escapeHtml(group.groupName)}</b>`);
  });

  // ─── /listgroups ─────────────────────────────────────────────────────────────
  bot.onText(/^\/listgroups$/, async (msg) => {
    if (!isAuthorized(msg.chat.id)) return;
    const groups = db.getGroups();
    if (groups.length === 0) {
      await reply(msg.chat.id, '📋 No groups monitored yet. Use /addgroup &lt;name&gt; to add one.');
      return;
    }
    const list = groups
      .map((g, i) => `${i + 1}. <b>${escapeHtml(g.groupName)}</b>\n   📨 ${g.messageCount} msgs matched · added ${formatDate(g.created_at)}`)
      .join('\n\n');
    await reply(msg.chat.id, `<b>Monitored Groups (${groups.length})</b>\n\n${list}`);
  });

  console.log('[TG] Telegram bot started (polling)');
}

async function sendNotification({ groupName, text, senderName, keyword, timestamp }) {
  if (!bot) return;
  const time = timestamp instanceof Date ? formatTimestamp(timestamp) : String(timestamp);
  try {
    await bot.sendMessage(
      AUTHORIZED_ID,
      `📱 <b>Group:</b> ${escapeHtml(groupName)}\n\n` +
      `💬 <b>Message:</b> ${escapeHtml(text)}\n\n` +
      `👤 <b>From:</b> ${escapeHtml(senderName)}\n` +
      `🔔 <b>Keyword:</b> ${escapeHtml(keyword)}\n` +
      `🕐 <b>Time:</b> ${time}`,
      { parse_mode: 'HTML' }
    );
  } catch (err) {
    console.error('[TG] Failed to send notification:', err.message);
    // Retry once
    try {
      await bot.sendMessage(AUTHORIZED_ID, `🔔 Keyword "${keyword}" matched in "${groupName}"`, {});
    } catch {
      console.error('[TG] Retry also failed.');
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTimestamp(date) {
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h ${m % 60}m`;
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

module.exports = { initTelegram, sendNotification };
