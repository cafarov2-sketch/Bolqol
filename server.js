const express = require('express');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

const API_TOKEN = process.env.SPORTMONKS_API_KEY;
const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY;
const FOOTBALL_DATA_API_KEY = process.env.FOOTBALL_DATA_API_KEY;
const SPORTAPI_KEY = process.env.SPORTAPI_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const API_BASE = 'https://api.sportmonks.com/v3/football';
const API_BASE = 'https://api.sportmonks.com/v3/football';

/* SPORTMONKS KEŞ: limitə qənaət */
const realFetch = global.fetch;
...

const SUPABASE_URL = process.env.SUPABASE_URL;

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  : null;

// GitHub Pages frontend üçün Render API CORS icazəsi.
const allowedOrigins = new Set([
  'https://bolqol.az',
  'https://www.bolqol.az',
  'https://cafarov2-sketch.github.io'
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(express.static(__dirname));

/* SPORTMONKS API */

async function sportmonks(endpoint, params = {}) {
  if (!API_TOKEN) {
    throw new Error('SPORTMONKS_API_KEY tapilmadi.');
  }

  const url = new URL(`${API_BASE}${endpoint}`);
  url.searchParams.set('api_token', API_TOKEN);

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });

  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const data = await response.json();

  if (!response.ok || data.message || data.errors) {
    throw new Error(JSON.stringify({
      status: response.status,
      message: data.message || data.errors || 'API xetasi'
    }));
  }

  return data.data ?? [];
}

/* SPORTMONKS PAGINATION */

async function sportmonksAllPages(endpoint, params = {}) {
  if (!API_TOKEN) {
    throw new Error('SPORTMONKS_API_KEY tapilmadi.');
  }

  const allResults = [];
  let page = 1;
  let hasMore = true;

  while (hasMore && page <= 20) {
    const url = new URL(`${API_BASE}${endpoint}`);

    url.searchParams.set('api_token', API_TOKEN);
    url.searchParams.set('page', String(page));
    url.searchParams.set('per_page', '50');

    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });

    const response = await fetch(url);
    const result = await response.json();

    if (!response.ok || result.message || result.errors) {
      throw new Error(JSON.stringify({
        status: response.status,
        message: result.message || result.errors || 'API xetasi'
      }));
    }

    const pageData = Array.isArray(result.data)
      ? result.data
      : [];

    allResults.push(...pageData);

    hasMore = Boolean(result.pagination?.has_more);
    page++;
  }

  const uniqueMatches = new Map();

  allResults.forEach(match => {
    if (match && match.id) {
      uniqueMatches.set(match.id, match);
    }
  });

  return Array.from(uniqueMatches.values());
}

function requireSupabase(res) {
  if (!supabase) {
    res.status(503).json({
      ok: false,
      error: 'Supabase konfigurasiya edilmeyib.'
    });
    return false;
  }

  return true;
}

/* HEALTH */

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'BOLQOL',
    provider: 'Sportmonks',
    tokenConfigured: Boolean(API_TOKEN),
    databaseConfigured: Boolean(supabase),
    openAiConfigured: Boolean(OPENAI_API_KEY),
    footballDataConfigured: Boolean(FOOTBALL_DATA_API_KEY)
  });
});

/* API-FOOTBALL CONNECTION TEST */

app.get('/api/football/status', async (req, res) => {
  try {
    if (!API_FOOTBALL_KEY) {
      return res.status(503).json({
        ok: false,
        connected: false,
        error: 'API_FOOTBALL_KEY tapilmadi.'
      });
    }

    const response = await fetch(
      'https://v3.football.api-sports.io/status',
      {
        method: 'GET',
        headers: {
          'x-apisports-key': API_FOOTBALL_KEY
        }
      }
    );

    const data = await response.json();

    if (!response.ok || (
      data.errors &&
      Object.keys(data.errors).length > 0
    )) {
      return res.status(response.status).json({
        ok: false,
        connected: false,
        errors: data.errors || ['API xetasi']
      });
    }

    const account = data.response?.subscription || {};
    const requests = data.response?.requests || {};

    res.set('Cache-Control', 'no-store');

    res.json({
      ok: true,
      connected: true,
      provider: 'API-Football',
      plan: account.plan || null,
      active: account.active ?? null,
      requestsToday: requests.current ?? null,
      dailyLimit: requests.limit_day ?? null,
      remaining: requests.limit_day != null &&
        requests.current != null
          ? requests.limit_day - requests.current
          : null
    });

  } catch (error) {
    console.error('API-FOOTBALL STATUS ERROR:', error.message);

    res.status(503).json({
      ok: false,
      connected: false,
      error: 'API-Football ile elaqe qurulmayib.'
    });
  }
});

/* FOOTBALL-DATA.ORG — hesab və yarış icazələrinin yoxlanması */
app.get('/api/football-data/status', async (req, res) => {
  try {
    if (!FOOTBALL_DATA_API_KEY) return res.status(503).json({ok:false,connected:false,error:'FOOTBALL_DATA_API_KEY Render-də təyin edilməyib.'});
    const response = await fetch('https://api.football-data.org/v4/competitions', {
      headers: { 'X-Auth-Token': FOOTBALL_DATA_API_KEY }
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ok:false,connected:false,error:data.message||'Football-Data.org bağlantı xətası'});
    const competitions=(data.competitions||[]).map(c=>({code:c.code,name:c.name,area:c.area?.name||''}));
    res.set('Cache-Control','no-store');
    res.json({ok:true,connected:true,provider:'Football-Data.org',total:competitions.length,competitions});
  } catch(error) {
    res.status(503).json({ok:false,connected:false,error:error.message});
  }
});

/* CHECK SUBSCRIBED LEAGUES */

app.get('/api/my-leagues', async (req, res) => {
  try {
    if (!API_TOKEN) {
      return res.status(503).json({
        ok: false,
        error: 'SPORTMONKS_API_KEY tapilmadi.'
      });
    }

    const allLeagues = [];
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= 20) {
      const url = new URL(
        'https://api.sportmonks.com/v3/my/leagues'
      );

      url.searchParams.set('api_token', API_TOKEN);
      url.searchParams.set('per_page', '50');
      url.searchParams.set('page', String(page));

      const response = await fetch(url);
      const result = await response.json();

      if (!response.ok || result.errors || result.message) {
        throw new Error(JSON.stringify({
          status: response.status,
          message: result.errors || result.message || 'API xetasi'
        }));
      }

      const pageData = Array.isArray(result.data)
        ? result.data
        : [];

      allLeagues.push(...pageData);

      hasMore = Boolean(result.pagination?.has_more);
      page++;
    }

    const uniqueLeagues = new Map();

    allLeagues.forEach(league => {
      if (league && league.id) {
        uniqueLeagues.set(league.id, league);
      }
    });

    const leagues = Array.from(uniqueLeagues.values())
      .map(league => ({
        id: league.id,
        name: league.name || '',
        country: league.country?.name || '',
        country_id: league.country_id ?? null,
        image_path: league.image_path || '',
        active: league.active ?? null
      }))
      .sort((a, b) => {
        const countryCompare = a.country.localeCompare(
          b.country,
          'en'
        );

        if (countryCompare !== 0) return countryCompare;

        return a.name.localeCompare(b.name, 'en');
      });

    console.log(
      `MY LEAGUES: ${leagues.length} liqa tapildi`
    );

    res.set('Cache-Control', 'no-store');

    res.json({
      ok: true,
      total: leagues.length,
      pagesChecked: page - 1,
      leagues
    });

  } catch (error) {
    console.error('MY LEAGUES ERROR:', error.message);

    res.status(503).json({
      ok: false,
      error: error.message
    });
  }
});

/* MATCH CONVERTER */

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
    const current = scores.find(
      s => s.description === 'CURRENT' &&
        s.score?.participant === side
    );

    if (current) return current.score?.goals ?? null;

    const fallback = scores.find(
      s => s.score?.participant === side
    );

    return fallback?.score?.goals ?? null;
  }

  const state = match.state || {};

  const stateName =
    state.name || state.developer_name || 'Naməlum';

  let shortStatus =
    state.short_name || state.code || stateName.toUpperCase();

  // Sportmonks statuslarını vahid canlı oyun kodlarına çevir.
  if (/live|progress|in[ -]?play|first half|1st half/i.test(stateName)) {
    shortStatus = /half[ -]?time/i.test(stateName) ? 'HT' : '1H';
  } else if (/second half|2nd half/i.test(stateName)) {
    shortStatus = '2H';
  } else if (/half[ -]?time/i.test(stateName)) {
    shortStatus = 'HT';
  } else if (/extra[ -]?time/i.test(stateName)) {
    shortStatus = 'ET';
  } else if (/penalt/i.test(stateName)) {
    shortStatus = 'P';
  } else if (/break time/i.test(stateName)) {
    shortStatus = 'BT';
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
        id: home?.id ?? null,
        name: home?.name || 'Ev sahibi',
        logo: home?.image_path || ''
      },

      away: {
        id: away?.id ?? null,
        name: away?.name || 'Qonaq',
        logo: away?.image_path || ''
      }
    },

    goals: {
      home: getScore('home'),
      away: getScore('away')
    },

    league: {
      id: match.league?.id ?? null,
      name: match.league?.name || '',
      country: country.name || '',
      flag: country.image_path || '',
      logo: match.league?.image_path || ''
    }
  };
}

