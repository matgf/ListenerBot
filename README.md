# WhatsApp Card Monitor Bot

A 24/7 WhatsApp keyword monitor that sends Telegram notifications whenever someone mentions a card name in your groups.

---

## Quick Start (Local)

```bash
# 1. Install dependencies
npm install

# 2. Copy and fill in environment variables (already done if you cloned with .env)
cp .env.example .env
# Edit .env with your Telegram token and chat ID

# 3. Start the bot
npm start

# 4. Scan the QR code that appears in the terminal with your WhatsApp
#    (Phone → Linked Devices → Link a Device)
```

The session is saved to `sessions/` — you won't need to scan again after the first run.

---

## Telegram Commands

| Command | Description |
|---|---|
| `/help` | Show all commands |
| `/status` | WhatsApp connection status, uptime, counts |
| `/addword <word>` | Add a trigger keyword |
| `/removeword <word>` | Remove a keyword |
| `/listwords` | List all active keywords |
| `/addgroup <name>` | Add a group to monitor (partial name search) |
| `/removegroup <name>` | Stop monitoring a group |
| `/listgroups` | List all monitored groups |

### How keyword matching works

- **Case-sensitive, partial match** — keyword `yamato` matches `I found yamato 15k` but NOT `Yamato` or `YAMATO`
- Multiple keywords can trigger on the same message (you get one notification per matching keyword)

### How to add a WhatsApp group

1. Your WhatsApp account must already **be a member** of the group
2. Send `/addgroup <partial group name>` to the Telegram bot
3. The bot searches all your WhatsApp groups for a name match
4. If one group matches → it's added automatically
5. If multiple match → bot shows the list and asks you to be more specific

---

## Notification Format

```
📱 Group: [Group Name]

💬 Message: [Full message text]

👤 From: [Sender name]

🔔 Keyword: [Matched keyword]

🕐 Time: [Timestamp]
```

---

## Deploy to Railway

### 1. Push to GitHub

```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USER/whatsapp-card-bot.git
git push -u origin main
```

### 2. Create Railway project

1. Go to [railway.app](https://railway.app) and sign in
2. Click **New Project** → **Deploy from GitHub repo**
3. Select your repository
4. Railway auto-detects Node.js and uses the `Procfile`

### 3. Add environment variables

In the Railway dashboard, go to your service → **Variables** tab and add:

```
TELEGRAM_BOT_TOKEN=your_token
TELEGRAM_CHAT_ID=your_chat_id
PORT=3000
NODE_ENV=production
```

### 4. First run — scan QR code

After deploying, open the Railway **Logs** tab. You'll see a QR code printed in ASCII. Scan it with your WhatsApp:

- Phone → **Linked Devices** → **Link a Device** → point camera at the QR

The session is saved to the Railway persistent volume. It will survive redeploys.

> **Tip:** Railway free tier puts services to sleep after inactivity. Upgrade to the $5/month Hobby plan for true 24/7 uptime, or add a free UptimeRobot monitor that pings `/health` every 5 minutes to keep it awake.

### 5. Add a Volume (for session persistence)

Without a persistent volume, sessions are lost on every redeploy (you'd have to scan QR again).

1. Railway dashboard → your service → **Volumes** tab
2. Click **Add Volume**
3. Mount path: `/app/sessions`
4. Also mount `/app/data.db` or use a volume at `/app` and set `RAILWAY_VOLUME_MOUNT_PATH=/app`

---

## File Structure

```
whatsapp-card-bot/
├── src/
│   ├── bot.js          # Main entry point
│   ├── whatsapp.js     # Baileys WhatsApp integration
│   ├── telegram.js     # Telegram bot commands & notifications
│   ├── database.js     # SQLite3 queries
│   └── config.js       # Environment variable loader
├── sessions/           # Baileys auth files (gitignored)
├── logs/               # Log files (gitignored)
├── .env                # Your secrets (gitignored)
├── .env.example        # Template
├── .gitignore
├── package.json
├── Procfile            # Railway start command
└── README.md
```

---

## Troubleshooting

### QR code not appearing
- Check that `sessions/` folder is empty (delete its contents to force re-login)
- Make sure `NODE_ENV` is set; some terminal emulators suppress QR output

### Bot not responding to commands
- Verify `TELEGRAM_CHAT_ID` matches your own chat ID (send `/start` to `@userinfobot` to get it)
- Check that the bot token is correct and the bot is started with `/start` in Telegram

### WhatsApp disconnects frequently
- This is normal for Baileys on first run; it stabilizes after a few minutes
- The bot has exponential backoff reconnection built in (up to 60s between attempts)
- If you see `loggedOut`, delete `sessions/` and rescan the QR

### "Cannot find module" errors
- Run `npm install` again
- Make sure you're on Node.js 18+: `node --version`

### Groups not found with /addgroup
- Your WhatsApp account must be a member of the group
- Try a shorter or different part of the group name
- The bot fetches the current group list live — if WhatsApp is disconnected, it will fail

---

## Security Notes

- The bot ignores all messages from any Telegram user except `TELEGRAM_CHAT_ID`
- `.env` is gitignored — never commit it
- `sessions/` contains your WhatsApp auth tokens — treat them like passwords
