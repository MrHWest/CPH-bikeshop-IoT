// server.js
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());

// MongoDB connection
mongoose.connect("mongodb://127.0.0.1:27017/iotprojekt")
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch(err => console.error("❌ DB connect error:", err));

// Schema med kun username
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true }
});
const User = mongoose.model('User', userSchema);

// Schema med turdata (routeSchema)
const routeSchema = new mongoose.Schema({
  username: { type: String, required: true, index: true }, // flere ture pr. bruger
  km: { type: Number, required: true, min: 0 },            // distance i km
  elevation: { type: Number, required: true, min: 0 },     // højde i meter
  pace: { type: Number, required: true, min: 0 },          // fart i km/t
  points: { type: Number, required: true },                // afledt server-side
  co2: { type: Number, required: true }                    // afledt server-side (kg)
}, { timestamps: true });

const Route = mongoose.model('Route', routeSchema);

// Beregningsfunktioner
function pointsFromMetrics(km, elevation, pace) {
  const kmPoints = km * 10;
  const elevationPoints = (elevation / 20) * 1.25;
  const pacePoints = pace * 1.25;
  return Math.round(kmPoints + elevationPoints + pacePoints);
}
function co2FromKm(km) {
  return +(km * 0.125).toFixed(1);
}

// API routes
app.post('/users', async (req, res) => {
  try {
    const user = new User({ username: req.body.username });
    await user.save();
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/users', async (req, res) => {
  const users = await User.find();
  res.json(users);
});

// POST /routes (indtast turdata via Postman)
app.post('/routes', async (req, res) => {
  const { username, km, elevation, pace } = req.body;
  if (!username) return res.status(400).json({ error: 'Username required' });

  if ([km, elevation, pace].some(v => typeof v !== 'number' || Number.isNaN(v))) {
    return res.status(400).json({ error: 'km, elevation, pace must be numbers' });
  }

  // Beregninger
  const kmPoints = km * 10;
  const elevationPoints = (elevation / 20) * 1.25;
  const pacePoints = pace * 1.25;
  const points = Math.round(kmPoints + elevationPoints + pacePoints);
  const co2 = co2FromKm(km);

  const route = await Route.create({ username, km, elevation, pace, points, co2 });

  res.json({
    ...route.toObject(),
    calc: {
      kmPoints,
      elevationPoints,
      pacePoints,
      totalPoints: points,
      co2Formula: `${km} * 0.125`
    }
  });
});

// GET /profile (seneste tur + totals)
app.get('/profile', async (req, res) => {
  const { username } = req.query;
  if (!username) return res.status(400).json({ error: 'Username required' });

  const latest = await Route.findOne({ username }).sort({ createdAt: -1 });

  const totalsAgg = await Route.aggregate([
    { $match: { username } },
    { $group: {
      _id: '$username',
      totalKm: { $sum: '$km' },
      totalElevation: { $sum: '$elevation' },
      avgPace: { $avg: '$pace' },
      totalPoints: { $sum: '$points' },
      totalCo2: { $sum: '$co2' }
    }}
  ]);

  const totals = totalsAgg[0] || {
    _id: username,
    totalKm: 0,
    totalElevation: 0,
    avgPace: null,
    totalPoints: 0,
    totalCo2: 0
  };

  res.json({ latest, totals });
});

// GET /leaderboard (summeret per bruger)
app.get('/leaderboard', async (req, res) => {
  const top = await Route.aggregate([
    { $group: {
      _id: '$username',
      points: { $sum: '$points' },
      km: { $sum: '$km' },
      elevation: { $sum: '$elevation' },
      pace: { $avg: '$pace' },
      co2: { $sum: '$co2' }
    }},
    { $sort: { points: -1 } },
    { $limit: 10 }
  ]);

  res.json(top.map(u => ({
    username: u._id,
    points: u.points,
    km: +u.km.toFixed(1),
    elevation: Math.round(u.elevation),
    pace: u.pace != null ? +u.pace.toFixed(2) : null,
    co2: +u.co2.toFixed(1)
  })));
});

// Webserver: serve statiske filer fra "public" mappen
app.use(express.static(path.join(__dirname, 'public')));

// Default route (forside)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Webserver + API running on http://localhost:${PORT}`);
});