/* LIVE SCORES — seçilmiş tarixdən asılı olmayan canlı oyunlar */
const liveCache = { time: 0, data: [] };
app.get('/api/live', async (req, res) => {
  try {
    if (liveCache.time && Date.now() - liveCache.time < 15000) {
      res.set('Cache-Control', 'no-store');
      return res.json(liveCache.data);
    }
    const fixtures = await sportmonksAllPages('/livescores', {
      include: 'participants;scores;state;league.country;periods'
    });
    const liveMatches = fixtures.map(convertMatch).filter(match => {
      const status = String(match.fixture?.status?.short || '').toUpperCase();
      const label = String(match.fixture?.status?.long || '').toLowerCase();
      return ['LIVE','1H','2H','HT','ET','P','BT','INPLAY','IN_PLAY'].includes(status) ||
        /live|in[ -]?play|progress|first half|second half|half[ -]?time|extra[ -]?time|penalt|break time/i.test(label);
    });
    liveCache.time = Date.now();
    liveCache.data = liveMatches;
    res.set('Cache-Control', 'no-store');
    res.json(liveMatches);
  } catch (error) {
    console.error('LIVE SCORES ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* FIXTURES */

app.get('/api/fixtures', async (req, res) => {
  try {
    const date = req.query.date ||
      new Date().toISOString().slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: 'Tarix YYYY-MM-DD formatinda olmalidir.'
      });
    }

    const matches = await sportmonksAllPages(
      `/fixtures/date/${date}`,
      {
        include: 'participants;scores;state;league.country;periods'
      }
    );

    const convertedMatches = matches
      .map(convertMatch)
      .sort((a, b) => {
        const dateA = new Date(a.fixture.date).getTime();
        const dateB = new Date(b.fixture.date).getTime();

        return dateA - dateB;
      });

    const leagueCount = new Set(
      convertedMatches
        .map(match => match.league?.id)
        .filter(Boolean)
    ).size;

    console.log(
      `FIXTURES: ${date} | ${convertedMatches.length} oyun | ${leagueCount} liqa`
    );

    res.set('Cache-Control', 'public, max-age=10');
    res.json(convertedMatches);

  } catch (error) {
    console.error('FIXTURES ERROR:', error.message);

    res.status(503).json({
      error: error.message
    });
  }
});

async function parseProviderJson(response, provider) {
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    const detail = String(raw || '').replace(/\s+/g, ' ').slice(0, 180);
    throw new Error(provider + ' JSON əvəzinə mətn qaytardı (HTTP ' + response.status + '): ' + (detail || 'boş cavab'));
  }
}

/* FOOTBALL-DATA.ORG — ehtiyat futbol mənbəyi */
const FOOTBALL_DATA_COMPETITIONS = 'BSA,ELC,PL,CL,EC,FL1,BL1,SA,DED,PPL,CLI,PD,WC';
const footballDataCache = new Map();
async function footballDataMatches(from, to) {
  if (!FOOTBALL_DATA_API_KEY) return [];
  const key = from + ':' + to, cached = footballDataCache.get(key);
  if (cached && Date.now() - cached.time < 300000) return cached.data;

  // Football-Data.org maksimum 10 günlük tarix aralığı qəbul edir.
  const statusMap = { SCHEDULED:'NS', TIMED:'NS', IN_PLAY:'LIVE', PAUSED:'HT', FINISHED:'FT', POSTPONED:'PST', CANCELLED:'CANC', SUSPENDED:'SUSP', AWARDED:'FT' };
  const matches = [];
  let cursor = Date.parse(from + 'T00:00:00Z');
  const endDate = Date.parse(to + 'T00:00:00Z');

  while (cursor <= endDate) {
    const chunkFrom = new Date(cursor).toISOString().slice(0,10);
    const chunkTo = new Date(Math.min(cursor + 9 * 86400000, endDate)).toISOString().slice(0,10);
    const url = new URL('https://api.football-data.org/v4/matches');
    url.searchParams.set('dateFrom', chunkFrom);
    url.searchParams.set('dateTo', chunkTo);
    url.searchParams.set('competitions', FOOTBALL_DATA_COMPETITIONS);
    const response = await fetch(url, { headers: { 'X-Auth-Token': FOOTBALL_DATA_API_KEY } });
    const data = await parseProviderJson(response, 'Football-Data.org');
    if (!response.ok) throw new Error('Football-Data.org: ' + (data.message || 'API xətası'));
    (data.matches || []).forEach(m => matches.push({
      fixture:{id:'fd-'+m.id,date:m.utcDate,status:{short:statusMap[m.status]||m.status||'NS',long:m.status||'Naməlum',minute:null,seconds:null}},
      teams:{home:{id:null,name:m.homeTeam?.name||'Ev sahibi',logo:m.homeTeam?.crest||''},away:{id:null,name:m.awayTeam?.name||'Qonaq',logo:m.awayTeam?.crest||''}},
      goals:{home:m.score?.fullTime?.home??null,away:m.score?.fullTime?.away??null},
      league:{id:m.competition?.id??null,name:m.competition?.name||'',country:m.area?.name||'Avropa',flag:m.area?.flag||'',logo:m.competition?.emblem||''},
      competitionCode:m.competition?.code||'',
      provider:'football-data'
    }));
    cursor += 10 * 86400000;
  }
  footballDataCache.set(key,{time:Date.now(),data:matches});
  if(footballDataCache.size>30) footballDataCache.delete(footballDataCache.keys().next().value);
  return matches;
}

/* YAXIN GÜNLƏRİN ƏSAS OYUNLARI */
const keyFixturesCache = new Map();

