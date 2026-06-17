const Database = require('better-sqlite3');
const path = require('path');
const config = require('./config');

let db;

function initDatabase() {
  db = new Database(path.resolve(config.dbPath));

  db.exec(`
    CREATE TABLE IF NOT EXISTS trigger_words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      word TEXT UNIQUE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS monitored_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      groupJid TEXT UNIQUE NOT NULL,
      groupName TEXT NOT NULL,
      messageCount INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  console.log('[DB] Database initialized');
}

function addWord(word) {
  const result = db.prepare('INSERT OR IGNORE INTO trigger_words (word) VALUES (?)').run(word);
  return result.changes > 0;
}

function removeWord(word) {
  const result = db.prepare('DELETE FROM trigger_words WHERE word = ?').run(word);
  return result.changes > 0;
}

function getWords() {
  return db.prepare('SELECT * FROM trigger_words ORDER BY created_at ASC').all();
}

function addGroup(groupJid, groupName) {
  const result = db
    .prepare('INSERT OR IGNORE INTO monitored_groups (groupJid, groupName) VALUES (?, ?)')
    .run(groupJid, groupName);
  return result.changes > 0;
}

function removeGroup(groupJid) {
  const result = db.prepare('DELETE FROM monitored_groups WHERE groupJid = ?').run(groupJid);
  return result.changes > 0;
}

function getGroups() {
  return db.prepare('SELECT * FROM monitored_groups ORDER BY created_at ASC').all();
}

function isGroupMonitored(groupJid) {
  return !!db.prepare('SELECT id FROM monitored_groups WHERE groupJid = ?').get(groupJid);
}

function incrementMessageCount(groupJid) {
  db.prepare('UPDATE monitored_groups SET messageCount = messageCount + 1 WHERE groupJid = ?').run(groupJid);
}

module.exports = {
  initDatabase,
  addWord,
  removeWord,
  getWords,
  addGroup,
  removeGroup,
  getGroups,
  isGroupMonitored,
  incrementMessageCount,
};
