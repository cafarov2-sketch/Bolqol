const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_FOOTBALL_KEY;
const API_BASE = 'https://v3.football.api-sports.io';

app.use(express.static(__dirname));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'BOLQOL',
    apiKeyConfigured: Boolean(API_KEY)
  });
});

async function api(pathname) {
  if (!API_KEY) {
    throw new Error('API_FOOTBALL_KEY is not configured');
  }

  const response = await fetch(`${API_BASE}${pathname}`, {
    headers: {
      'x-apisports-key': API_KEY
    }
  });

  const data = await response.json();

  if (!response.ok || (data.errors && Object.keys(data.errors).length > 0)) {
    throw new Error(JSON.stringify({
      httpStatus: response.status,
      errors: data.errors,
      message: data.message
    }));
  }

  return data;
}

app.get('/api/leagues', async (req, res) => {
  try {
    const data = await api('/leagues?current=true');
    res.json(data.response || []);
  } catch (error) {
    console.error('LEAGUES API ERROR:', error.message);
    res.status(503).json({
      ok: false,
      error: error.message
    });
  }
});

app.get('/api/fixtures', async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const data = await api(
      `/fixtures?date=${encodeURIComponent(date)}&timezone=Asia/Baku`
    );
    res.set('Cache-Control', 'public, max-age=60');
    res.json(data.response || []);
  } catch (error) {
    console.error('FIXTURES API ERROR:', error.message);
    res.status(503).json({
      ok: false,
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`BOLQOL listening on ${PORT}`);
});