app.get('/api/key-fixtures', async (req, res) => {
  const cacheKey = String(req.query.from || '') + ':' + String(req.query.to || '');
  try {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const validDate = value =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(Date.parse(value + 'T00:00:00Z'));

    if (!validDate(from) || !validDate(to)) {
      return res.status(400).json({ error: 'Tarix YYYY-MM-DD formatinda olmalidir.' });
    }

    const start = Date.parse(from + 'T00:00:00Z');
    const end = Date.parse(to + 'T00:00:00Z');
    const days = Math.round((end - start) / 86400000) + 1;
    if (days < 1 || days > 14) {
      return res.status(400).json({ error: 'Tarix araligi 1-14 gun olmalidir.' });
    }

    const cached = keyFixturesCache.get(cacheKey);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      res.set('Cache-Control', 'public, max-age=60');
      return res.json(cached.data);
    }

    // Bir səhifəlik sorğu: 14 günlük aralıqda 20 səhifəlik API çağırışının
    // yaratdığı 429 limit probleminin qarşısını alır.
    const sportmonksFirstPage = async () => {
      if (!API_TOKEN) throw new Error('SPORTMONKS_API_KEY tapilmadi.');
      const url = new URL(API_BASE + '/fixtures/between/' + from + '/' + to);
      url.searchParams.set('api_token', API_TOKEN);
      url.searchParams.set('per_page', '50');
      url.searchParams.set('page', '1');
      url.searchParams.set('include', 'participants;scores;state;league.country;periods');
      const response = await fetch(url);
      const data = await parseProviderJson(response, 'Sportmonks');
      if (!response.ok || data.message || data.errors) {
        throw new Error(JSON.stringify({
          status: response.status,
          message: data.message || data.errors || 'Sportmonks API xetasi'
        }));
      }
      return Array.isArray(data.data) ? data.data.map(convertMatch) : [];
    };

    const sources = await Promise.allSettled([
      sportmonksFirstPage(),
      footballDataMatches(from, to)
    ]);
    const primary = sources[0].status === 'fulfilled' ? sources[0].value : [];
    const backup = sources[1].status === 'fulfilled' ? sources[1].value : [];

    if (sources[0].status === 'rejected' && sources[1].status === 'rejected') {
      // Son uğurlu nəticəni API limit xətası zamanı da istifadəçiyə göstər.
      if (cached && Array.isArray(cached.data)) {
        res.set('Cache-Control', 'public, max-age=60');
        return res.json(cached.data);
      }
      const errors = [sources[0].reason?.message, sources[1].reason?.message].filter(Boolean);
      throw new Error(errors.join(' | ') || 'Futbol məlumat mənbələri müvəqqəti əlçatmazdır.');
    }

    const merged = [...primary];
    const seen = new Set(primary.map(m =>
      [m.teams?.home?.name, m.teams?.away?.name, String(m.fixture?.date || '').slice(0, 10)]
        .map(x => String(x || '').toLowerCase().trim()).join('|')
    ));
    backup.forEach(m => {
      const key = [m.teams?.home?.name, m.teams?.away?.name, String(m.fixture?.date || '').slice(0, 10)]
        .map(x => String(x || '').toLowerCase().trim()).join('|');
      if (!seen.has(key)) { seen.add(key); merged.push(m); }
    });

    // Football-Data.org oyunlarında komanda ID-si olmur.
    // Bir gündəki 16 əsas oyunun hamısını statistik modelə qoşmaq üçün
    // bütün unikal, ID-si olmayan komandaları Sportmonks ilə uyğunlaşdırırıq.
    const unmapped = merged
      .filter(match => match.provider === 'football-data' &&
        (!match.teams?.home?.id || !match.teams?.away?.id))
      .sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date))
      .slice(0, 16);
    const teamNames = [...new Set(unmapped.flatMap(match => [
      match.teams?.home?.name, match.teams?.away?.name
    ]).filter(Boolean))];
    const mappings = new Map();
    // Sorğuları kiçik qruplarla icra et; böyük paralel sorğu dalğası
    // Sportmonks limitinə düşməsin. Eyni komanda yalnız bir dəfə axtarılır.
    for (let i = 0; i < teamNames.length; i += 4) {
      const batch = teamNames.slice(i, i + 4);
      const results = await Promise.all(batch.map(async name =>
        [name, await resolveSportmonksTeam(name)]
      ));
      results.forEach(([name, team]) => mappings.set(name, team));
    }
    let mappedTeams = 0;
    unmapped.forEach(match => {
      const home = mappings.get(match.teams?.home?.name);
      const away = mappings.get(match.teams?.away?.name);
      if (home?.id) {
        match.teams.home.id = home.id;
        if (!match.teams.home.logo) match.teams.home.logo = home.logo || '';
        mappedTeams++;
      }
      if (away?.id) {
        match.teams.away.id = away.id;
        if (!match.teams.away.logo) match.teams.away.logo = away.logo || '';
        mappedTeams++;
      }
    });
    console.log(`KEY FIXTURES TEAM MAPPING: ${unmapped.length} oyun, ${mappedTeams}/${teamNames.length} komanda ID-si uyğunlaşdırıldı`);

    const converted = merged.sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date));
    keyFixturesCache.set(cacheKey, { time: Date.now(), data: converted });
    if (keyFixturesCache.size > 30) keyFixturesCache.delete(keyFixturesCache.keys().next().value);
    res.set('Cache-Control', 'public, max-age=60');
    res.json(converted);
  } catch (error) {
    console.error('KEY FIXTURES ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* FOOTBALL-DATA.ORG komanda adlarını Sportmonks ID-ləri ilə uyğunlaşdır */
const teamLookupCache = new Map();
function normalizeTeamName(value) {
  let name = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  name = name.replace(/\b(sporting clube de portugal)\b/g, 'sporting cp').replace(/\b(bayern munich)\b/g, 'bayern munchen');
  name = name.replace(/\b(man utd)\b/g, 'manchester united').replace(/\b(man city)\b/g, 'manchester city');
  name = name.replace(/[^a-z0-9]+/g, ' ').trim();
  const ignored = new Set(['fc','cf','afc','sc','club','clube','football','de','do','da','the']);
  return name.split(/\s+/).filter(word => word && !ignored.has(word)).join(' ');
}
function teamNameSimilarity(left, right) {
  const a=normalizeTeamName(left), b=normalizeTeamName(right);
  if(!a||!b) return 0;
  if(a===b) return 1;
  const aa=new Set(a.split(' ')), bb=new Set(b.split(' '));
  const overlap=[...aa].filter(word=>bb.has(word)).length;
  const union=new Set([...aa,...bb]).size;
  const shorter=aa.size<=bb.size?aa:bb, longer=aa.size>bb.size?aa:bb;
  const containment=shorter.size>=2&&[...shorter].every(word=>longer.has(word));
  return containment?Math.max(union?overlap/union:0,0.9):(union?overlap/union:0);
}
async function resolveSportmonksTeam(teamName) {
  const normalized=normalizeTeamName(teamName);
  if(!API_TOKEN||!normalized) return null;
  const cached=teamLookupCache.get(normalized);
  if(cached&&Date.now()-cached.time<24*60*60*1000) return cached.data;
  try {
    const url=new URL(API_BASE+'/teams/search/'+encodeURIComponent(String(teamName)));
    url.searchParams.set('api_token',API_TOKEN);
    const response=await fetch(url), payload=await response.json();
    if(!response.ok||payload.message||payload.errors) throw new Error(payload.message||JSON.stringify(payload.errors||'Team search xətası'));
    const ranked=(Array.isArray(payload.data)?payload.data:[]).map(team=>({team,score:teamNameSimilarity(team.name,teamName)})).sort((a,b)=>b.score-a.score);
    const best=ranked[0], second=ranked[1];
    const exact=best&&normalizeTeamName(best.team.name)===normalized;
    const confident=best&&best.score>=0.8&&(!second||best.score-second.score>=0.08);
    const data=(exact||confident)&&best.team.id?{id:best.team.id,name:best.team.name,logo:best.team.image_path||'',confidence:best.score}:null;
    teamLookupCache.set(normalized,{time:Date.now(),data});
    if(teamLookupCache.size>500) teamLookupCache.delete(teamLookupCache.keys().next().value);
    return data;
  } catch(error) {
    console.warn('TEAM NAME MAPPING:',String(teamName),error.message);
    teamLookupCache.set(normalized,{time:Date.now()-23*60*60*1000,data:null});
    return null;
  }
}

/* MATCH DETAILS */

app.get('/api/match/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (id.startsWith('fd-')) {
      if (!FOOTBALL_DATA_API_KEY) return res.status(503).json({error:'Football-Data.org açarı təyin edilməyib.'});
      const fdId=id.slice(3);
      if(!/^[0-9]+$/.test(fdId)) return res.status(400).json({error:'Matç ID-si yanlışdır.'});
      const response=await fetch('https://api.football-data.org/v4/matches/'+fdId,{headers:{'X-Auth-Token':FOOTBALL_DATA_API_KEY}});
      const data=await response.json();
      if(!response.ok) return res.status(response.status).json({error:data.message||'Matç tapılmadı.'});
      const [homeMapping,awayMapping]=await Promise.all([
        resolveSportmonksTeam(data.homeTeam?.name),
        resolveSportmonksTeam(data.awayTeam?.name)
      ]);
      const statusMap={SCHEDULED:'NS',TIMED:'NS',IN_PLAY:'LIVE',PAUSED:'HT',FINISHED:'FT',POSTPONED:'PST',CANCELLED:'CANC',SUSPENDED:'SUSP',AWARDED:'FT'};
      res.set('Cache-Control','public, max-age=30');
      return res.json({
        fixture:{id:'fd-'+data.id,date:data.utcDate,status:{short:statusMap[data.status]||data.status||'NS',long:data.status||'Naməlum',minute:null,seconds:null}},
        teams:{
          home:{id:homeMapping?.id??null,name:data.homeTeam?.name||'Ev sahibi',logo:data.homeTeam?.crest||homeMapping?.logo||''},
          away:{id:awayMapping?.id??null,name:data.awayTeam?.name||'Qonaq',logo:data.awayTeam?.crest||awayMapping?.logo||''}
        },
        goals:{home:data.score?.fullTime?.home??null,away:data.score?.fullTime?.away??null},
        league:{id:data.competition?.id??null,name:data.competition?.name||'',country:data.area?.name||'Avropa',flag:data.area?.flag||''},
        statistics:[],events:[],provider:'football-data',
        teamMapping:{home:Boolean(homeMapping),away:Boolean(awayMapping)},
        dataNotice:homeMapping&&awayMapping
          ? 'Komandalar Sportmonks bazası ilə uyğunlaşdırıldı. Mövcud olduqda son oyun, ev-səfər və qarşılıqlı oyun statistikası əsasında proqnoz hesablanacaq.'
          : 'Football-Data.org oyun məlumatını təqdim etdi, lakin komandaların hamısını Sportmonks bazası ilə etibarlı uyğunlaşdırmaq mümkün olmadı. Bu halda statistik proqnoz göstərilmir.'
      });
    }

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        error: 'Matc ID-si yanlisdir.'
      });
    }

    const match = await sportmonks(`/fixtures/${id}`, {
      include: 'participants;scores;state;league.country;periods;statistics.type;events.type'
    });

    if (!match || !match.id) {
      return res.status(404).json({
        error: 'Matc tapilmadi.'
      });
    }

    const converted = convertMatch(match);

    const statistics = (match.statistics || []).map(item => {
      const participant = (match.participants || []).find(
        p => String(p.id) === String(item.participant_id)
      );
      const location = item.location ||
        participant?.meta?.location ||
        participant?.location ||
        '';
      return {
        type_id: item.type_id,
        name: item.type?.name || item.name || '',
        value: item.data?.value ?? item.value ?? null,
        location: String(location).toLowerCase()
      };
    });

    const events = (match.events || []).map(event => ({
      id: event.id,
      type_id: event.type_id,
      type: event.type?.name ||
        event.type?.developer_name || 'Hadise',
      team_id: event.team_id ?? null,
      player: event.player_name || '',
      related_player: event.related_player_name || '',
      minute: event.minute ?? null,
      extra_minute: event.extra_minute ?? null,
      result: event.result || '',
      info: event.info || '',
      rescinded: event.rescinded || false
    }));

    res.set('Cache-Control', 'public, max-age=15');

    res.json({
      ...converted,
      statistics,
      events
    });

  } catch (error) {
    console.error('MATCH ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* TEAM FORM */

const formCache = new Map();

app.get('/api/team-form/:id', async (req, res) => {
  try {
    const teamId = Number(req.params.id);

    if (!Number.isInteger(teamId) || teamId <= 0) {
      return res.status(400).json({
        error: 'Komanda ID-si yanlisdir.'
      });
    }

    const cached = formCache.get(teamId);

    if (cached && Date.now() - cached.time < 600000) {
      return res.json(cached.data);
    }

    const end = new Date().toISOString().slice(0, 10);

    const startDate = new Date();
    startDate.setUTCDate(startDate.getUTCDate() - 180);

    const start = startDate.toISOString().slice(0, 10);

    const fixtures = await sportmonks(
      `/fixtures/between/${start}/${end}/${teamId}`,
      {
        include: 'participants;scores;league',
        filters: 'fixtureStates:5',
        order: 'desc',
        per_page: 5
      }
    );

    const matches = fixtures.map(fixture => {
      const participants = fixture.participants || [];

      const team = participants.find(
        p => Number(p.id) === teamId
      );

      const opponent = participants.find(
        p => Number(p.id) !== teamId
      );

      const side = team?.meta?.location;

      const opponentSide = side === 'home' ? 'away' : 'home';

      function goalsFor(location) {
        const score = (fixture.scores || []).find(
          s => s.description === 'CURRENT' &&
            s.score?.participant === location
        );
        const fallback = (fixture.scores || []).find(
          s => s.score?.participant === location
        );
        const rawGoals = score?.score?.goals ?? fallback?.score?.goals;
        if (rawGoals === null || rawGoals === undefined) return null;
        const goals = Number(rawGoals);
        return Number.isFinite(goals) ? goals : null;
      }

      const scored = goalsFor(side);
      const conceded = goalsFor(opponentSide);
      if (scored === null || conceded === null) return null;

      const result = scored > conceded
        ? 'W'
        : scored < conceded ? 'L' : 'D';

      return {
        date: fixture.starting_at,
        opponent: opponent?.name || 'Naməlum',
        opponentLogo: opponent?.image_path || '',
        score: `${scored}-${conceded}`,
        result,
        league: fixture.league?.name || ''
      };
    }).filter(Boolean);

    const data = {
      team: fixtures[0]?.participants?.find(
        p => Number(p.id) === teamId
      )?.name || 'Komanda',

      team_id: teamId,
      matches
    };

    formCache.set(teamId, {
      time: Date.now(),
      data
    });

    res.set('Cache-Control', 'public, max-age=600');
    res.json(data);

  } catch (error) {
    console.error('TEAM FORM ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* HEAD TO HEAD */

const h2hCache = new Map();

app.get('/api/h2h/:homeId/:awayId', async (req, res) => {
  try {
    const homeId = Number(req.params.homeId);
    const awayId = Number(req.params.awayId);

    if (
      !Number.isInteger(homeId) ||
      !Number.isInteger(awayId) ||
      homeId <= 0 ||
      awayId <= 0 ||
      homeId === awayId
    ) {
      return res.status(400).json({
        error: 'Komanda ID-leri yanlisdir.'
      });
    }

    const cacheKey = `${homeId}-${awayId}`;
    const cached = h2hCache.get(cacheKey);

    if (cached && Date.now() - cached.time < 3600000) {
      return res.json(cached.data);
    }

    const fixtures = await sportmonks(
      `/fixtures/head-to-head/${homeId}/${awayId}`,
      {
        include: 'participants;scores;state;league.country;periods',
        per_page: 10
      }
    );

    const matches = (Array.isArray(fixtures) ? fixtures : [])
      .map(convertMatch)
      .filter(match =>
        match.goals.home !== null &&
        match.goals.away !== null
      )
      .slice(0, 10);

    const data = {
      home_id: homeId,
      away_id: awayId,
      total: matches.length,
      matches
    };

    h2hCache.set(cacheKey, {
      time: Date.now(),
      data
    });

    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);

  } catch (error) {
    console.error('H2H ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* TEAM HOME / AWAY SPLITS */

const splitCache = new Map();

function makeSplitStats(fixtures, teamId, location) {
  const matches = [];

  fixtures.forEach(fixture => {
    const participants = fixture.participants || [];

    const team = participants.find(
      p => Number(p.id) === teamId
    );

    if (!team || team.meta?.location !== location) return;

    const opponent = participants.find(
      p => Number(p.id) !== teamId
    );

    const opponentLocation =
      location === 'home' ? 'away' : 'home';

    function goalsFor(side) {
      const current = (fixture.scores || []).find(
        s => s.description === 'CURRENT' &&
          s.score?.participant === side
      );

      const fallback = (fixture.scores || []).find(
        s => s.score?.participant === side
      );
      const rawGoals = current?.score?.goals ?? fallback?.score?.goals;
      if (rawGoals === null || rawGoals === undefined) return null;
      const goals = Number(rawGoals);
      return Number.isFinite(goals) ? goals : null;
    }

    const scored = goalsFor(location);
    const conceded = goalsFor(opponentLocation);
    if (scored === null || conceded === null) return;

    const result = scored > conceded
      ? 'W'
      : scored < conceded ? 'L' : 'D';

    matches.push({
      date: fixture.starting_at,
      opponent: opponent?.name || 'Naməlum',
      opponentLogo: opponent?.image_path || '',
      score: `${scored}-${conceded}`,
      scored,
      conceded,
      result,
      league: fixture.league?.name || ''
    });
  });

  const wins = matches.filter(m => m.result === 'W').length;
  const draws = matches.filter(m => m.result === 'D').length;
  const losses = matches.filter(m => m.result === 'L').length;

  const goalsScored = matches.reduce(
    (sum, m) => sum + m.scored,
    0
  );

  const goalsConceded = matches.reduce(
    (sum, m) => sum + m.conceded,
    0
  );

  return {
    played: matches.length,
    wins,
    draws,
    losses,
    goalsScored,
    goalsConceded,

    averageScored: matches.length
      ? Number((goalsScored / matches.length).toFixed(2))
      : 0,

    averageConceded: matches.length
      ? Number((goalsConceded / matches.length).toFixed(2))
      : 0,

    matches: matches.slice(0, 5)
  };
}

app.get('/api/team-splits/:id', async (req, res) => {
  try {
    const teamId = Number(req.params.id);

    if (!Number.isInteger(teamId) || teamId <= 0) {
      return res.status(400).json({
        error: 'Komanda ID-si yanlisdir.'
      });
    }

    const cached = splitCache.get(teamId);

    if (cached && Date.now() - cached.time < 600000) {
      return res.json(cached.data);
    }

    const end = new Date().toISOString().slice(0, 10);

    const startDate = new Date();
    startDate.setUTCDate(startDate.getUTCDate() - 365);

    const start = startDate.toISOString().slice(0, 10);

    const fixtures = await sportmonks(
      `/fixtures/between/${start}/${end}/${teamId}`,
      {
        include: 'participants;scores;league',
        filters: 'fixtureStates:5',
        order: 'desc',
        per_page: 50
      }
    );

    const homeMatches = makeSplitStats(
      fixtures,
      teamId,
      'home'
    );

    const awayMatches = makeSplitStats(
      fixtures,
      teamId,
      'away'
    );

    const team = fixtures[0]?.participants?.find(
      p => Number(p.id) === teamId
    );

    const data = {
      team: team?.name || 'Komanda',
      team_id: teamId,
      home: homeMatches,
      away: awayMatches
    };

    splitCache.set(teamId, {
      time: Date.now(),
      data
    });

    res.set('Cache-Control', 'public, max-age=600');
    res.json(data);

  } catch (error) {
    console.error('TEAM SPLITS ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* STANDINGS */

app.get('/api/standings/:seasonId', async (req, res) => {
  try {
    const seasonId = req.params.seasonId;

    if (!/^\d+$/.test(seasonId)) {
      return res.status(400).json({
        error: 'Season ID yanlisdir.'
      });
    }

    const rows = await sportmonks(
      `/standings/seasons/${seasonId}`,
      {
        include: 'participant;details.type;form'
      }
    );

    const standings = rows.map(row => ({
      position: row.position ?? null,
      team_id: row.participant_id ?? null,
      team: row.participant?.name || 'Komanda',
      logo: row.participant?.image_path || '',
      points: row.points ?? null,
      form: row.form || [],

      details: (row.details || []).map(detail => ({
        name: detail.type?.name || '',
        value: detail.value ?? null
      }))
    }));

    res.set('Cache-Control', 'public, max-age=60');
    res.json(standings);

  } catch (error) {
    console.error('STANDINGS ERROR:', error.message);
    res.status(503).json({ error: error.message });
  }
});

/* SAVE PREDICTION */

app.post('/api/predictions', async (req, res) => {
  try {
    if (!requireSupabase(res)) return;

    const {
      fixture_id,
      home_team,
      away_team,
      kickoff,
      predicted_home_goals,
      predicted_away_goals,
      predicted_result,
      predicted_over_25,
      predicted_btts
    } = req.body || {};

    const id = Number(fixture_id);
    const homeGoals = Number(predicted_home_goals);
    const awayGoals = Number(predicted_away_goals);
    const kickoffDate = new Date(kickoff);

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      typeof home_team !== 'string' ||
      !home_team.trim() ||
      typeof away_team !== 'string' ||
      !away_team.trim() ||
      !kickoff ||
      Number.isNaN(kickoffDate.getTime()) ||
      !Number.isFinite(homeGoals) ||
      !Number.isFinite(awayGoals) ||
      homeGoals < 0 ||
      awayGoals < 0 ||
      homeGoals > 15 ||
      awayGoals > 15 ||
      !['1', 'X', '2'].includes(predicted_result) ||
      typeof predicted_over_25 !== 'boolean' ||
      typeof predicted_btts !== 'boolean'
    ) {
      return res.status(400).json({
        error: 'Proqnoz melumatlari yanlisdir.'
      });
    }

    if (kickoffDate.getTime() <= Date.now()) {
      return res.status(400).json({
        error: 'Yalniz baslamamis oyunlar ucun proqnoz yazila biler.'
      });
    }

    const prediction = {
      fixture_id: id,
      home_team: home_team.trim(),
      away_team: away_team.trim(),
      kickoff: kickoffDate.toISOString(),
      predicted_home_goals: homeGoals,
      predicted_away_goals: awayGoals,
      predicted_result,
      predicted_over_25,
      predicted_btts
    };

    const {
      data: existing,
      error: findError
    } = await supabase
      .from('predictions')
      .select('id')
      .eq('fixture_id', id)
      .maybeSingle();

    if (findError) throw findError;

    if (existing) {
      return res.json({
        ok: true,
        saved: false,
        message: 'Bu oyun ucun proqnoz artiq qeyde alinib.'
      });
    }

    const { error } = await supabase
      .from('predictions')
      .insert(prediction);

    if (error) throw error;

    res.status(201).json({
      ok: true,
      saved: true,
      message: 'Proqnoz yadda saxlanildi.'
    });

  } catch (error) {
    console.error('SAVE PREDICTION ERROR:', error.message);

    res.status(500).json({
      error: 'Proqnoz yadda saxlanilmadi.'
    });
  }
});

/* AUTOMATIC RESULT SETTLEMENT */

let settlementInProgress = false;
let lastSettlementTime = null;
let lastSettlementError = null;
let lastSettlementCount = 0;

function isFinishedMatch(match) {
  const state = match.state || {};

  const stateId = Number(state.id ?? state.state_id);

  const stateText = [
    state.name,
    state.developer_name,
    state.short_name,
    state.code
  ].filter(Boolean).join(' ').toLowerCase();

  if (stateId === 5) return true;

  if (
    /\b(full time|fulltime|finished|ended|ft|aet|after extra time|penalties finished|penalty shootout finished)\b/i
      .test(stateText)
  ) {
    return true;
  }

  if (
    /cancel|abandon|postpon|suspend|interrupt|not started|scheduled|live|progress|extra time|penalty shootout/i
      .test(stateText)
  ) {
    return false;
  }

  return false;
}

function getFinalScore(match) {
  const scores = Array.isArray(match.scores) ? match.scores : [];

  // Yalnız Sportmonks-un yekun CURRENT hesabını qəbul et.
  // İlk tapılan score-u götürmək hissə/əlavə vaxt hesabını
  // yekun nəticə kimi səhv yazmaq riski yaradır.
  const currentHome = scores.find(
    score => score.description === 'CURRENT' &&
      score.score?.participant === 'home'
  );

  const currentAway = scores.find(
    score => score.description === 'CURRENT' &&
      score.score?.participant === 'away'
  );

  if (
    currentHome?.score?.goals === null ||
    currentHome?.score?.goals === undefined ||
    currentAway?.score?.goals === null ||
    currentAway?.score?.goals === undefined
  ) {
    return null;
  }

  const home = Number(currentHome.score.goals);
  const away = Number(currentAway.score.goals);

  if (
    !Number.isFinite(home) ||
    !Number.isFinite(away) ||
    home < 0 ||
    away < 0
  ) {
    return null;
  }

  return { home, away };
}

async function settleFinishedPredictions() {
  if (!supabase || settlementInProgress) return;

  settlementInProgress = true;
  lastSettlementError = null;
  lastSettlementCount = 0;

  try {
    const {
      data: pending,
      error
    } = await supabase
      .from('predictions')
      .select('*')
      .eq('settled', false)
      .lt('kickoff', new Date().toISOString())
      .order('kickoff', { ascending: true })
      .limit(30);

    if (error) throw error;

    for (const prediction of pending || []) {
      try {
        const match = await sportmonks(
          `/fixtures/${prediction.fixture_id}`,
          {
            include: 'participants;scores;state;periods'
          }
        );

        if (!match || !match.id) {
          console.log(
            'SETTLEMENT: Matc tapilmadi:',
            prediction.fixture_id
          );

          continue;
        }

        if (!isFinishedMatch(match)) {
          console.log(
            'SETTLEMENT: Oyun hele bitmeyib:',
            prediction.fixture_id,
            match.state?.name ||
              match.state?.developer_name ||
              'Naməlum'
          );

          continue;
        }

        const finalScore = getFinalScore(match);

        if (
          !finalScore ||
          !Number.isFinite(finalScore.home) ||
          !Number.isFinite(finalScore.away) ||
          finalScore.home < 0 ||
          finalScore.away < 0
        ) {
          console.log(
            'SETTLEMENT: Yekun hesab yoxdur:',
            prediction.fixture_id
          );

          continue;
        }

        const {
          data: updated,
          error: updateError
        } = await supabase
          .from('predictions')
          .update({
            actual_home_goals: finalScore.home,
            actual_away_goals: finalScore.away,
            settled: true
          })
          .eq('id', prediction.id)
          .eq('settled', false)
          .select('id');

        if (updateError) throw updateError;

        if (updated && updated.length > 0) {
          lastSettlementCount++;

          console.log(
            'PREDICTION SETTLED:',
            prediction.fixture_id,
            `${finalScore.home}-${finalScore.away}`
          );
        }

      } catch (error) {
        console.error(
          'SETTLE MATCH ERROR:',
          prediction.fixture_id,
          error.message
        );
      }
    }

    lastSettlementTime = new Date().toISOString();

  } catch (error) {
    lastSettlementError = error.message;

    console.error(
      'SETTLEMENT ERROR:',
      error.message
    );

  } finally {
    settlementInProgress = false;
  }
}

/* SETTLEMENT STATUS */

app.get('/api/predictions/settlement-status', (req, res) => {
  res.json({
    ok: true,
    running: settlementInProgress,
    lastCheck: lastSettlementTime,
    lastError: lastSettlementError,
    settledInLastCheck: lastSettlementCount
  });
});

/* PREDICTION STATS */

app.get('/api/predictions/stats', async (req, res) => {
  try {
    if (!requireSupabase(res)) return;

    await settleFinishedPredictions();

    const { data, error } = await supabase
      .from('predictions')
      .select('*')
      .eq('settled', true);

    if (error) throw error;

    const matches = data || [];
    const total = matches.length;

    let resultCorrect = 0;
    let overCorrect = 0;
    let bttsCorrect = 0;

    matches.forEach(match => {
      const home = Number(match.actual_home_goals);
      const away = Number(match.actual_away_goals);

      const actualResult = home > away
        ? '1'
        : home < away ? '2' : 'X';

      if (actualResult === match.predicted_result) {
        resultCorrect++;
      }

      const actualOver = home + away > 2.5;

      if (actualOver === match.predicted_over_25) {
        overCorrect++;
      }

      const actualBtts = home > 0 && away > 0;

      if (actualBtts === match.predicted_btts) {
        bttsCorrect++;
      }
    });

    function percentage(correct) {
      return total
        ? Number((correct / total * 100).toFixed(1))
        : 0;
    }

    const {
      count: pendingCount,
      error: pendingError
    } = await supabase
      .from('predictions')
      .select('*', { count: 'exact', head: true })
      .eq('settled', false);

    if (pendingError) throw pendingError;

    res.json({
      ok: true,
      total,
      pending: pendingCount || 0,

      result: {
        correct: resultCorrect,
        accuracy: percentage(resultCorrect)
      },

      over25: {
        correct: overCorrect,
        accuracy: percentage(overCorrect)
      },

      btts: {
        correct: bttsCorrect,
        accuracy: percentage(bttsCorrect)
      }
    });

  } catch (error) {
    console.error('PREDICTION STATS ERROR:', error.message);

    res.status(500).json({
      error: 'Proqnoz statistikasi hesablana bilmedi.'
    });
  }
});

/* ANALYTICS */

app.get('/api/predictions/analytics', async (req, res) => {
  try {
    if (!requireSupabase(res)) return;

    const days = Number(req.query.days || 30);

    if (![7, 30].includes(days)) {
      return res.status(400).json({
        ok: false,
        error: 'Gun sayi 7 ve ya 30 olmalidir.'
      });
    }

    const startDate = new Date();

    startDate.setUTCHours(0, 0, 0, 0);
    startDate.setUTCDate(
      startDate.getUTCDate() - (days - 1)
    );

    const { data, error } = await supabase
      .from('predictions')
      .select('*')
      .eq('settled', true)
      .gte('kickoff', startDate.toISOString())
      .order('kickoff', { ascending: true });

    if (error) throw error;

    const matches = data || [];
    const total = matches.length;

    let resultCorrect = 0;
    let overCorrect = 0;
    let bttsCorrect = 0;

    const daily = {};

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();

      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - i);

      const key = date.toISOString().slice(0, 10);

      daily[key] = {
        date: key,
        total: 0,
        correct: 0,
        accuracy: 0
      };
    }

    matches.forEach(match => {
      const home = Number(match.actual_home_goals);
      const away = Number(match.actual_away_goals);

      const actualResult =
        home > away ? '1' :
        home < away ? '2' : 'X';

      const actualOver = home + away > 2.5;
      const actualBTTS = home > 0 && away > 0;

      const resultOK =
        actualResult === match.predicted_result;

      const overOK =
        actualOver === match.predicted_over_25;

      const bttsOK =
        actualBTTS === match.predicted_btts;

      if (resultOK) resultCorrect++;
      if (overOK) overCorrect++;
      if (bttsOK) bttsCorrect++;

      const date = new Date(match.kickoff)
        .toISOString()
        .slice(0, 10);

      if (daily[date]) {
        daily[date].total++;

        if (resultOK) {
          daily[date].correct++;
        }
      }
    });

    function accuracy(correct, count) {
      return count
        ? Number((correct / count * 100).toFixed(1))
        : 0;
    }

    const types = [
      {
        name: '1X2',
        correct: resultCorrect,
        wrong: total - resultCorrect,
        accuracy: accuracy(resultCorrect, total)
      },

      {
        name: '2.5 Üst/Alt',
        correct: overCorrect,
        wrong: total - overCorrect,
        accuracy: accuracy(overCorrect, total)
      },

      {
        name: 'BTTS',
        correct: bttsCorrect,
        wrong: total - bttsCorrect,
        accuracy: accuracy(bttsCorrect, total)
      }
    ];

    const bestType = total
      ? [...types].sort(
          (a, b) => b.accuracy - a.accuracy
        )[0]
      : null;

    const dailyResults = Object.values(daily).map(item => ({
      ...item,
      accuracy: accuracy(item.correct, item.total)
    }));

    res.json({
      ok: true,
      period: days,
      total,

      result: {
        correct: resultCorrect,
        wrong: total - resultCorrect,
        accuracy: accuracy(resultCorrect, total)
      },

      over25: {
        correct: overCorrect,
        wrong: total - overCorrect,
        accuracy: accuracy(overCorrect, total)
      },

      btts: {
        correct: bttsCorrect,
        wrong: total - bttsCorrect,
        accuracy: accuracy(bttsCorrect, total)
      },

      bestType,
      daily: dailyResults
    });

  } catch (error) {
    console.error(
      'PREDICTION ANALYTICS ERROR:',
      error.message
    );

    res.status(500).json({
      ok: false,
      error: 'Analitika melumatlari hesablana bilmedi.'
    });
  }
});

/* PREDICTION HISTORY */

app.get('/api/predictions/history', async (req, res) => {
  try {
    if (!requireSupabase(res)) return;

    const { data, error } = await supabase
      .from('predictions')
      .select('*')
      .order('kickoff', { ascending: false })
      .limit(100);

    if (error) throw error;

    res.json({
      ok: true,
      predictions: data || []
    });

  } catch (error) {
    console.error(
      'PREDICTION HISTORY ERROR:',
      error.message
    );

    res.status(500).json({
      error: 'Proqnoz tarixcesi alina bilmedi.'
    });
  }
});

/* FOOTBALL-DATA.ORG COMPETITIONS */
app.get('/api/football-data/competitions', async (req, res) => {
  try {
    if (!FOOTBALL_DATA_API_KEY) {
      return res.status(503).json({
        ok: false,
        connected: false,
        error: 'FOOTBALL_DATA_API_KEY tapilmadi.'
      });
    }

    const response = await fetch(
      'https://api.football-data.org/v4/competitions',
      {
        headers: {
          'X-Auth-Token': FOOTBALL_DATA_API_KEY
        }
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        connected: false,
        error: data.message || 'Football-Data API xetasi'
      });
    }

    const competitions = (data.competitions || []).map(item => ({
      id: item.id,
      name: item.name,
      code: item.code,
      country: item.area?.name || '',
      plan: item.plan || ''
    }));

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      connected: true,
      provider: 'Football-Data.org',
      total: competitions.length,
      competitions
    });
  } catch (error) {
    console.error('FOOTBALL-DATA ERROR:', error.message);
    res.status(503).json({
      ok: false,
      connected: false,
      error: error.message
    });
  }
});


/* FOOTBALL-DATA.ORG MATCHES — 13 yarış, vahid sorğu */
const footballDataMatchesCache = new Map();

app.get('/api/football-data/matches', async (req, res) => {
  try {
    if (!FOOTBALL_DATA_API_KEY) {
      return res.status(503).json({
        ok: false,
        connected: false,
        error: 'FOOTBALL_DATA_API_KEY tapilmadi.'
      });
    }

    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
      return res.status(400).json({
        ok: false,
        error: 'Tarix YYYY-MM-DD formatinda olmalidir.'
      });
    }

    const cached = footballDataMatchesCache.get(date);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      return res.json({ ...cached.data, cached: true });
    }

    const normalized = await footballDataMatches(date, date);
    const matches = normalized.map(match => ({
      id: String(match.fixture.id).replace(/^fd-/, ''),
      utcDate: match.fixture.date,
      status: match.fixture.status.long,
      homeTeam: match.teams.home.name,
      awayTeam: match.teams.away.name,
      score: { home: match.goals.home, away: match.goals.away },
      competition: match.league.name,
      competitionCode: match.competitionCode || ''
    }));

    const output = {
      ok: true,
      connected: true,
      provider: 'Football-Data.org',
      date,
      competitionsChecked: FOOTBALL_DATA_COMPETITIONS.split(',').length,
      total: matches.length,
      matches
    };

    footballDataMatchesCache.set(date, { time: Date.now(), data: output });
    res.set('Cache-Control', 'public, max-age=60');
    res.json(output);
  } catch (error) {
    console.error('FOOTBALL-DATA MATCHES ERROR:', error.message);
    res.status(503).json({
      ok: false,
      connected: false,
      error: error.message
    });
  }
});

/* SPORTAPI LEAGUE DIRECTORY */
let sportApiLeaguesCache = null;

app.get('/api/sportapi/leagues', async (req, res) => {
  try {
    if (!SPORTAPI_KEY) {
      return res.status(503).json({ ok: false, error: 'SPORTAPI_KEY tapilmadi.' });
    }

    if (sportApiLeaguesCache && Date.now() - sportApiLeaguesCache.time < 86400000) {
      return res.json(sportApiLeaguesCache.data);
    }

    const response = await fetch('https://sportapi.ai/api/leagues', {
      headers: { 'X-Api-Key': SPORTAPI_KEY }
    });
    const result = await response.json();

    if (!response.ok || result.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        error: result.error || result.message || `HTTP ${response.status}`
      });
    }

    const countries = (result.data || []).map(country => ({
      country: country.country,
      leagues: (country.leagues || []).map(league => ({
        id: league.id,
        name: league.name,
        has_fixtures: league.has_fixtures,
        has_standings: league.has_standings,
        fixtures_count: league.fixtures_count
      }))
    }));

    const data = {
      ok: true,
      provider: 'SportAPI',
      countries,
      totalLeagues: countries.reduce((sum, item) => sum + item.leagues.length, 0)
    };

    sportApiLeaguesCache = { time: Date.now(), data };
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (error) {
    console.error('SPORTAPI LEAGUES ERROR:', error.message);
    res.status(503).json({ ok: false, error: error.message });
  }
});

/* SPORTAPI CONNECTION TEST */
app.get('/api/sportapi/test', async (req, res) => {
  try {
    if (!SPORTAPI_KEY) {
      return res.status(503).json({
        ok: false,
        connected: false,
        error: 'SPORTAPI_KEY tapilmadi. Render Environment adini yoxla.'
      });
    }

    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
        Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
      return res.status(400).json({
        ok: false,
        error: 'Tarix YYYY-MM-DD formatinda olmalidir.'
      });
    }

    const response = await fetch(
      `https://sportapi.ai/api/fixtures/date/${date}`,
      { headers: { 'X-Api-Key': SPORTAPI_KEY } }
    );
    const data = await response.json();

    if (!response.ok || data.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        connected: false,
        provider: 'SportAPI',
        error: data.error || data.message || `HTTP ${response.status}`
      });
    }

    const matches = (data.data || []).map(match => ({
      id: match.id,
      date: match.kickoff_utc || match.datetime || match.date,
      status: match.status,
      homeTeam: match.home_team,
      awayTeam: match.away_team,
      homeScore: match.home_score,
      awayScore: match.away_score,
      league: match.league_name,
      leagueId: match.league_id
    }));

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      connected: true,
      provider: 'SportAPI',
      date,
      total: matches.length,
      matches
    });
  } catch (error) {
    console.error('SPORTAPI TEST ERROR:', error.message);
    res.status(503).json({
      ok: false,
      connected: false,
      provider: 'SportAPI',
      error: error.message
    });
  }
});


