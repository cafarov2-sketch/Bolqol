
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const API_TOKEN = process.env.SPORTMONKS_API_KEY;
const API_BASE = 'https://api.sportmonks.com/v3/football';

app.use(express.static(__dirname));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'BOLQOL',
    provider: 'Sportmonks',
    tokenConfigured: Boolean(API_TOKEN)
  });
});

async function sportmonks(endpoint) {
  if (!API_TOKEN) {
    throw new Error('SPORTMONKS_API_KEY tapilmadi.');
  }

  const url = new URL(`${API_BASE}${endpoint}`);
  url.searchParams.set('api_token', API_TOKEN);

  const response = await fetch(url);
  const data = await response.json();

  if (!response.ok || data.message || data.errors) {
    throw new Error(JSON.stringify({
      status: response.status,
      message: data.message || data.errors || 'API xetasi'
    }));
  }

  return data.data || [];
}

function convertMatch(match) {
  const participants = match.participants || [];

  const home = participants.find(
    p => p.meta?.location === 'home'
  );

  const away = participants.find(
    p => p.meta?.location === 'away'
  );

  const scores = match.scores || [];

  function getScore(side) {
    const item = scores.find(
      s => s.score?.participant === side
    );
    return item?.score?.goals ?? null;
  }

  const state = match.state || {};
  const stateName =
    state.name || state.developer_name || 'Naməlum';

  let shortStatus =
    state.short_name || state.code || stateName.toUpperCase();

  if (/live|progress|in play/i.test(stateName)) {
    shortStatus = 'LIVE';
  }

  const periods = match.periods || [];
  const activePeriod = periods.find(p => p.ticking === true);

  const country = match.league?.country || {};

  return {
    fixture: {
      id: match.id,
      date: match.starting_at,
      status: {
        short: shortStatus,
        long: stateName,
        minute: activePeriod?.minutes ?? null,
        seconds: activePeriod?.seconds ?? null
      }
    },
    teams: {
      home: {
        name: home?.name || 'Ev sahibi',
        logo: home?.image_path || ''
      },
      away: {
        name: away?.name || 'Qonaq',
        logo: away?.image_path || ''
      }
    },
    goals: {
      home: getScore('home'),
      away: getScore('away')
    },
    league: {
      name: match.league?.name || '',
      country: country.name || '',
      flag: country.image_path || ''
    }
  };
}

app.get('/api/fixtures', async (req, res) => {
  try {
    const date = req.query.date ||
      new Date().toISOString().slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: 'Tarix YYYY-MM-DD formatinda olmalidir.'
      });
    }

    const matches = await sportmonks(
      `/fixtures/date/${date}?include=participants;scores;state;league.country;periods`
    );

    res.set('Cache-Control', 'public, max-age=10');
    res.json(matches.map(convertMatch));

  } catch (error) {
    console.error('SPORTMONKS ERROR:', error.message);

    res.status(503).json({
      error: error.message
    });
  }
});

/* AYRICA MATC STATISTIKASI */

app.get('/api/match/:id', async (req, res) => {
  try {
    const id = req.params.id;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        error: 'Matc ID-si yanlisdir.'
      });
    }

    const result = await sportmonks(
      `/fixtures/${id}?include=participants;scores;state;league.country;periods;statistics.type`
    );

    const match = result;

    if (!match || !match.id) {
      return res.status(404).json({
        error: 'Matc tapilmadi.'
      });
    }

    const converted = convertMatch(match);

    const statistics = (match.statistics || []).map(item => ({
      type_id: item.type_id,
      name: item.type?.name || '',
      value: item.data?.value ?? null,
      location: item.location || ''
    }));

    res.set('Cache-Control', 'public, max-age=15');

    res.json({
      ...converted,
      statistics
    });

  } catch (error) {
    console.error('MATCH ERROR:', error.message);

    res.status(503).json({
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`BOLQOL listening on port ${PORT}`);
});
