/* ============================
   1. Lokal state (gem/hent data)
   ============================ */
const state = {
  setUser(u) { try { localStorage.setItem('username', u); } catch (_) {} },
  getUser() { try { return localStorage.getItem('username'); } catch (_) { return null; } },
  setUserStats(stats) { try { localStorage.setItem('userStats', JSON.stringify(stats)); } catch (_) {} },
  getUserStats() {
    try {
      const raw = localStorage.getItem('userStats');
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
};

/* ============================
   2. Hjælpefunktioner (beregninger)
   ============================ */
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function genRealisticPoints(base = 650, spread = 350) {
  const rand = (Math.random() - 0.5) * 2;        // -1..1
  const offset = Math.round(rand * spread);      // ca. ±spread
  return clamp(base + offset, 300, 1000);         // point spredning
}

function deriveKmFromPoints(points) {
  const km = points * 0.1;                       // 0.1 km pr point
  return Math.round(km * 10) / 10;               // én decimal
}

function deriveCo2FromKm(km) {
  const co2 = km * 0.125;                        // 0.125 kg CO₂ pr km
  return Math.round(co2 * 10) / 10;
}

/* ============================
   3. Badge logik (kun profil)
   ============================ */
function getBadge(points) {
  if (points >= 10000) return 'Platin';
  if (points >= 5000) return 'Guld';
  if (points >= 2500) return 'Sølv';
  if (points >= 1000) return 'Bronze';
  if (points >= 500) return 'Tin';   // lav milepæl så der altid vises noget
  return 'Ingen';
}

/* ============================
   4. Login flow
   ============================ */
const form = document.getElementById('loginForm');
if (form) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const usernameEl = document.getElementById('username');
    const username = usernameEl.value.trim();
    if (!username) return;

    state.setUser(username);
    window.location.href = '/profile.html';
  });
}

/* ============================
   5. Profil side (API-data, matcher leaderboard)
   ============================ */
const profileNameEl = document.getElementById('profileName');
if (profileNameEl) {
  const username = state.getUser();
  profileNameEl.textContent = username || 'Gæst';

  if (username) {
    fetch(`/profile?username=${encodeURIComponent(username)}`)
      .then(res => res.json())
      .then(data => {
        // Totals fra API
        const totals = data.totals ?? { totalPoints: 0, totalCo2: 0 };

        // Viser kun points, badge og CO₂
        document.getElementById('points').textContent = totals.totalPoints || 0;
        document.getElementById('co2').textContent = (totals.totalCo2 || 0).toFixed(1) + ' kg CO₂';
        document.getElementById('badges').textContent = getBadge(totals.totalPoints || 0);
      })
      .catch(err => {
        console.error('Profile fetch error:', err);
        document.getElementById('points').textContent = '0';
        document.getElementById('co2').textContent = '0 kg CO₂';
        document.getElementById('badges').textContent = 'Ingen';
      });
  }
}


/* ============================
   6. Leaderboard side (API-data)
   ============================ */
const leaderboardBody = document.getElementById('leaderboardList');
if (leaderboardBody) {
  fetch('/leaderboard')
    .then(res => res.json())
    .then(users => {
      // users kommer fra serveren, sorteret efter points
      leaderboardBody.innerHTML = '';
      users.forEach((u, i) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${i + 1}</td>
          <td>${u.username}</td>
          <td>${u.points}</td>
          <td>${Number(u.km).toFixed(1)}</td>
          <td>${Number(u.co2).toFixed(1)} kg</td>
        `;
        leaderboardBody.appendChild(tr);
      });
    })
    .catch(err => {
      console.error('Leaderboard fetch error:', err);
      leaderboardBody.innerHTML = '<tr><td colspan="7">Fejl ved hentning af leaderboard</td></tr>';
    });
}

/* ============================
   7. API integration (server.js + MongoDB)
   ============================ */
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());

// Forbind til MongoDB (tilpas URI hvis nødvendigt)
mongoose.connect('mongodb://localhost:27017/cphbs', {
  useNewUrlParser: true,
  useUnifiedTopology: true
});

// Definér User schema
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  points: Number,
  km: Number,
  co2: Number
});
const User = mongoose.model('User', userSchema);

// LOGIN endpoint
app.post('/login', async (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: 'Username required' });

  const points = 500 + Math.floor(Math.random() * 50);
  const km = (points * 0.1).toFixed(1);
  const co2 = (km * 0.125).toFixed(1);

  let user = await User.findOne({ username });
  if (!user) {
    user = new User({ username, points, km, co2 });
  } else {
    user.points = points;
    user.km = km;
    user.co2 = co2;
  }
  await user.save();

  res.json({ username, points, km, co2, badge: points >= 500 ? 'Tin' : 'Ingen' });
});

// PROFILE endpoint
app.get('/profile', async (req, res) => {
  const { username } = req.query;
  const user = await User.findOne({ username });
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({ ...user.toObject(), badge: user.points >= 500 ? 'Tin' : 'Ingen' });
});

// LEADERBOARD endpoint
app.get('/leaderboard', async (req, res) => {
  const users = await User.find().sort({ points: -1 }).limit(10);
  res.json(users);
});

// Start server
app.listen(3000, () => console.log('API kører på http://localhost:3000'));