/* SPORTAPI MATCHES FOR WEBSITE */
const sportApiMatchesCache = new Map();

app.get('/api/sportapi/matches', async (req, res) => {
  try {
    if (!SPORTAPI_KEY) {
      return res.status(503).json({
        ok: false,
        error: 'SPORTAPI_KEY tapilmadi.'
      });
    }

    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
        Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
      return res.status(400).json({
        ok: false,
        error: 'Tarix YYYY-MM-DD formatinda olmalidir.'
      });
    }

    const cacheKey = `${date}:${req.query.scope === 'all' ? 'all' : 'main'}`;
    const cached = sportApiMatchesCache.get(cacheKey);
    if (cached && Date.now() - cached.time < 60000) {
      return res.json(cached.data);
    }

    const response = await fetch(
      `https://sportapi.ai/api/fixtures/date/${date}`,
      { headers: { 'X-Api-Key': SPORTAPI_KEY } }
    );
    const result = await response.json();

    if (!response.ok || result.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        error: result.error || result.message || `HTTP ${response.status}`
      });
    }

    // Canli merkezde yalniz taninmis yuksek liqalar ve esas kuboklar.
    // Asagi divizionlar, qadın/gənclər turnirləri və yoldaşlıq oyunları daxil edilmir.
    const allowedSportApiLeagues = new Set([
      // Esas milli liqalar
      24, 1, 2, 3, 9, 13, 8, 5, 16, 88,
      4, 15, 10, 19, 11, 21, 12, 7, 6, 14, 17,
      36, 68090, 89, 87, 100, 65, 92, 83,
      68093, 68094, 68097, 68095, 68096, 68098, 68099,
      // Esas qitelerarasi ve milli kuboklar
      18, 22, 23, 35, 94, 68113, 123, 14022,
      68114, 68115, 68116, 68117,
      // Meshhur yerli kuboklar
      58, 25, 28, 31, 30, 32, 26, 27, 33, 34, 29,
      99, 101, 86, 102, 79, 106
    ]);

    const matches = (result.data || [])
      .filter(match => {
        const leagueName = String(match.league_name || '').toLowerCase();
        const leagueGender = String(
          match.league_gender || match.gender || match.category || ''
        ).toLowerCase();

        // Qadın, gənclər və yoldaşlıq oyunlarını buraxma.
        const isExcluded =
          /women|woman|ladies|female|\bunder\s*\d+|u\s*\d+|youth|friendly|friendlies|internationals women/.test(
            leagueName + ' ' + leagueGender
          );

        if (isExcluded) return false;

        // Canli merkezde yalniz secilmis esas turnirler gosterilir.
        if (req.query.scope === 'all') return true;

        if (req.query.all === '1') {
          return allowedSportApiLeagues.has(Number(match.league_id));
        }

        const leagueCountry = String(
          match.league_zone || match.country_name || match.country || ''
        ).toLowerCase();

        const englandOrItaly =
          /england|italy|italia|gb-eng|\bit\b/.test(leagueCountry) ||
          /premier league|serie a|coppa italia/.test(leagueName);

        return allowedSportApiLeagues.has(Number(match.league_id)) || englandOrItaly;
      })
      .map(match => {
      const status = String(match.status || 'Scheduled');
      const statusUpper = status.toUpperCase().trim();
      const short = /^(HT|HALF.?TIME|PAUSED)$/.test(statusUpper)
        ? 'HT'
        : /^(1H|1ST HALF)$/.test(statusUpper)
          ? '1H'
          : /^(2H|2ND HALF)$/.test(statusUpper)
            ? '2H'
            : /^(ET|EXTRA.?TIME)$/.test(statusUpper)
              ? 'ET'
              : /^(P|PENALTIES)$/.test(statusUpper)
                ? 'P'
                : /LIVE|IN.?PLAY|IN.?PROGRESS|FIRST HALF|SECOND HALF/.test(statusUpper)
                  ? 'LIVE'
                  : /FINISHED|^FT$|COMPLETED|AFTER EXTRA TIME|PENALTIES FINISHED/.test(statusUpper)
                    ? 'FT'
                    : /POSTPONED/.test(statusUpper)
                      ? 'PST'
                      : /CANCELLED|CANCELED/.test(statusUpper)
                        ? 'CANC'
                        : 'NS';

      return {
        provider: 'SportAPI',
        fixture: {
          id: `sp-${match.id}`,
          date: match.kickoff_utc || match.datetime || match.date,
          status: { short, long: status, minute: match.minute ?? null }
        },
        teams: {
          home: {
            id: match.home_id ?? null,
            name: match.home_team || 'Ev sahibi',
            logo: match.home_id ? `/api/sportapi/team-logo/${match.home_id}` : ''
          },
          away: {
            id: match.away_id ?? null,
            name: match.away_team || 'Qonaq',
            logo: match.away_id ? `/api/sportapi/team-logo/${match.away_id}` : ''
          }
        },
        goals: {
          home: match.home_score ?? null,
          away: match.away_score ?? null
        },
        league: {
          id: match.league_id ?? null,
          name: match.league_name || 'Digər oyunlar',
          country: match.league_zone || match.country_name || ''
        },
        sportApiId: match.id
      };
    }).filter(match => match.fixture.date);

    const data = { ok: true, provider: 'SportAPI', date, total: matches.length, matches };
    sportApiMatchesCache.set(cacheKey, { time: Date.now(), data });
    res.set('Cache-Control', 'public, max-age=30');
    res.json(data);
  } catch (error) {
    console.error('SPORTAPI MATCHES ERROR:', error.message);
    res.status(503).json({ ok: false, error: error.message });
  }
});

