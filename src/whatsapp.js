const {
  default: makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  isJidGroup,
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const pino = require('pino');
const path = require('path');
const config = require('./config');

const logger = pino({ level: 'silent' });

let sock = null;
let startTime = null;
let messageHandler = null; // callback(groupJid, groupName, sender, senderName, text, timestamp)
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY_MS = 60_000;

function getSocket() {
  return sock;
}

function getStartTime() {
  return startTime;
}

function onMessage(handler) {
  messageHandler = handler;
}

async function connect() {
  const sessionsPath = path.resolve(config.sessionsDir);
  const { state, saveCreds } = await useMultiFileAuthState(sessionsPath);
  const { version } = await fetchLatestBaileysVersion();

  console.log(`[WA] Connecting with WA v${version.join('.')}`);

  sock = makeWASocket({
    version,
    auth: state,
    logger,
    printQRInTerminal: true,
    // Reduce memory footprint — we only need message events
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('[WA] Scan the QR code above with your WhatsApp to log in.');
    }

    if (connection === 'open') {
      console.log('[WA] Connected to WhatsApp');
      startTime = new Date();
      reconnectAttempts = 0;
    }

    if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;

      console.log(`[WA] Connection closed. Status: ${statusCode}. Logged out: ${loggedOut}`);

      if (loggedOut) {
        console.log('[WA] Logged out. Delete the sessions/ folder and restart to re-scan QR.');
        process.exit(1);
      } else {
        scheduleReconnect();
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // Only handle newly received messages
    if (type !== 'notify') return;

    for (const msg of messages) {
      try {
        await handleMessage(msg);
      } catch (err) {
        console.error('[WA] Error handling message:', err);
      }
    }
  });
}

async function handleMessage(msg) {
  const jid = msg.key?.remoteJid;

  // Only process group messages
  if (!jid || !isJidGroup(jid)) return;

  // Ignore messages sent by the bot's own account
  if (msg.key?.fromMe) return;

  // Skip messages with no text body
  const text =
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.imageMessage?.caption ||
    msg.message?.videoMessage?.caption ||
    null;

  if (!text) return;

  const groupJid = jid;
  const sender = msg.key?.participant || jid;
  const senderName = msg.pushName || sender.split('@')[0];
  const timestamp = new Date((msg.messageTimestamp || Date.now() / 1000) * 1000);

  // Resolve group name from socket cache
  let groupName = groupJid;
  try {
    const meta = await sock.groupMetadata(groupJid);
    groupName = meta?.subject || groupJid;
  } catch {
    // Group metadata unavailable — use JID as fallback
  }

  if (messageHandler) {
    messageHandler(groupJid, groupName, sender, senderName, text, timestamp);
  }
}

function scheduleReconnect() {
  reconnectAttempts += 1;
  // Exponential backoff capped at MAX_RECONNECT_DELAY_MS
  const delay = Math.min(1000 * 2 ** (reconnectAttempts - 1), MAX_RECONNECT_DELAY_MS);
  console.log(`[WA] Reconnecting in ${delay / 1000}s (attempt ${reconnectAttempts})...`);
  setTimeout(() => connect().catch((err) => {
    console.error('[WA] Reconnect failed:', err);
    scheduleReconnect();
  }), delay);
}

async function fetchAllGroups() {
  if (!sock) throw new Error('WhatsApp not connected');
  const groups = await sock.groupFetchAllParticipating();
  // Returns { [jid]: GroupMetadata }
  return Object.entries(groups).map(([jid, meta]) => ({
    jid,
    name: meta.subject,
  }));
}

module.exports = { connect, onMessage, getSocket, getStartTime, fetchAllGroups };
