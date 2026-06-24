const express = require('express');
const webpush = require('web-push');
const cors = require('cors');
const fs = require('fs');

const app = express();
app.use(express.json());
app.use(cors());

// Store subscriptions in a JSON file (persists across restarts)
const SUBS_FILE = './subscriptions.json';
let subscriptions = {};

function loadSubs() {
  try { subscriptions = JSON.parse(fs.readFileSync(SUBS_FILE)); } catch(e) { subscriptions = {}; }
}
function saveSubs() {
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subscriptions));
}
loadSubs();

// VAPID keys - generate once and store in env vars
const VAPID_PUBLIC = process.env.VAPID_PUBLIC;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE;

if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
  console.error('Missing VAPID keys. Generate with: npx web-push generate-vapid-keys');
  process.exit(1);
}

webpush.setVapidDetails('mailto:team@unityartists.com', VAPID_PUBLIC, VAPID_PRIVATE);

// Health check
app.get('/', (req, res) => res.json({ status: 'Unity Artists notification server running' }));

// Get VAPID public key
app.get('/vapid-public-key', (req, res) => {
  res.json({ key: VAPID_PUBLIC });
});

// Register a subscription for a user
app.post('/subscribe', (req, res) => {
  const { member, subscription } = req.body;
  if (!member || !subscription) return res.status(400).json({ error: 'Missing member or subscription' });
  subscriptions[member] = subscription;
  saveSubs();
  console.log(`Subscribed: ${member}`);
  res.json({ success: true });
});

// Send notification to a specific member
app.post('/notify', (req, res) => {
  const { member, title, body, data } = req.body;
  const sub = subscriptions[member];
  if (!sub) return res.json({ success: false, reason: 'No subscription for ' + member });

  const payload = JSON.stringify({
    title: title || 'Unity Artists',
    body: body || 'You have a new task',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: data || {}
  });

  webpush.sendNotification(sub, payload)
    .then(() => { console.log(`Notified: ${member}`); res.json({ success: true }); })
    .catch(err => {
      console.error(`Failed to notify ${member}:`, err.statusCode);
      if (err.statusCode === 410) { delete subscriptions[member]; saveSubs(); }
      res.json({ success: false, error: err.message });
    });
});

// Notify multiple members at once
app.post('/notify-many', async (req, res) => {
  const { members, title, body, data } = req.body;
  const results = {};
  for (const member of members) {
    const sub = subscriptions[member];
    if (!sub) { results[member] = 'no subscription'; continue; }
    const payload = JSON.stringify({ title, body, icon: '/icon-192.png', data: data || {} });
    try {
      await webpush.sendNotification(sub, payload);
      results[member] = 'sent';
    } catch(e) {
      results[member] = 'failed: ' + e.message;
      if (e.statusCode === 410) { delete subscriptions[member]; saveSubs(); }
    }
  }
  res.json({ results });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Unity Artists notification server on port ${PORT}`));