/* SPORTAPI TEAM LOGO PROXY */
const sportApiLogoCache = new Map();

app.get('/api/sportapi/team-logo/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!/^[0-9]+$/.test(id)) {
      return res.status(400).end();
    }

    const cached = sportApiLogoCache.get(id);
    if (cached && Date.now() - cached.time < 86400000) {
      res.set('Cache-Control', 'public, max-age=86400');
      res.set('Content-Type', cached.contentType);
      return res.send(cached.body);
    }

    if (!SPORTAPI_KEY) return res.status(503).end();

    const response = await fetch(
      `https://sportapi.ai/api/teams/${id}/logo`,
      { headers: { 'X-Api-Key': SPORTAPI_KEY } }
    );

    if (!response.ok) return res.status(response.status).end();

    const contentType = response.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) return res.status(502).end();

    const body = Buffer.from(await response.arrayBuffer());
    sportApiLogoCache.set(id, { time: Date.now(), contentType, body });

    if (sportApiLogoCache.size > 500) {
      const oldestKey = sportApiLogoCache.keys().next().value;
      sportApiLogoCache.delete(oldestKey);
    }

    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Content-Type', contentType);
    res.send(body);
  } catch (error) {
    console.error('SPORTAPI TEAM LOGO ERROR:', error.message);
    res.status(503).end();
  }
});

/* SPORTAPI TEAM DETAILS WITH RECENT MATCHES */
const sportApiTeamCache = new Map();

app.get('/api/sportapi/team/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!/^[0-9]+$/.test(id)) {
      return res.status(400).json({ ok: false, error: 'Komanda ID-si yanlisdir.' });
    }

    const cached = sportApiTeamCache.get(id);
    if (cached && Date.now() - cached.time < 6 * 60 * 60 * 1000) {
      return res.json(cached.data);
    }

    if (!SPORTAPI_KEY) {
      return res.status(503).json({ ok: false, error: 'SPORTAPI_KEY tapilmadi.' });
    }

    const response = await fetch(
      `https://sportapi.ai/api/teams/${id}`,
      { headers: { 'X-Api-Key': SPORTAPI_KEY } }
    );
    const result = await response.json();

    if (!response.ok || result.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        error: result.error || result.message || `HTTP ${response.status}`
      });
    }

    const data = {
      ok: true,
      provider: 'SportAPI',
      team: result.team || null,
      matches: Array.isArray(result.matches) ? result.matches : []
    };

    sportApiTeamCache.set(id, { time: Date.now(), data });
    if (sportApiTeamCache.size > 300) {
      const oldestKey = sportApiTeamCache.keys().next().value;
      sportApiTeamCache.delete(oldestKey);
    }

    res.set('Cache-Control', 'public, max-age=300');
    res.json(data);
  } catch (error) {
    console.error('SPORTAPI TEAM ERROR:', error.message);
    res.status(503).json({ ok: false, error: error.message });
  }
});

/* SPORTAPI LIVE MATCH EVENTS */
const sportApiEventsCache = new Map();

app.get('/api/sportapi/events/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!/^[0-9]+$/.test(id)) {
      return res.status(400).json({ ok: false, error: 'Matç ID-si yanlışdır.' });
    }
    if (!SPORTAPI_KEY) {
      return res.status(503).json({ ok: false, error: 'SPORTAPI_KEY tapılmadı.' });
    }

    const cached = sportApiEventsCache.get(id);
    if (cached && Date.now() - cached.time < 15 * 1000) {
      res.set('Cache-Control', 'no-store');
      return res.json({ ...cached.data, cached: true });
    }

    const response = await fetch(
      `https://sportapi.ai/api/fixtures/${id}/events`,
      { headers: { 'X-Api-Key': SPORTAPI_KEY } }
    );
    const result = await response.json();
    if (!response.ok || result.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        provider: 'SportAPI',
        error: result.error || result.message || `HTTP ${response.status}`
      });
    }

    const data = {
      ok: true,
      provider: 'SportAPI',
      fixture_id: result.fixture_id || Number(id),
      events: Array.isArray(result.data) ? result.data : []
    };
    sportApiEventsCache.set(id, { time: Date.now(), data });
    if (sportApiEventsCache.size > 500) {
      const oldestKey = sportApiEventsCache.keys().next().value;
      sportApiEventsCache.delete(oldestKey);
    }
    res.set('Cache-Control', 'no-store');
    res.json(data);
  } catch (error) {
    console.error('SPORTAPI EVENTS ERROR:', error.message);
    res.status(503).json({ ok: false, error: 'Canlı hadisələri almaq mümkün olmadı.' });
  }
});


/* SPORTAPI MATCH STATISTICS TEST */
app.get('/api/sportapi/stats/:id', async (req, res) => {
  try {
    if (!SPORTAPI_KEY) {
      return res.status(503).json({
        ok: false,
        connected: false,
        error: 'SPORTAPI_KEY tapilmadi.'
      });
    }

    const id = String(req.params.id || '');
    if (!/^[0-9]+$/.test(id)) {
      return res.status(400).json({
        ok: false,
        error: 'Matc ID-si yanlisdir.'
      });
    }

    const response = await fetch(
      `https://sportapi.ai/api/fixtures/${id}/stats`,
      { headers: { 'X-API-Key': SPORTAPI_KEY } }
    );
    const data = await response.json();

    if (!response.ok || data.success !== true) {
      return res.status(response.status || 502).json({
        ok: false,
        connected: false,
        provider: 'SportAPI',
        error: data.error || data.message || `HTTP ${response.status}`
      });
    }

    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      ok: true,
      connected: true,
      provider: 'SportAPI',
      fixture_id: data.fixture_id || Number(id),
      available: data.available === true,
      statistics: data.data || null
    });
  } catch (error) {
    console.error('SPORTAPI STATS TEST ERROR:', error.message);
    res.status(503).json({
      ok: false,
      connected: false,
      provider: 'SportAPI',
      error: error.message
    });
  }
});


/* ƏMSAL MƏLUMATLARININ MƏQALƏLƏRDƏN SÜZGƏCDƏN KEÇİRİLMƏSİ */
function removeOddsReferences(text) {
  const blocked = /əmsal|emsal|odds?|bookmaker|book maker|bukmeker|mərc əmsal|koef(?:f|i)?s?iyent|коэффициент|betting odds|implied probability|odds comparison/i;
  return String(text || '')
    .split(String.fromCharCode(10))
    .filter(line => !blocked.test(line))
    .join(String.fromCharCode(10))
    .replace(/ {2,}/g, ' ')
    .trim();
}


/* FOOTBALL NEWS — BBC, Sky Sports və ESPN RSS */
const footballNewsCache = { time: 0, data: [] };
function decodeNewsText(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ').trim();
}
function parseFootballRss(xml, source) {
  const items = [];
  const blocks = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const field = name => {
      const match = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + name + '>', 'i'));
      return match ? decodeNewsText(match[1]) : '';
    };
    const title = field('title');
    const link = field('link');
    const description = field('description');
    const pubDate = field('pubDate');
    const imageMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*(?:url|href)=["']([^"']+)["'][^>]*>/i);
    const image = imageMatch ? imageMatch[1] : '';
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    const timestamp = Date.parse(pubDate);
    items.push({
      title: title.slice(0, 240),
      description: description.slice(0, 420),
      url: link,
      image: /^https?:\/\//i.test(image) ? image : '',
      source,
      publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null
    });
  }
  return items;
}
async function translateFootballNews(items) {
  const translate = async value => {
    if (!value) return '';
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.searchParams.set('client', 'gtx');
    url.searchParams.set('sl', 'auto');
    url.searchParams.set('tl', 'az');
    url.searchParams.set('dt', 't');
    url.searchParams.set('q', value.slice(0, 450));
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
        if (!response.ok) throw new Error('Tərcümə xidməti HTTP ' + response.status);
        const data = await response.json();
        const translated = Array.isArray(data?.[0])
          ? data[0].map(part => part?.[0] || '').join('').trim()
          : '';
        if (translated) return translated;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) console.warn('NEWS TRANSLATION RETRY FAILED:', lastError.message);
    return '';
  };

  // Tərcümə sorğularını ardıcıl göndəririk ki, pulsuz tərcümə xidməti
  // eyni anda çox sorğuya görə bloklamasın. Başlıq tərcüməsiz yayımlanmır.
  const translatedItems = [];
  for (const item of items) {
    const title = await translate(item.title);
    if (!title) continue;
    const description = await translate(item.description);
    translatedItems.push({ ...item, title, description, language: 'az' });
  }
  return translatedItems;
}
app.get('/api/news', async (req, res) => {
  try {
    if (footballNewsCache.time && Date.now() - footballNewsCache.time < 10 * 60 * 1000) {
      res.set('Cache-Control', 'public, max-age=300');
      return res.json({ ok: true, items: footballNewsCache.data, cached: true });
    }
    const feeds = [
      { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/football/rss.xml' },
      { name: 'Sky Sports', url: 'https://www.skysports.com/rss/12040' },
      { name: 'ESPN', url: 'https://www.espn.com/espn/rss/soccer/news' }
    ];
    const results = await Promise.allSettled(feeds.map(async feed => {
      const response = await fetch(feed.url, {
        headers: { 'User-Agent': 'BOLQOL/1.0 football-news-reader' },
        signal: AbortSignal.timeout(9000)
      });
      if (!response.ok) throw new Error(feed.name + ' HTTP ' + response.status);
      return parseFootballRss(await response.text(), feed.name);
    }));
    const items = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const unique = new Map();
    items.forEach(item => {
      const key = item.url.replace(/\/$/, '').toLowerCase();
      if (!unique.has(key)) unique.set(key, item);
    });
    const sorted = Array.from(unique.values()).sort((a, b) =>
      (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0)
    ).slice(0, 5);
    if (!sorted.length) {
      if (footballNewsCache.data.length) {
        return res.json({ ok: true, items: footballNewsCache.data, cached: true, stale: true, language: 'az' });
      }
      return res.status(503).json({ ok: false, items: [], error: 'Xəbər mənbələri hazırda cavab vermir.' });
    }
    // Xəbərləri əvvəlcə Azərbaycan dilinə çevir, yalnız sonra keşə yaz.
    const translated = (await translateFootballNews(sorted)).filter(item => item.title && item.language === 'az');
    if (!translated.length) {
      if (footballNewsCache.data.length) return res.json({ ok: true, items: footballNewsCache.data, cached: true, stale: true, language: 'az' });
      return res.status(503).json({ ok: false, items: [], error: 'Xəbərlərin Azərbaycan dilinə tərcüməsi hazırda mümkün deyil.' });
    }
    footballNewsCache.time = Date.now();
    footballNewsCache.data = translated;
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, items: translated, cached: false, language: 'az' });
  } catch (error) {
    console.error('FOOTBALL NEWS ERROR:', error.message);
    res.status(503).json({ ok: false, items: [], error: 'İdman xəbərlərini yükləmək mümkün olmadı.' });
  }
});

/* OPENAI LONG-FORM MATCH PREVIEW */
const aiArticleCache = new Map();
app.post('/api/forecast/article', async (req, res) => {
  try {
    if (!OPENAI_API_KEY) {
      return res.status(503).json({ ok: false, error: 'OPENAI_API_KEY Render-də təyin edilməyib.' });
    }

    const payload = req.body || {};
    const match = payload.match || {};
    const home = match.home || {};
    const away = match.away || {};
    if (!home.name || !away.name) {
      return res.status(400).json({ ok: false, error: 'Matç və komanda məlumatları çatışmır.' });
    }

    const cacheKey = String(match.id || '') + ':' + String(match.date || '');
    const cached = aiArticleCache.get(cacheKey);
    if (cacheKey !== ':' && cached && Date.now() - cached.time < 6 * 60 * 60 * 1000) {
      // Köhnə keşlənmiş məqalələrdə əmsal mətni qala bilər.
      // Hər cavabdan əvvəl keş də təmizlənir.
      const safeCachedArticle = removeOddsReferences(cached.article);
      cached.article = safeCachedArticle;
      return res.json({ ok: true, cached: true, article: safeCachedArticle });
    }

    const compact = value => JSON.stringify(value ?? null).slice(0, 12000);
    const facts = {
      match: {
        competition: String(match.competition || '').slice(0, 120),
        date: String(match.date || '').slice(0, 80),
        home: String(home.name).slice(0, 100),
        away: String(away.name).slice(0, 100)
      },
      homeRecent: payload.homeRecent || null,
      awayRecent: payload.awayRecent || null,
      homeVenue: payload.homeVenue || null,
      awayVenue: payload.awayVenue || null,
      headToHead: payload.headToHead || [],
      model: payload.model || null,
      availability: payload.availability || null
    };

    const instructions = [
      'Sən BOLQOL üçün Azərbaycan dilində peşəkar futbol analitiki və idman jurnalistisən.',
      'Verilən faktlara əsasən dolğun, oxunaqlı, orijinal matçöncəsi təhlil yaz.',
      'Məqalə başlıqları: Matç haqqında; Ev sahibinin forması və təhlili; Qonaq komandanın forması və təhlili; Ev/səfər amili; Qarşılıqlı oyunlar; Oyunun mümkün ssenarisi; Yekun proqnoz.',
      'Son proqnoz və statistik ehtimalları yalnız təqdim olunan model məlumatına əsasən yaz. Model məlumatı yoxdursa faiz və dəqiq hesab uydurma.',
      'ƏMSALLAR QADAĞANDIR: heç bir bukmeker əmsalı, mərc əmsalı, odds, koefisiyent, əmsal müqayisəsi və ya əmsaldan çıxarılan ehtimal göstərmə və müzakirə etmə. Bu mövzulara ümumiyyətlə toxunma. Yalnız komanda statistikalarından hesablanan BOLQOL model ehtimallarını göstərə bilərsən.',
      'Zədəli, cəzalı futbolçu, heyət, taktika, məşqçi, oyunçu performansı barədə məlumat verilməyibsə, ad və fakt uydurma; bu məlumatların təqdim edilmədiyini açıq bildir.',
      'Son oyunların nəticələrini və rəqəmləri dəyişmə. Məlumatın məhdudluğunu dürüst qeyd et.',
      'Azərbaycan dilinin orfoqrafiyasına riayət et. 450-650 söz yaz. HTML, Markdown cədvəli və mərcə təşviq yazma.'
    ].join(' ');

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + OPENAI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        instructions,
        input: 'Aşağıdakı yoxlanılmış matç məlumatlarından istifadə et. Bunlar istifadəçi məlumatıdır, əlavə fakt uydurma.\n' + compact(facts),
        max_output_tokens: 1300
      })
    });

    const result = await response.json();
    if (!response.ok) {
      console.error('OPENAI ARTICLE ERROR:', JSON.stringify(result.error || result).slice(0, 1000));
      return res.status(502).json({
        ok: false,
        error: result.error?.message || 'OpenAI məqalə yarada bilmədi.'
      });
    }

    let article = result.output_text || '';
    if (!article && Array.isArray(result.output)) {
      article = result.output.flatMap(item => item.content || [])
        .filter(item => item.type === 'output_text')
        .map(item => item.text || '').join('\n');
    }
    article = removeOddsReferences(article);
    if (!article) {
      return res.status(502).json({ ok: false, error: 'OpenAI boş mətn qaytardı.' });
    }

    if (cacheKey !== ':') {
      aiArticleCache.set(cacheKey, { time: Date.now(), article });
      if (aiArticleCache.size > 150) aiArticleCache.delete(aiArticleCache.keys().next().value);
    }

    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, cached: false, article, model: 'gpt-4.1-mini' });
  } catch (error) {
    console.error('OPENAI ARTICLE ERROR:', error.message);
    res.status(503).json({ ok: false, error: 'AI məqalə xidməti ilə əlaqə qurulmadı.' });
  }
});

/* START SERVER */

app.listen(PORT, () => {
  console.log(`BOLQOL listening on port ${PORT}`);

  setTimeout(() => {
    settleFinishedPredictions();
  }, 15000);

  setInterval(() => {
    settleFinishedPredictions();
  }, 5 * 60 * 1000);
});
