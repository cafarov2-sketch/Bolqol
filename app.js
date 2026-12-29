const API_BASE_URL = 'https://bolqol.onrender.com';
const apiUrl = path => new URL(path, API_BASE_URL).toString();

const themeToggle = document.getElementById('theme-toggle');
function setBolqolTheme(theme) {
  const dark = theme === 'dark';
  document.body.classList.toggle('theme-dark', dark);
  if (themeToggle) {
    themeToggle.textContent = dark ? '☀️ Açıq rejim' : '🌙 Tünd rejim';
    themeToggle.setAttribute('aria-label', dark ? 'Açıq rəng rejiminə keç' : 'Tünd rəng rejiminə keç');
    themeToggle.setAttribute('aria-pressed', String(dark));
  }
}
let initialTheme = 'light';
try { initialTheme = localStorage.getItem('bolqol-theme') === 'dark' ? 'dark' : 'light'; } catch (_) {}
setBolqolTheme(initialTheme);
themeToggle?.addEventListener('click', () => {
  const nextTheme = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
  setBolqolTheme(nextTheme);
  try { localStorage.setItem('bolqol-theme', nextTheme); } catch (_) {}
});
const matchesBox = document.getElementById('matches');
const statusBox = document.getElementById('status');
const refreshButton = document.getElementById('refresh');
const todayButton = document.getElementById('today');
const tomorrowButton = document.getElementById('tomorrow');
const liveNavButton = document.getElementById('live-nav-button');
const liveNavCount = document.getElementById('live-nav-count');
const liveGamesPanel = document.getElementById('live-games-panel');
let selectedDate = getDate(0);
let showingDetails = false;
let refreshTimer = null;
let requestNumber = 0;

const savedPredictionRequests = new Set();
const matchesById = new Map();
const homePredictionCache = new Map();
let upcomingKeyMatchesCache = { time: 0, from: '', to: '', matches: [] };

function getDate(offset = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baku', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const d = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + offset, 12));
  return [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0')].join('-');
}

function esc(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[c]);
}

// İctimai proqnoz mətnlərində bukmeker/mərc əmsalı mövzusu göstərilmir.
const BOLQOL_BLOCKED_TEXT = /əmsal|emsal|odds?|bookmaker|book maker|bukmeker|mərc|koef(?:f|i)?s?iyent|коэффициент|betting odds|implied probability/i;
function cleanPublicAnalysisText(value) {
  return String(value ?? '')
    .split(/(?<=[.!?])\s+|\r?\n/)
    .filter(part => !BOLQOL_BLOCKED_TEXT.test(part))
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Son müdafiə: fərqli API/keş mənbələrindən gələn əmsal sətirlərini DOM-a çıxmağa qoyma.
const BOLQOL_ODDS_BLOCK_SELECTORS = 'p, li, .analysis-line, .prediction-explanation, .key-prediction-explanation, .bolqol-match-story, .forecast-editorial-copy, .forecast-article-section';
function purgeOddsText(root = document) {
  root.querySelectorAll?.(BOLQOL_ODDS_BLOCK_SELECTORS).forEach(node => {
    if (BOLQOL_BLOCKED_TEXT.test(node.textContent || '')) node.remove();
  });
  // Bəzi proqnoz mətnləri p/li deyil, adi div/span və ya birbaşa text node kimi gəlir.
  // Belə hallarda yalnız əmsal olan mətn node-u silinir, kartın qalan hissəsi saxlanılır.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const remove = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (BOLQOL_BLOCKED_TEXT.test(node.nodeValue || '')) remove.push(node);
  }
  remove.forEach(node => node.remove());
}
if (!window.__bolqolOddsGuard) {
  window.__bolqolOddsGuard = true;
  const startOddsGuard = () => {
    purgeOddsText();
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'characterData') {
          const node = record.target.parentElement;
          if (node && BOLQOL_BLOCKED_TEXT.test(node.textContent || '')) {
            const block = node.closest(BOLQOL_ODDS_BLOCK_SELECTORS);
            if (block) block.remove();
          }
        }
        record.addedNodes?.forEach(node => {
          if (node.nodeType === 3) {
            const parent = node.parentElement;
            if (parent && BOLQOL_BLOCKED_TEXT.test(parent.textContent || '')) {
              const block = parent.closest(BOLQOL_ODDS_BLOCK_SELECTORS);
              if (block) block.remove();
            }
            return;
          }
          if (node.nodeType !== 1) return;
          if (node.matches?.(BOLQOL_ODDS_BLOCK_SELECTORS) && BOLQOL_BLOCKED_TEXT.test(node.textContent || '')) node.remove();
          else purgeOddsText(node);
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startOddsGuard, { once: true });
  else startOddsGuard();
}

function teamHTML(team, side = '') {
  team = team || {};
  const name = team.name || 'Naməlum';
  const logo = team.logo || '';

  return `
    <div class="team ${side ? side + '-team' : ''}">
      ${logo
        ? `<img class="team-logo" src="${esc(logo)}" alt="" onerror="this.style.display='none'">`
        : ''}
      <span>${esc(name)}</span>
    </div>
  `;
}

function getStatus(match) {
  const s = match.fixture?.status || {};
  const short = String(s.short || '').toUpperCase();

  if (['LIVE', '1H', '2H', 'HT', 'ET', 'P', 'BT'].includes(short)) {
    return `🔴 CANLI ${s.minute ? s.minute + "'" : ''}`;
  }

  if (['FT', 'AET', 'PEN'].includes(short)) return 'Bitib';
  if (s.long && short !== 'NS') return esc(s.long);

  const date = match.fixture?.date;
  if (date) {
    return new Date(date).toLocaleTimeString('az-AZ', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Baku'
    });
  }

  return 'Başlamayıb';
}

function isLive(match) {
  const status = match.fixture?.status || {};
  const short = String(status.short || '').trim().toUpperCase();
  const long = String(status.long || '').trim().toLowerCase();
  const liveCodes = ['LIVE', '1H', '2H', 'HT', 'ET', 'P', 'BT', 'INPLAY', 'IN_PLAY'];

  if (liveCodes.includes(short)) return true;

  // Müxtəlif provayderlərin canlı oyun üçün istifadə etdiyi status adları.
  const liveWords = /live|in[ -]?play|progress|first half|1st half|second half|2nd half|half[ -]?time|extra[ -]?time|penalt|break time|overtime/i;
  return liveWords.test(short) || liveWords.test(long);
}

function isFinished(match) {
  const s = String(match.fixture?.status?.short || '').toUpperCase();
  return ['FT', 'AET', 'PEN'].includes(s);
}

/* ANA SƏHİFƏ MATÇ KARTI */

function getMatchTime(match) {
  if (isLive(match)) {
    const minute = match.fixture?.status?.minute;
    const short = String(match.fixture?.status?.short || '').toUpperCase();
    const label = short === 'HT' || short === 'BT' ? 'FASİL' : 'CANLI';
    return `<span class="match-time-live">${label}</span><small>${minute != null ? esc(minute) + "'" : '•'}</small>`;
  }
  if (isFinished(match)) return '<span class="match-time-finished">BİTİB</span>';
  const short = String(match.fixture?.status?.short || '').toUpperCase();
  if (['PST', 'POSTPONED'].includes(short)) return '<span class="match-time-delayed">TƏXİRƏ SALINIB</span>';
  if (['CANC', 'CANCELLED', 'ABD', 'AWD', 'WO'].includes(short)) return '<span class="match-time-delayed">LƏĞV EDİLİB</span>';
  const date = match.fixture?.date;
  if (!date) return '<span>--:--</span>';
  return new Date(date).toLocaleTimeString('az-AZ', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku'
  });
}

/* FUTBOL24 ÜSLUBUNDA YIĞCAM OYUN SƏTRİ */
function renderMatch(match) {
  const home = match.teams?.home || {};
  const away = match.teams?.away || {};
  const goals = match.goals || {};
  const id = match.fixture?.id;
  const isFootballData = match.provider === 'Football-Data.org';
  const isSportAPI = match.provider === 'SportAPI';
  const live = isLive(match);
  const finished = isFinished(match);
  const showPrediction = !isFootballData && !isSportAPI && !live && !finished;

  return `
    <div class="match ${live ? 'match-live' : ''}" data-match-id="${esc(id)}" style="cursor:pointer">
      <div class="match-time">${getMatchTime(match)}</div>
      ${teamHTML(home, 'home')}
      <div class="score">${goals.home ?? '-'} : ${goals.away ?? '-'}</div>
      ${teamHTML(away, 'away')}
      ${showPrediction ? `
        <div id="home-prediction-${esc(id)}" style="grid-column:1/-1;margin-top:8px;padding:11px 13px;border:1px solid #dce4ee;border-radius:9px;background:#f8fafc;cursor:pointer">
          <div style="font-weight:700;margin-bottom:6px">🧠 BOLQOL — İzahlı proqnoz</div>
          <div style="font-size:13px;color:#64748b">Proqnoz hesablanır...</div>
        </div>
      ` : ''}
      <div class="meta match-row-footer" style="grid-column:1/-1;text-align:center">
        ${isFootballData ? 'Football-Data.org · Ətraflı statistika mövcud deyil' : isSportAPI ? 'SportAPI · Matç statistikası ›' : 'Matç statistikası ›'}
      </div>
    </div>
  `;
}

/* GÜNÜN ƏSAS OYUNLARI — əsas liqalar və mövcud statistik məlumat əsasında */
const keyMatchesGrid = document.getElementById('key-matches-grid');
const keyMatchesDate = document.getElementById('key-matches-date');

function getKeyLeagueCountry(match) {
  const league = String(match.league?.name || '').toLocaleLowerCase('en');
  const country = String(match.league?.country || '').toLocaleLowerCase('en');
  if (/premier league/.test(league) && /england|english|united kingdom|uk/.test(country)) return 'england';
  if (/la liga|primera division/.test(league) && /spain|spanish/.test(country)) return 'spain';
  if (/serie a/.test(league) && /italy|italian/.test(country)) return 'italy';
  if (/primeira liga|liga portugal|portuguese league/.test(league) && /portugal|portuguese/.test(country)) return 'portugal';
  if (/super lig|süper lig|turkish super/.test(league) && /turkey|türkiye|turkish/.test(country)) return 'turkey';
  if (/bundesliga/.test(league) && /germany|german/.test(country)) return 'germany';
  if (/ligue 1/.test(league) && /france|french/.test(country)) return 'france';

  // Bəzi mənbələr ölkə adını boş və ya fərqli formatda qaytarır;
  // bu halda tanınan liqa adını əsas götür.
  if (/^premier league$/i.test(league)) return 'england';
  if (/^la liga$|^primera division$/i.test(league)) return 'spain';
  if (/^serie a$/i.test(league)) return 'italy';
  if (/^primeira liga$|^liga portugal$|^portuguese league$/i.test(league)) return 'portugal';
  if (/^super lig$|^süper lig$|^turkish super league$/i.test(league)) return 'turkey';
  if (/^bundesliga$/i.test(league)) return 'germany';
  if (/^ligue 1$/i.test(league)) return 'france';
  return '';
}

function getKeyLeaguePriority(match) {
  const priorities = {
    england: 100,
    spain: 99,
    italy: 98,
    portugal: 97,
    turkey: 96,
    germany: 95,
    france: 94
  };
  const country = getKeyLeagueCountry(match);
  return country ? priorities[country] : -1000;
}

function renderKeyMatchPrediction(data, match = {}) {
  if (!data?.prediction) {
    const rawStats = Array.isArray(match.statistics) ? match.statistics : [];
    const labels = {
      possession: 'Topa sahibolma', ball_possession: 'Topa sahibolma',
      shots: 'Zərbələr', total_shots: 'Ümumi zərbələr',
      shots_on_target: 'Qapıya dəqiq zərbələr', corners: 'Künc zərbələri',
      yellow_cards: 'Sarı vərəqələr', red_cards: 'Qırmızı vərəqələr',
      fouls: 'Qayda pozuntuları', offsides: 'Ofsaydlar'
    };
    const statsHTML = rawStats
      .map(item => {
        const rawName = String(item.type?.name || item.type || item.name || '').toLowerCase().replace(/[\\s-]+/g, '_');
        const label = labels[rawName] || item.type?.name || item.name;
        const value = item.data?.value ?? item.value ?? item.total;
        return label && value != null && value !== '' ? { label, value } : null;
      })
      .filter(Boolean)
      .slice(0, 3)
      .map(item => `<div class="bolqol-stat-line"><span>${esc(item.label)}</span><b>${esc(item.value)}</b></div>`)
      .join('');
    const homeName = String(match.teams?.home?.name || 'Ev sahibi');
    const awayName = String(match.teams?.away?.name || 'Qonaq');
    const leagueName = String(match.league?.name || 'Bu qarşılaşma');
    const live = isLive(match);
    const finished = isFinished(match);
    const score = match.goals || {};
    const shortFallback = finished
      ? `${homeName} – ${awayName} görüşü ${score.home ?? '-'}:${score.away ?? '-'} hesabı ilə başa çatıb. Əlavə statistika olmadan üstünlük dərəcəsini qiymətləndirmək düzgün olmaz.`
      : live
        ? `${homeName} – ${awayName} görüşü davam edir. Hazırkı hesab ${score.home ?? 0}:${score.away ?? 0}-dır; yekun qiymətləndirmə üçün oyun statistikası izlənilir.`
        : `${leagueName}: ${homeName} ev sahibi, ${awayName} qonaq komandadır. Son forma və meydan statistikası tam olmadığı üçün etibarlı faiz proqnozu göstərilmir.`;
    return `
      <div class="bolqol-analysis bolqol-analysis-unavailable">
        <div class="bolqol-analysis-top">
          <span class="bolqol-analysis-kicker">BOLQOL QISA TƏHLİL</span>
        </div>
        <div class="bolqol-about-content">
          ${statsHTML ? '<div class="bolqol-stat-list">' + statsHTML + '</div>' : ''}
          <p class="key-prediction-explanation bolqol-match-story">${esc(shortFallback)}</p>
        </div>
      </div>
    `;
  }

  const p = data.prediction;
  const outcomes = [
    { key: 'home', label: '1', name: match.teams?.home?.name || 'Ev sahibi', value: Number(p.home) || 0 },
    { key: 'draw', label: 'X', name: 'Heç-heçə', value: Number(p.draw) || 0 },
    { key: 'away', label: '2', name: match.teams?.away?.name || 'Qonaq', value: Number(p.away) || 0 }
  ].sort((a, b) => b.value - a.value);
  const best = outcomes[0];
  const explanation = cleanPublicAnalysisText(data.explanation || 'Proqnoz mövcud komanda statistikaları əsasında hesablanıb.') || 'Proqnoz mövcud komanda statistikaları əsasında hesablanıb.';
  const shortExplanation = explanation.length > 320
    ? explanation.slice(0, 317).replace(/\\s+\\S*$/, '') + '…'
    : explanation;
  const coverage = p.sourceCoverage || {};
  const availableSources = [coverage.form, coverage.homeAway, coverage.h2h].filter(Boolean).length;
  const coverageText = availableSources
    ? 'Statistik əhatə: ' + availableSources + '/3 mənbə'
    : 'Statistik mənbələrin əhatəsi təsdiqlənməyib';

  return `
    <div class="bolqol-analysis">
      <div class="bolqol-analysis-top">
        <span class="bolqol-analysis-kicker">BOLQOL QISA TƏHLİL</span>
        <span class="bolqol-analysis-choice">${esc(best.label)} <small>${best.value}%</small></span>
      </div>
      <div class="bolqol-about-content">
        <div class="key-card-prediction-meta">
          <span>Hesab: <b>${esc(p.bestScore ?? '—')}</b></span>
          <span>ÜST 2.5: <b>${Number(p.over25) || 0}%</b></span>
          <span>BTTS: <b>${Number(p.bttsYes) || 0}%</b></span>
        </div>
        <p class="key-prediction-explanation bolqol-match-story">${esc(shortExplanation)}</p>
        <small class="bolqol-prediction-coverage">${esc(coverageText)}</small>
      </div>
    </div>
  `;
}

function renderPredictionIntoBox(box, data) {
  if (box.classList.contains('key-match-prediction')) {
    box.innerHTML = renderKeyMatchPrediction(data, box._bolqolMatch || {});
  } else {
    box.innerHTML = `
      <div style="font-weight:700;margin-bottom:8px">🧠 BOLQOL — İzahlı proqnoz</div>
      ${renderHomePrediction(data)}
    `;
  }
}

function renderKeyMatches(matches) {
  if (!keyMatchesGrid) return;
  if (keyMatchesDate) {
    keyMatchesDate.textContent = 'Yaxın 14 günün oyunları';
  }

  const teamKey = value => String(value || '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLocaleLowerCase('en')
    .replace(/\\b(fc|afc|cf|sc|club|football club)\\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\\s+/g, ' ');

  const eligible = (Array.isArray(matches) ? matches : [])
    .filter(match => {
      const status = String(match.fixture?.status?.short || '').toUpperCase();
      return !['PST', 'POSTPONED', 'CANC', 'CANCELLED', 'ABD', 'AWD', 'WO'].includes(status) &&
        getKeyLeaguePriority(match) > 0;
    })
    .sort((a, b) => {
      const score = match => {
        const status = isLive(match) ? 45 : isFinished(match) ? -12 : 15;
        const provider = match.provider === 'SportAPI' || match.provider === 'Football-Data.org' ? -5 : 0;
        return getKeyLeaguePriority(match) + status + provider;
      };
      const priorityDiff = score(b) - score(a);
      if (priorityDiff) return priorityDiff;
      return new Date(a.fixture?.date || 0) - new Date(b.fixture?.date || 0);
    })
    // Eyni komandaların müxtəlif mənbələrdən gələn təkrar matçlarını sil.
    .filter((match, index, list) => {
      const home = teamKey(match.teams?.home?.name);
      const away = teamKey(match.teams?.away?.name);
      const date = String(match.fixture?.date || '').slice(0, 10);
      if (!home || !away || !date) return true;
      return !list.slice(0, index).some(previous => {
        const previousDate = String(previous.fixture?.date || '').slice(0, 10);
        const sameTeams =
          (teamKey(previous.teams?.home?.name) === home && teamKey(previous.teams?.away?.name) === away) ||
          (teamKey(previous.teams?.home?.name) === away && teamKey(previous.teams?.away?.name) === home);
        return sameTeams && previousDate === date;
      });
    });

  // Əvvəlcə yeddi ölkənin hər birindən ən yaxşı matçı yerləşdir,
  // sonra səkkiz yeri həmin liqaların növbəti əsas oyunları ilə tamamla.
  const countryOrder = ['england', 'spain', 'italy', 'portugal', 'turkey', 'germany', 'france'];
  const selected = countryOrder
    .map(country => eligible.find(match => getKeyLeagueCountry(match) === country))
    .filter(Boolean);
  const selectedIds = new Set(selected.map(match => String(match.fixture?.id)));
  const candidates = [
    ...selected,
    ...eligible.filter(match => !selectedIds.has(String(match.fixture?.id)))
  ].slice(0, 8);

  if (!candidates.length) {
    keyMatchesGrid.innerHTML = '<div class="key-matches-empty">Bu tarix üçün əsas oyun seçimi mövcud deyil.</div>';
    return;
  }

  keyMatchesGrid.innerHTML = candidates.map(match => {
    const home = match.teams?.home || {};
    // Əsas oyun kartından açılan təhlil üçün tam matç obyektini saxla.
    if (match.fixture?.id != null) matchesById.set(String(match.fixture.id), match);
    const away = match.teams?.away || {};
    const fixtureId = match.fixture?.id;
    const live = isLive(match);
    const finished = isFinished(match);
    const canPredict = !finished &&
      match.provider !== 'Football-Data.org' && home.id && away.id && fixtureId;
    const league = [match.league?.country, match.league?.name].filter(Boolean).join(' · ');
    const score = match.goals || {};
    const stateLabel = live
      ? (match.fixture?.status?.minute != null ? 'CANLI · ' + match.fixture.status.minute + "'" : 'CANLI')
      : finished ? 'YEKUN' : getMatchTime(match).replace(/<[^>]*>/g, '');
    const homeLogo = home.logo ? '<img src="' + esc(home.logo) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '<span class="key-team-placeholder">⚽</span>';
    const awayLogo = away.logo ? '<img src="' + esc(away.logo) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '<span class="key-team-placeholder">⚽</span>';
    return `
      <article class="key-match-card tone-${candidates.indexOf(match) % 8} ${live ? 'is-live' : ''}" data-key-match-id="${esc(fixtureId)}">
        <div class="key-match-card-head">
          <span class="key-match-league">${esc(league || 'Futbol')}</span>
          <span class="key-match-time">${esc(stateLabel)}</span>
        </div>
        <div class="key-match-teams">
          <div class="key-match-team">${homeLogo}<b>${esc(home.name || 'Ev sahibi')}</b></div>
          <div class="key-match-score">${live || finished ? esc((score.home ?? '-') + ' : ' + (score.away ?? '-')) : 'VS'}</div>
          <div class="key-match-team away">${awayLogo}<b>${esc(away.name || 'Qonaq')}</b></div>
        </div>
        <div class="key-match-analysis-title">🧠 BOLQOL STATİSTİK TƏHLİLİ</div>
        ${canPredict
          ? '<div id="key-prediction-' + esc(fixtureId) + '" class="key-match-prediction" aria-live="polite">' + renderKeyMatchPrediction(null, match) + '<div class="key-prediction-loading" role="status">Statistik proqnoz hesablanır…</div></div>'
          : '<div id="key-prediction-' + esc(fixtureId) + '" class="key-match-prediction">' +
            renderKeyMatchPrediction(null, match) + '</div>'}
        <button class="key-match-open" type="button" data-open-key-match="${esc(fixtureId)}">Oyunun təhlilinə bax <span>→</span></button>
      </article>
    `;
  }).join('');
}

if (keyMatchesGrid) {
  keyMatchesGrid.addEventListener('click', event => {
    const analysisToggle = event.target.closest('[data-toggle-analysis]');
    if (analysisToggle) {
      const card = analysisToggle.closest('.key-match-card');
      const expanded = card?.classList.toggle('analysis-expanded') || false;
      analysisToggle.setAttribute('aria-expanded', String(expanded));
      analysisToggle.innerHTML = expanded
        ? 'Qısa göstər <span>−</span>'
        : 'Ətraflı təhlil <span>＋</span>';
      return;
    }

    const button = event.target.closest('[data-open-key-match]');
    if (!button) return;
    const id = button.dataset.openKeyMatch;
    // Ümumi proqnoz siyahısına deyil, seçilmiş əsas oyunun öz təhlilinə keç.
    document.getElementById('games')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    loadMatchDetails(id);
  });
}

/* FUTBOL24 TİPLİ CANLI MƏRKƏZİ */
let liveEventFilter = 'all';
window.currentLiveMatches = [];
window.liveEventCache = window.liveEventCache || new Map();

function renderLiveGames(liveMatches) {
  const live = Array.isArray(liveMatches) ? liveMatches : [];
  window.currentLiveMatches = live;
  if (liveNavCount) liveNavCount.textContent = String(live.length);
  if (liveNavButton) {
    liveNavButton.setAttribute('aria-label', `Canlı oyunlar: ${live.length}`);
    liveNavButton.classList.toggle('has-live', live.length > 0);
  }
  if (!liveGamesPanel) return;

  if (!live.length) {
    liveGamesPanel.innerHTML = `
      <div class="live-panel-heading">
        <strong><span class="live-pulse">●</span> CANLI OYUNLAR</strong>
        <span class="live-total">0 oyun</span>
      </div>
      <div class="empty">Hazırda canlı futbol oyunu yoxdur.</div>
    `;
    return;
  }

  const groups = new Map();
  live.forEach(match => {
    const league = match.league || {};
    const key = `${String(league.country || '').toLocaleLowerCase('az')}::${String(league.name || 'Digər oyunlar').toLocaleLowerCase('az')}`;
    if (!groups.has(key)) groups.set(key, {
      country: league.country || '',
      name: league.name || 'Digər oyunlar',
      flag: league.flag || '',
      matches: []
    });
    const group = groups.get(key);
    if (!group.flag && league.flag) group.flag = league.flag;
    group.matches.push(match);
  });

  const groupHTML = [...groups.values()].map(group => `
    <section class="live-league">
      <div class="live-league-title">
        <span>${group.flag ? `<img src="${esc(group.flag)}" alt="" loading="lazy">` : ''}
          ${esc([group.country, group.name].filter(Boolean).join(' · '))}</span>
        <span>${group.matches.length} oyun</span>
      </div>
      <div class="live-match-list">${group.matches.map(match => `
        <div class="live-match-wrap">
          ${renderMatch(match)}
          <div class="live-match-progress" id="live-progress-${esc(match.fixture?.id)}">
            <div class="live-progress-loading">Hadisələr yüklənir…</div>
          </div>
        </div>
      `).join('')}</div>
    </section>
  `).join('');

  liveGamesPanel.innerHTML = `
    <div class="live-panel-heading">
      <strong><span class="live-pulse">●</span> CANLI OYUNLAR</strong>
      <span class="live-total">${live.length} oyun</span>
    </div>
    <section class="live-events-box" aria-label="Son canlı hadisələr">
      <div class="live-events-heading">
        <strong>SON HADİSƏLƏR</strong>
        <span class="live-events-live"><i></i> CANLI LENT</span>
      </div>
      <div class="live-event-filters">
        <button type="button" class="active" data-live-event-filter="all">Hamısı</button>
        <button type="button" data-live-event-filter="goal">Qollar</button>
        <button type="button" data-live-event-filter="card">Vərəqələr</button>
        <button type="button" data-live-event-filter="sub">Əvəzetmələr</button>
      </div>
      <div id="live-latest-events" class="live-latest-events">
        <div class="live-progress-loading">Canlı hadisələr yoxlanılır…</div>
      </div>
    </section>
    ${groupHTML}
    <div class="live-panel-foot">Hesab və dəqiqə canlı nəticə mənbəyindən yenilənir. Hadisələr provayderin təqdim etdiyi məlumatdan asılıdır.</div>
  `;

  liveGamesPanel.querySelectorAll('[data-live-event-filter]').forEach(button => {
    button.addEventListener('click', () => {
      liveEventFilter = button.dataset.liveEventFilter || 'all';
      liveGamesPanel.querySelectorAll('[data-live-event-filter]').forEach(item =>
        item.classList.toggle('active', item === button)
      );
      if (window.lastLiveEvents) renderLiveEventsBox(live, window.lastLiveEvents);
    });
  });

  if (!liveGamesPanel.hidden) loadLiveMatchProgress(live);
}

function normalizeLiveEvent(event, match) {
  const rawType = String(event.event_type || event.type || event.detail || '').toLowerCase();
  const info = String(event.extra_info || event.info || event.comments || '').toLowerCase();
  const combined = rawType + ' ' + info;
  const isGoal = /goal|penalty scored|own goal/.test(combined);
  const isRed = /red/.test(combined);
  const isYellow = /yellow/.test(combined);
  const isSub = /substitution|sub/.test(rawType);
  const isAssist = /assist/.test(rawType);
  const kind = isGoal ? 'goal' : (isRed || isYellow) ? 'card' : isSub ? 'sub' : 'other';
  const minuteText = String(event.minute ?? event.time?.elapsed ?? '');
  const minute = Number((minuteText.match(/\d+/) || ['0'])[0]);
  const extra = event.extra_minute ? '+' + event.extra_minute : '';
  const side = String(event.team_side || '').toLowerCase() ||
    (String(event.team_id ?? '') === String(match.teams?.home?.id ?? '') ? 'home' : 'away');
  return {
    id: String(event.id ?? `${match.fixture?.id}-${minute}-${rawType}-${event.player_name || event.player || ''}`),
    kind,
    minute,
    minuteLabel: minuteText || (minute ? minute + "'" : ''),
    extra,
    type: isGoal ? 'QOL' : isRed ? 'QIRMIZI VƏRƏQƏ' : isYellow ? 'SARI VƏRƏQƏ' : isSub ? 'ƏVƏZETMƏ' : isAssist ? 'ASSİST' : (event.event_type || event.type || 'HADİSƏ').toString().toUpperCase(),
    icon: isGoal ? '⚽' : isRed ? '🟥' : isYellow ? '🟨' : isSub ? '🔄' : isAssist ? '🅰️' : '•',
    player: event.player_name || event.player || '',
    related: event.related_player_name || event.related_player || '',
    extraInfo: event.extra_info || event.info || '',
    side,
    home: match.teams?.home?.name || 'Ev sahibi',
    away: match.teams?.away?.name || 'Qonaq',
    matchName: `${match.teams?.home?.name || ''} – ${match.teams?.away?.name || ''}`,
    score: `${match.goals?.home ?? 0} : ${match.goals?.away ?? 0}`
  };
}

function renderLiveEventsBox(liveMatches, allEvents) {
  const box = document.getElementById('live-latest-events');
  if (!box) return;
  const filtered = allEvents.filter(event =>
    liveEventFilter === 'all' || event.kind === liveEventFilter
  );
  if (!filtered.length) {
    box.innerHTML = '<div class="live-progress-empty">Bu filtr üzrə hələ hadisə qeydə alınmayıb.</div>';
    return;
  }
  box.innerHTML = filtered.slice(0, 30).map(event => `
    <div class="live-latest-event ${event.kind}">
      <span class="live-latest-minute">${esc(event.minuteLabel || (event.minute ? event.minute + "'" : '•'))}${esc(event.extra)}</span>
      <span class="live-latest-icon">${event.icon}</span>
      <span class="live-latest-info">
        <b>${esc(event.type)} · ${esc(event.matchName)}</b>
        <span>${esc(event.player)}${event.related ? ' · ' + esc(event.related) : ''}${event.extraInfo && !event.player ? ' · ' + esc(event.extraInfo) : ''}</span>
      </span>
      <strong class="live-latest-score">${esc(event.score)}</strong>
    </div>
  `).join('');
}

function renderLiveProgressForMatch(match, events) {
  const id = String(match.fixture?.id || '');
  const target = document.getElementById(`live-progress-${id}`);
  if (!target) return;
  const minuteValue = match.fixture?.status?.minute;
  const minuteText = String(minuteValue ?? '');
  const minute = Number((minuteText.match(/\d+/) || ['0'])[0]) || 0;
  const progress = Math.max(0, Math.min(100, minute / 90 * 100));
  const eventHTML = events.length ? `
    <div class="live-events-list">${events.map(event => `
      <span class="live-event ${event.kind === 'goal' ? 'goal' : event.type.includes('QIRMIZI') ? 'red' : event.type.includes('SARI') ? 'yellow' : ''}">
        <b>${esc(event.minuteLabel || (event.minute ? event.minute + "'" : ''))}</b>
        <span>${event.icon}</span>
        <span>${esc(event.type)}${event.player ? ' · ' + esc(event.player) : ''}</span>
      </span>
    `).join('')}</div>` : '<div class="live-progress-empty">Hələ qol, vərəqə və ya əvəzetmə qeydə alınmayıb.</div>';
  target.innerHTML = `
    <div class="live-progress-top">
      <span class="live-progress-label">OYUNUN GEDİŞATI</span>
      <span class="live-progress-minute">${minuteText ? esc(minuteText) + (/[0-9]/.test(minuteText) ? "'" : '') : 'CANLI'}</span>
    </div>
    <div class="live-progress-track"><span style="width:${progress}%"></span></div>
    ${eventHTML}
  `;
}

async function loadLiveMatchProgress(liveMatches) {
  if (!Array.isArray(liveMatches) || !liveMatches.length) {
    renderLiveEventsBox([], []);
    return;
  }
  const now = Date.now();
  const results = await Promise.all(liveMatches.map(async match => {
    const id = String(match.fixture?.id || '');
    const target = document.getElementById(`live-progress-${id}`);
    if (!target) return [];
    const cacheKey = `${match.provider || 'Sportmonks'}:${id}`;
    const cached = window.liveEventCache.get(cacheKey);
    if (cached && now - cached.time < 90000) {
      renderLiveProgressForMatch(match, cached.events);
      return cached.events;
    }
    const isSportAPI = match.provider === 'SportAPI';
    const sportApiId = String(match.sportApiId || id.replace(/^sp-/, ''));
    try {
      const url = isSportAPI
        ? `/api/sportapi/events/${encodeURIComponent(sportApiId)}`
        : `/api/match/${encodeURIComponent(id)}`;
      const response = await fetch(apiUrl(url), { cache: 'no-store' });
      if (!response.ok) throw new Error('Hadisələr yüklənmədi');
      const data = await response.json();
      const rawEvents = Array.isArray(data.events) ? data.events :
        Array.isArray(data.data) ? data.data : [];
      const events = rawEvents.map(event => normalizeLiveEvent(event, match))
        .filter(event => event.kind !== 'other')
        .sort((a, b) => a.minute - b.minute);
      window.liveEventCache.set(cacheKey, { time: Date.now(), events });
      renderLiveProgressForMatch(match, events);
      return events;
    } catch (error) {
      target.innerHTML = '<div class="live-progress-empty">Hadisə məlumatı hazırda əlçatan deyil.</div>';
      return [];
    }
  }));
  const allEvents = results.flat().sort((a, b) => b.minute - a.minute);
  window.lastLiveEvents = allEvents;
  renderLiveEventsBox(liveMatches, allEvents);
}

/* MATÇLARIN SİYAHISI */

function renderMatches(matches, keyMatches = matches) {
  if (!Array.isArray(matches)) matches = [];
  matchesById.clear();
  matches.forEach(match => {
    if (match.fixture?.id != null) matchesById.set(String(match.fixture.id), match);
  });

  if (!matches.length) {
    renderLiveGames([]);
    renderKeyMatches(keyMatches);
    matchesBox.innerHTML = '<div class="empty">Bu tarix üçün oyun tapılmadı.</div>';
    loadHomePredictions(keyMatches);
    return;
  }

  const live = matches.filter(isLive);
  const groups = new Map();
  const normalizeLeagueLabel = value => String(value || '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLocaleLowerCase('az')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\\s+/g, ' ');

  // Müxtəlif API-lərin eyni turnir üçün istifadə etdiyi adları vahidləşdir.
  const canonicalLeagueKey = value => {
    let name = normalizeLeagueLabel(value);
    const aliases = {
      'laliga': 'la liga',
      'bundesliga 1': 'bundesliga',
      'uefa champions league': 'champions league',
      'uefa europa league': 'europa league',
      'uefa europa conference league': 'conference league',
      'uefa conference league': 'conference league'
    };

    // Provayderlər ölkəni liqa adının əvvəlinə, sonuna və ya mötərizəyə yaza bilir.
    name = name
      .replace(/^(england|english)\\s+/, '')
      .replace(/\\s+(england|english)$/, '')
      .replace(/\\s+england\\s+/g, ' ')
      .replace(/^(spain|spanish|italy|italian|germany|german|france|french|portugal|portuguese|netherlands|dutch|turkey|turkish)\\s+/, '')
      .replace(/\\s+(england|spain|italy|germany|france|portugal|netherlands|turkey)$/, '')
      .trim();

    return aliases[name] || name;
  };

  matches.forEach(match => {
    const leagueName = match.league?.name || 'Digər oyunlar';
    const country = match.league?.country || '';
    // Eyni liqa müxtəlif mənbələrdə fərqli ölkə yazılışı ilə gələ bilər.
    // Buna görə qruplaşdırmada əsas açar normallaşdırılmış liqa adıdır.
    const key = canonicalLeagueKey(leagueName) || 'digər oyunlar';

    if (!groups.has(key)) {
      groups.set(key, {
        country,
        name: leagueName,
        flag: match.league?.flag || '',
        matches: [],
        fixtureIds: new Set()
      });
    }

    const group = groups.get(key);
    if (!group.country && country) group.country = country;
    if (!group.flag && match.league?.flag) group.flag = match.league.flag;

    // API-lər eyni oyunu təkrar qaytararsa, eyni kartı ikinci dəfə göstərmə.
    const fixtureId = match.fixture?.id;
    const fixtureKey = fixtureId == null ? null : String(fixtureId);
    if (fixtureKey && group.fixtureIds.has(fixtureKey)) return;
    if (fixtureKey) group.fixtureIds.add(fixtureKey);
    group.matches.push(match);
  });

  let html = '';

  const sortedGroups = [...groups.values()].sort((a, b) => {
    const countryOrder = a.country.localeCompare(b.country, 'az');
    return countryOrder || a.name.localeCompare(b.name, 'az');
  });

  sortedGroups.forEach((group, index) => {
    const id = `league-${index}`;
    const title = [group.country, group.name].filter(Boolean).join(' · ');

    html += `
      <div class="league-group">
        <button class="league-title league-toggle" type="button"
          data-target="${id}" aria-controls="${id}" aria-expanded="true">
          <span class="league-name">
            ${group.flag ? `<img src="${esc(group.flag)}" width="18" height="18" alt="" loading="lazy"> ` : ''}
            ${esc(title)}
          </span>
          <span class="league-count">${group.matches.length} oyun <span class="league-chevron">⌄</span></span>
        </button>

        <div class="league-matches" id="${id}">
          ${group.matches.map(renderMatch).join('')}
        </div>
      </div>
    `;
  });

  matchesBox.innerHTML = html;
  renderLiveGames(live);
  renderKeyMatches(keyMatches);

  // Seçilmiş kartlardakı (o cümlədən qarşıdakı günlərin) proqnozlarını yüklə.
  loadHomePredictions(keyMatches);
}

/* STATİSTİKA TƏRCÜMƏSİ */

function translateStat(name) {
  const map = {
    'ball possession': 'Topa sahib olma',
    'possession': 'Topa sahib olma',
    'total shots': 'Ümumi zərbələr',
    'shots total': 'Ümumi zərbələr',
    'shots on target': 'Qapıya dəqiq zərbələr',
    'shots on goal': 'Qapıya dəqiq zərbələr',
    'shots off goal': 'Qapıdan kənar zərbələr',
    'shots off target': 'Qapıdan kənar zərbələr',
    'corner kicks': 'Künc zərbələri',
    'corners': 'Künc zərbələri',
    'yellow cards': 'Sarı vərəqələr',
    'red cards': 'Qırmızı vərəqələr',
    'fouls': 'Faullar',
    'offsides': 'Ofsaydlar',
    'goalkeeper saves': 'Qapıçının seyvləri',
    'total passes': 'Ümumi ötürmələr',
    'passes accurate': 'Dəqiq ötürmələr',
    'expected goals': 'Gözlənilən qollar',
    'successful dribbles percentage': 'Uğurlu driblinq',
    'tackles': 'Top alma',
    'blocked shots': 'Bloklanan zərbələr',
    'hit woodwork': 'Dirəyə dəyən zərbələr'
  };

  return map[String(name || '').trim().toLocaleLowerCase('en')] || name || 'Digər';
}

function statBar(name, home, away) {
  const isPercent = /possession|percentage|accuracy/i.test(name);
  const formatValue = value => {
    if (value === null || value === undefined || String(value).trim() === '') return '';
    const text = String(value).trim();
    return isPercent && !/%$/.test(text) ? text + '%' : text;
  };
  const homeValue = formatValue(home);
  const awayValue = formatValue(away);
  if (!homeValue && !awayValue) return '';

  const toNumber = value => {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const number = Number(String(value).replace('%', '').replace(',', '.'));
    return Number.isFinite(number) ? number : null;
  };
  const h = toNumber(home);
  const a = toNumber(away);
  const hasBar = h !== null && a !== null && h + a > 0;
  const hp = hasBar ? h / (h + a) * 100 : 0;
  const ap = hasBar ? 100 - hp : 0;

  return `
    <div class="match-stat-row">
      <div class="match-stat-values">
        <strong class="match-stat-home">${esc(homeValue || '—')}</strong>
        <span class="match-stat-name">${esc(translateStat(name))}</span>
        <strong class="match-stat-away">${esc(awayValue || '—')}</strong>
      </div>
      ${hasBar ? `
        <div class="match-stat-track" aria-hidden="true">
          <div class="match-stat-bar-home" style="width:${hp}%"></div>
          <div class="match-stat-bar-away" style="width:${ap}%"></div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderStatistics(stats) {
  if (!Array.isArray(stats) || !stats.length) {
    return '<p class="empty">Statistika hələ mövcud deyil.</p>';
  }

  const groups = {};
  stats.forEach(item => {
    const name = String(item.name || 'Digər').trim();
    const key = name.toLocaleLowerCase('en');
    if (!groups[key]) groups[key] = { name, home: null, away: null };
    if (item.location === 'home' && item.value != null) groups[key].home = item.value;
    if (item.location === 'away' && item.value != null) groups[key].away = item.value;
  });

  const preferred = [
    'Ball Possession',
    'Total Shots',
    'Shots on Target',
    'Corner Kicks',
    'Yellow Cards',
    'Red Cards'
  ];
  let html = '';

  preferred.forEach(preferredName => {
    const key = preferredName.toLocaleLowerCase('en');
    if (groups[key]) {
      html += statBar(groups[key].name, groups[key].home, groups[key].away);
      delete groups[key];
    }
  });

  const remaining = Object.keys(groups).filter(key =>
    !['goals', 'goal', 'assists', 'assist'].includes(key)
  );

  if (remaining.length) {
    html += '<h3 style="margin-top:22px">Digər göstəricilər</h3>';
    remaining.forEach(key => {
      html += statBar(groups[key].name, groups[key].home, groups[key].away);
    });
  }

  return html || '<p class="empty">Statistika hələ mövcud deyil.</p>';
}

/* MATÇ HADİSƏLƏRİ */

function renderEvents(events) {
  if (!Array.isArray(events) || !events.length) {
    return '<p class="empty">Matç hadisələri mövcud deyil.</p>';
  }

  const sorted = [...events].sort((a, b) =>
    Number(a.minute ?? a.time?.elapsed ?? 0) - Number(b.minute ?? b.time?.elapsed ?? 0)
  );

  return `
    <div class="event-timeline">
      ${sorted.map(event => {
        const rawType = String(event.type || event.type?.name || 'Hadisə');
        const detail = String(event.detail || event.comments || '');
        const kind = /goal/i.test(rawType) ? 'goal' :
          /card/i.test(rawType) ? (/red/i.test(detail) ? 'red-card' : 'yellow-card') :
          /subst/i.test(rawType) ? 'substitution' : 'other';
        const icon = kind === 'goal' ? '⚽' :
          kind === 'red-card' ? '🟥' :
          kind === 'yellow-card' ? '🟨' :
          kind === 'substitution' ? '🔄' : '•';
        const label = kind === 'goal' ? 'Qol' :
          kind === 'red-card' ? 'Qırmızı vərəqə' :
          kind === 'yellow-card' ? 'Sarı vərəqə' :
          kind === 'substitution' ? 'Əvəzetmə' : rawType;
        const minute = event.minute ?? event.time?.elapsed ?? '';
        const player = event.player || event.player_name || event.player?.name || '';
        const related = event.related_player || event.related_player_name || event.assist?.name || '';
        const team = event.team?.name || event.team_name || '';

        return `
          <div class="event-row event-${kind}">
            <div class="event-minute">${esc(minute)}'</div>
            <div class="event-icon">${icon}</div>
            <div class="event-content">
              <strong>${esc(label)}</strong>
              ${player ? `<span class="event-player">${esc(player)}</span>` : ''}
              ${related ? `<span class="event-related">${kind === 'substitution' ? 'Daxil oldu: ' : 'Əlavə məlumat: '}${esc(related)}</span>` : ''}
              ${detail && !/red|yellow/i.test(detail) ? `<span class="event-detail">${esc(detail)}</span>` : ''}
              ${team ? `<span class="event-team">${esc(team)}</span>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

/* KOMANDA FORMASI */

function formBadge(result) {
  if (result === 'W') return '<b style="color:#16a36a">Q</b>';
  if (result === 'D') return '<b style="color:#d69b20">H</b>';
  if (result === 'L') return '<b style="color:#e53945">M</b>';
  return '-';
}

function renderTeamForm(data, fallbackName) {
  const matches = Array.isArray(data?.matches) ? data.matches : [];
  if (!matches.length) {
    return `<section class="team-form-card"><h4 class="team-form-heading">${esc(fallbackName)}</h4><p class="team-form-empty">Son oyun məlumatı tapılmadı.</p></section>`;
  }

  const wins = matches.filter(m => m.result === 'W').length;
  const draws = matches.filter(m => m.result === 'D').length;
  const losses = matches.filter(m => m.result === 'L').length;
  const resultLabel = result => ({ W: 'Qələbə', D: 'Heç-heçə', L: 'Məğlubiyyət' })[result] || 'Naməlum';
  const resultClass = result => ({ W: 'win', D: 'draw', L: 'loss' })[result] || 'unknown';
  const goals = matches.reduce((total, match) => {
    const parts = String(match.score || '').match(/(\\d+)\\s*[-:]\\s*(\\d+)/);
    if (parts) {
      total.scored += Number(parts[1]);
      total.conceded += Number(parts[2]);
    }
    return total;
  }, { scored: 0, conceded: 0 });
  const points = wins * 3 + draws;
  const formLetters = matches.map(m => m.result).join('');
  const formBadgeHTML = result => {
    const label = result === 'W' ? 'Q' : result === 'D' ? 'H' : 'M';
    return `<span class="team-form-chip ${resultClass(result)}" title="${resultLabel(result)}">${label}</span>`;
  };

  return `
    <section class="team-form-card">
      <div class="team-form-header">
        <h4 class="team-form-heading">${esc(data.team || fallbackName)}</h4>
        <span class="team-form-caption">SON ${matches.length} OYUN</span>
      </div>
      <div class="team-form-sequence" aria-label="Son oyunların forması">
        ${matches.map(m => formBadgeHTML(m.result)).join('')}
      </div>
      <div class="team-form-summary">
        <div class="team-form-stat win"><strong>${wins}</strong><span>Qələbə</span></div>
        <div class="team-form-stat draw"><strong>${draws}</strong><span>Heç-heçə</span></div>
        <div class="team-form-stat loss"><strong>${losses}</strong><span>Məğlubiyyət</span></div>
      </div>
      <div class="team-form-extra">
        <div><strong>${goals.scored}</strong><span>Vurulan qol</span></div>
        <div><strong>${goals.conceded}</strong><span>Buraxılan qol</span></div>
        <div><strong>${points}/${matches.length * 3}</strong><span>Toplanan xal</span></div>
      </div>
      <div class="team-form-list">
        ${matches.map((m, index) => `
          <div class="team-form-row">
            <span class="team-form-opponent">${esc(m.opponent || 'Rəqib')}</span>
            <strong class="team-form-score">${esc(m.score || '-')}</strong>
            <span class="team-form-result ${resultClass(m.result)}">${resultLabel(m.result)}</span>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

/* EV / SƏFƏR STATİSTİKASI */

function renderSplitStats(title, data) {
  if (!data || !data.played) {
    return `
      <div style="padding:12px;border:1px solid #e3e8ef;border-radius:10px;margin-bottom:12px">
        <h4>${esc(title)}</h4>
        <p>Bu meydan növü üzrə məlumat tapılmadı.</p>
      </div>
    `;
  }

  const winRate = Math.round(data.wins / data.played * 100);
  const drawRate = Math.round(data.draws / data.played * 100);
  const lossRate = Math.round(data.losses / data.played * 100);

  return `
    <div style="padding:13px;border:1px solid #dce4ee;border-radius:11px;margin-bottom:12px">
      <h4 style="margin:0 0 12px">${esc(title)}</h4>

      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center">
        <div style="background:#dcfce7;padding:10px 3px;border-radius:8px">
          <b style="font-size:20px">${data.wins}</b>
          <div style="font-size:12px">Qələbə</div>
          <small>${winRate}%</small>
        </div>
        <div style="background:#fef3c7;padding:10px 3px;border-radius:8px">
          <b style="font-size:20px">${data.draws}</b>
          <div style="font-size:12px">Heç-heçə</div>
          <small>${drawRate}%</small>
        </div>
        <div style="background:#fee2e2;padding:10px 3px;border-radius:8px">
          <b style="font-size:20px">${data.losses}</b>
          <div style="font-size:12px">Məğlubiyyət</div>
          <small>${lossRate}%</small>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px">
        <div style="background:#f1f5f9;padding:10px;border-radius:8px">
          <small>Vurulan qollar</small>
          <b style="display:block;font-size:19px">${data.goalsScored}</b>
        </div>
        <div style="background:#f1f5f9;padding:10px;border-radius:8px">
          <small>Buraxılan qollar</small>
          <b style="display:block;font-size:19px">${data.goalsConceded}</b>
        </div>
        <div style="background:#f1f5f9;padding:10px;border-radius:8px">
          <small>Orta vurulan qol</small>
          <b style="display:block;font-size:19px">${Number(data.averageScored).toFixed(2)}</b>
        </div>
        <div style="background:#f1f5f9;padding:10px;border-radius:8px">
          <small>Orta buraxılan qol</small>
          <b style="display:block;font-size:19px">${Number(data.averageConceded).toFixed(2)}</b>
        </div>
      </div>

      <p style="font-size:12px;color:#64748b;margin-bottom:5px">
        Oyun sayı: ${data.played}
      </p>

      <h4>Son oyunlar</h4>
      ${(data.matches || []).map(m => `
        <div style="display:flex;justify-content:space-between;gap:6px;padding:8px 0;border-bottom:1px solid #eee;font-size:13px">
          <span style="flex:1">${esc(m.opponent || 'Rəqib')}</span>
          <strong>${esc(m.score || '-')}</strong>
          ${formBadge(m.result)}
        </div>
      `).join('')}
    </div>
  `;
}

/* POISSON QOL EHTİMALLARI */

function poisson(k, lambda) {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

function getFormGoals(matches) {
  const valid = (matches || []).filter(m =>
    typeof m.score === 'string' &&
    /^\s*\d+\s*[-:–]\s*\d+\s*$/.test(m.score)
  );

  if (!valid.length) return null;

  let scored = 0;
  let conceded = 0;

  valid.forEach(m => {
    const parts = m.score.split(/[-:–]/).map(x => Number(x.trim()));
    scored += parts[0];
    conceded += parts[1];
  });

  return {
    scored: scored / valid.length,
    conceded: conceded / valid.length,
    count: valid.length
  };
}

function probabilityAtMost(limit, lambda) {
  let result = 0;
  for (let i = 0; i <= limit; i++) result += poisson(i, lambda);
  return result;
}

function validAverage(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/* H2H QOLLARINI DÜZGÜN KOMANDAYA AİD ET */

function getH2HGoalAverages(matches, homeId, awayId) {
  let homeGoals = 0;
  let awayGoals = 0;
  let count = 0;

  (matches || []).forEach(match => {
    const matchHomeId = String(match.teams?.home?.id ?? '');
    const matchAwayId = String(match.teams?.away?.id ?? '');
    const hg = Number(match.goals?.home);
    const ag = Number(match.goals?.away);

    if (!matchHomeId || !matchAwayId) return;
    if (!Number.isFinite(hg) || !Number.isFinite(ag)) return;

    if (
      matchHomeId === String(homeId) &&
      matchAwayId === String(awayId)
    ) {
      homeGoals += hg;
      awayGoals += ag;
      count++;
    } else if (
      matchHomeId === String(awayId) &&
      matchAwayId === String(homeId)
    ) {
      homeGoals += ag;
      awayGoals += hg;
      count++;
    }
  });

  if (!count) return null;

  return {
    home: homeGoals / count,
    away: awayGoals / count,
    count
  };
}

/* PROQNOZ ALQORITMI */

function calculatePrediction(
  homeMatches,
  awayMatches,
  homeSplit,
  awaySplit,
  h2hMatches,
  homeId,
  awayId
) {
  const h = getFormGoals(homeMatches);
  const a = getFormGoals(awayMatches);

  const candidatesHome = [];
  const candidatesAway = [];

  if (h && a) {
    candidatesHome.push({
      value: (h.scored + a.conceded) / 2,
      weight: 0.30
    });

    candidatesAway.push({
      value: (a.scored + h.conceded) / 2,
      weight: 0.30
    });
  }

  // Ev sahibinin evdəki hücumu və müdafiəsi,
  // qonaq komandanın isə səfərdəki hücumu və müdafiəsi istifadə olunur.
  const homeScored = validAverage(homeSplit?.averageScored);
  const homeConceded = validAverage(homeSplit?.averageConceded);
  const awayScored = validAverage(awaySplit?.averageScored);
  const awayConceded = validAverage(awaySplit?.averageConceded);

  // Ev-səfər mənbəyi yalnız hər iki komanda üçün hücum və
  // müdafiə göstəriciləri birlikdə olduqda tətbiq edilir.
  // Beləliklə, ev və qonaq gözlənilən qolları fərqli məlumat
  // mənbələrinin çəkiləri ilə hesablanmır.
  const hasCompleteSplits =
    homeScored !== null &&
    homeConceded !== null &&
    awayScored !== null &&
    awayConceded !== null;

  if (hasCompleteSplits) {
    candidatesHome.push({
      value: (homeScored + awayConceded) / 2,
      weight: 0.55
    });
    candidatesAway.push({
      value: (awayScored + homeConceded) / 2,
      weight: 0.55
    });
  }

  const h2h = getH2HGoalAverages(h2hMatches, homeId, awayId);

  if (h2h) {
    candidatesHome.push({
      value: h2h.home,
      weight: 0.15
    });

    candidatesAway.push({
      value: h2h.away,
      weight: 0.15
    });
  }

  function weightedAverage(items) {
    if (!items.length) return null;

    const totalWeight = items.reduce((s, x) => s + x.weight, 0);
    if (!totalWeight) return null;

    return items.reduce((s, x) =>
      s + x.value * x.weight, 0
    ) / totalWeight;
  }

  const rawHome = weightedAverage(candidatesHome);
  const rawAway = weightedAverage(candidatesAway);

  if (rawHome === null || rawAway === null) return null;

  const homeGoals = Math.max(0.2, Math.min(3.5, rawHome));
  const awayGoals = Math.max(0.2, Math.min(3.5, rawAway));

  let home = 0, draw = 0, away = 0;
  let bestScore = '';
  let bestProbability = 0;

  for (let x = 0; x <= 8; x++) {
    for (let y = 0; y <= 8; y++) {
      const probability = poisson(x, homeGoals) * poisson(y, awayGoals);

      if (x > y) home += probability;
      else if (x === y) draw += probability;
      else away += probability;

      if (probability > bestProbability) {
        bestProbability = probability;
        bestScore = `${x} : ${y}`;
      }
    }
  }

  const total = home + draw + away;

  home = home / total * 100;
  draw = draw / total * 100;
  away = away / total * 100;

  const totalLambda = homeGoals + awayGoals;
  const under15 = probabilityAtMost(1, totalLambda);
  const under25 = probabilityAtMost(2, totalLambda);
  const under35 = probabilityAtMost(3, totalLambda);

  const bttsYes =
    (1 - Math.exp(-homeGoals)) *
    (1 - Math.exp(-awayGoals));

  return {
    home: Math.round(home),
    draw: Math.round(draw),
    away: Math.round(away),
    over15: Math.round((1 - under15) * 100),
    under15: Math.round(under15 * 100),
    over25: Math.round((1 - under25) * 100),
    under25: Math.round(under25 * 100),
    over35: Math.round((1 - under35) * 100),
    under35: Math.round(under35 * 100),
    bttsYes: Math.round(bttsYes * 100),
    bttsNo: Math.round((1 - bttsYes) * 100),
    bestScore,
    homeGoals: homeGoals.toFixed(2),
    awayGoals: awayGoals.toFixed(2),
    sample: Math.min(h?.count || 0, a?.count || 0),
    h2hCount: h2h?.count || 0,
    usedSplit: candidatesHome.some(x => x.weight === 0.55) &&
      candidatesAway.some(x => x.weight === 0.55),
    sourceCoverage: {
      form: Boolean(h && a),
      homeAway: candidatesHome.some(x => x.weight === 0.55) &&
        candidatesAway.some(x => x.weight === 0.55),
      h2h: Boolean(h2h?.count)
    }
  };
}

/* PROQNOZU SUPABASE BAZASINA YAZ */

async function savePrediction(prediction, home, away, fixture) {
  if (!prediction || !home?.name || !away?.name || !fixture?.id || !fixture?.date) {
    return;
  }

  const kickoffTime = new Date(fixture.date).getTime();

  if (!Number.isFinite(kickoffTime) || kickoffTime <= Date.now()) {
    return;
  }

  const fixtureId = Number(fixture.id);

  if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
    return;
  }

  if (savedPredictionRequests.has(fixtureId)) {
    return;
  }

  const results = [
    { value: '1', probability: prediction.home },
    { value: 'X', probability: prediction.draw },
    { value: '2', probability: prediction.away }
  ];

  results.sort((a, b) => b.probability - a.probability);

  const payload = {
    fixture_id: fixtureId,
    home_team: home.name,
    away_team: away.name,
    kickoff: new Date(fixture.date).toISOString(),
    predicted_home_goals: Number(prediction.homeGoals),
    predicted_away_goals: Number(prediction.awayGoals),
    predicted_result: results[0].value,
    predicted_over_25: prediction.over25 > prediction.under25,
    predicted_btts: prediction.bttsYes > prediction.bttsNo
  };

  savedPredictionRequests.add(fixtureId);

  try {
    const response = await fetch(apiUrl('/api/predictions'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok) {
      savedPredictionRequests.delete(fixtureId);
      console.error('Proqnoz bazaya yazilmadi:', result.error || response.status);
      return;
    }

    console.log(
      result.saved
        ? 'BOLQOL: Proqnoz bazaya yazildi.'
        : 'BOLQOL: Bu oyunun proqnozu artiq movcuddur.'
    );

  } catch (error) {
    savedPredictionRequests.delete(fixtureId);
    console.error('Proqnoz yadda saxlanilarken xeta:', error);
  }
}

/* ANA SƏHİFƏ ÜÇÜN İZAHLI PROQNOZ */

function buildHomeExplanation(prediction, home, away, homeForm, awayForm, homeSplit, awaySplit, h2hMatches = []) {
  const parts = [];
  const formStats = matches => {
    const list = Array.isArray(matches) ? matches : [];
    const goals = getFormGoals(list);
    return {
      played: goals?.count || 0,
      wins: list.filter(m => m.result === 'W').length,
      draws: list.filter(m => m.result === 'D').length,
      losses: list.filter(m => m.result === 'L').length,
      scored: goals?.scored,
      conceded: goals?.conceded
    };
  };

  const hf = formStats(homeForm?.matches);
  const af = formStats(awayForm?.matches);

  if (hf.played && af.played) {
    parts.push(
      'Son ' + hf.played + ' oyunda ' + home.name + ': ' +
      hf.wins + ' qələbə, ' + hf.draws + ' heç-heçə, ' + hf.losses +
      ' məğlubiyyət; orta hesabla ' + hf.scored.toFixed(2) +
      ' qol vurub, ' + hf.conceded.toFixed(2) +
      ' qol buraxıb. ' + away.name + ' son ' + af.played +
      ' oyunda ' + af.wins + ' qələbə, ' + af.draws +
      ' heç-heçə, ' + af.losses + ' məğlubiyyət alıb; orta hesabla ' +
      af.scored.toFixed(2) + ' qol vurub, ' + af.conceded.toFixed(2) +
      ' qol buraxıb.'
    );
  } else {
    parts.push('Son oyunların forma məlumatı hər iki komanda üçün tam əldə edilməyib.');
  }

  const homeSplitPlayed = Number(homeSplit?.played) || 0;
  const awaySplitPlayed = Number(awaySplit?.played) || 0;
  if (homeSplitPlayed && awaySplitPlayed) {
    parts.push(
      home.name + ' evdə ' + homeSplitPlayed + ' oyunda orta hesabla ' +
      Number(homeSplit.averageScored || 0).toFixed(2) + ' qol vurub və ' +
      Number(homeSplit.averageConceded || 0).toFixed(2) + ' qol buraxıb. ' +
      away.name + ' səfərdə ' + awaySplitPlayed + ' oyunda orta hesabla ' +
      Number(awaySplit.averageScored || 0).toFixed(2) + ' qol vurub və ' +
      Number(awaySplit.averageConceded || 0).toFixed(2) + ' qol buraxıb.'
    );
  } else {
    parts.push('Ev-səfər statistikası tam deyil; bu göstərici modeldə tam çəkidə istifadə olunmayıb.');
  }

  const h2h = getH2HGoalAverages(h2hMatches, home.id, away.id);
  if (h2h) {
    parts.push(
      'Təsdiqlənmiş ' + h2h.count + ' qarşılıqlı oyunda orta hesabla ' +
      h2h.home.toFixed(2) + ' – ' + h2h.away.toFixed(2) +
      ' qol qeydə alınıb (komandaların cari ev/səfər mövqeyinə uyğunlaşdırılıb).'
    );
  } else {
    parts.push('İstifadəyə yararlı qarşılıqlı oyun statistikası tapılmadı.');
  }

  if (prediction) {
    const outcomes = [
      { label: '1', name: home.name, value: Number(prediction.home) || 0 },
      { label: 'X', name: 'heç-heçə', value: Number(prediction.draw) || 0 },
      { label: '2', name: away.name, value: Number(prediction.away) || 0 }
    ].sort((a, b) => b.value - a.value);
    const coverage = prediction.sourceCoverage || {};
    const available = [coverage.form, coverage.homeAway, coverage.h2h].filter(Boolean).length;
    const coverageLabel = available === 3 ? '3/3 mənbə' : available === 2 ? '2/3 mənbə' : '1/3 mənbə';
    parts.push(
      'Modelin əsas seçimi ' + outcomes[0].label + ' — ' + outcomes[0].name +
      ' (' + outcomes[0].value + '%); ən ehtimallı hesab ' +
      prediction.bestScore + '. Statistik əhatə: ' + coverageLabel + '.'
    );
  } else {
    parts.push('Etibarlı faiz proqnozu üçün kifayət qədər uyğun statistik məlumat yoxdur.');
  }

  return parts.join(' ');
}

function renderHomePrediction(data) {
  if (!data) {
    return `
      <div style="font-size:13px;color:#64748b">
        Bu oyun üçün kifayət qədər statistik məlumat tapılmadı.
      </div>
    `;
  }

  const p = data.prediction;

  return `
    <div style="font-size:13px">

      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center">
        <div style="background:#dbeafe;padding:9px 3px;border-radius:8px">
          <b style="font-size:19px">${p.home}%</b>
          <div>1</div>
          <small>Ev sahibi</small>
        </div>

        <div style="background:#e2e8f0;padding:9px 3px;border-radius:8px">
          <b style="font-size:19px">${p.draw}%</b>
          <div>X</div>
          <small>Heç-heçə</small>
        </div>

        <div style="background:#dcfce7;padding:9px 3px;border-radius:8px">
          <b style="font-size:19px">${p.away}%</b>
          <div>2</div>
          <small>Qonaq</small>
        </div>
      </div>

      <div style="
        display:grid;
        grid-template-columns:1fr 1fr;
        gap:7px;
        margin-top:9px;
        text-align:center
      ">
        <div style="background:#fff;padding:9px;border-radius:8px">
          <small>Ən ehtimallı hesab</small>
          <b style="display:block;font-size:21px">${p.bestScore}</b>
        </div>

        <div style="background:#fff;padding:9px;border-radius:8px">
          <small>ÜST 2.5 qol</small>
          <b style="display:block;font-size:21px">${p.over25}%</b>
        </div>

        <div style="background:#fff;padding:9px;border-radius:8px">
          <small>ALT 2.5 qol</small>
          <b style="display:block;font-size:19px">${p.under25}%</b>
        </div>

        <div style="background:#fff;padding:9px;border-radius:8px">
          <small>Hər iki komanda qol vurur</small>
          <b style="display:block;font-size:19px">${p.bttsYes}%</b>
        </div>
      </div>

      <div style="
        background:#fff;
        padding:11px;
        border-radius:8px;
        margin-top:9px;
        line-height:1.55
      ">
        <b>🧠 Qısa təhlil</b>
        <p style="margin:6px 0 0">${esc(data.explanation)}</p>
      </div>

      <div style="font-size:11px;color:#64748b;margin-top:9px">
        Statistik model əsasında hesablanıb. Nəticəyə zəmanət vermir.
      </div>
    </div>
  `;
}

function normalizeSportApiTeam(data, teamId) {
  const rawMatches = Array.isArray(data?.matches) ? data.matches : [];
  const matches = rawMatches
    .filter(item => {
      const status = String(item.status || '').toUpperCase();
      const homeGoals = Number(item.home_score);
      const awayGoals = Number(item.away_score);
      const homeId = Number(item.home_id);
      const awayId = Number(item.away_id);
      const teamIsInMatch =
        homeId === Number(teamId) || awayId === Number(teamId);
      return teamIsInMatch &&
        ['FT', 'AET', 'PENS', 'FINISHED', 'FULL TIME'].includes(status) &&
        Number.isFinite(homeGoals) && Number.isFinite(awayGoals);
    })
    .map(item => {
      const isHome = Number(item.home_id) === Number(teamId);
      const scored = isHome ? Number(item.home_score) : Number(item.away_score);
      const conceded = isHome ? Number(item.away_score) : Number(item.home_score);
      return {
        date: item.date || item.datetime || '',
        opponent: isHome ? item.away_team : item.home_team,
        score: `${scored}-${conceded}`,
        result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D',
        side: isHome ? 'home' : 'away',
        league: item.league_name || ''
      };
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const summarize = list => {
    const played = list.length;
    const wins = list.filter(item => item.result === 'W').length;
    const goals = list.reduce((sum, item) => {
      const [scored, conceded] = item.score.split('-').map(Number);
      sum.scored += scored || 0;
      sum.conceded += conceded || 0;
      return sum;
    }, { scored: 0, conceded: 0 });
    return {
      played,
      wins,
      averageScored: played ? goals.scored / played : 0,
      averageConceded: played ? goals.conceded / played : 0
    };
  };

  return {
    team: data?.team?.name || 'Komanda',
    matches,
    home: summarize(matches.filter(item => item.side === 'home')),
    away: summarize(matches.filter(item => item.side === 'away'))
  };
}

async function buildSportApiFixtureAnalysis(match) {
  const home = match.teams?.home || {};
  const away = match.teams?.away || {};
  if (!home.id || !away.id) return null;

  const [homeResponse, awayResponse] = await Promise.all([
    fetch(apiUrl(`/api/sportapi/team/${home.id}`)),
    fetch(apiUrl(`/api/sportapi/team/${away.id}`))
  ]);

  const [homeData, awayData] = await Promise.all([
    homeResponse.ok ? homeResponse.json() : null,
    awayResponse.ok ? awayResponse.json() : null
  ]);

  const homeStats = normalizeSportApiTeam(homeData, home.id);
  const awayStats = normalizeSportApiTeam(awayData, away.id);

  if (!homeStats.matches.length && !awayStats.matches.length) return null;

  const prediction = calculatePrediction(
    homeStats.matches || [],
    awayStats.matches || [],
    homeStats.home,
    awayStats.away,
    [],
    home.id,
    away.id
  );
  const explanation = buildHomeExplanation(
    prediction,
    home,
    away,
    homeStats,
    awayStats,
    homeStats.home,
    awayStats.away,
    []
  );

  return explanation ? { prediction, explanation } : null;
}

async function buildFixturePrediction(match) {
  const home = match.teams?.home || {};
  const away = match.teams?.away || {};
  const fixture = match.fixture || {};

  if (!home.id || !away.id || !fixture.id) return null;
  if (match.provider === 'SportAPI') {
    return buildSportApiFixtureAnalysis(match);
  }

  const urls = [
    `/api/team-form/${home.id}`,
    `/api/team-form/${away.id}`,
    `/api/team-splits/${home.id}`,
    `/api/team-splits/${away.id}`,
    `/api/h2h/${home.id}/${away.id}`
  ];

  // Statistik endpointlərdən biri xəta versə də, qalan məlumatlarla təhlili qur.
  const data = await Promise.all(
    urls.map(async url => {
      try {
        const response = await fetch(apiUrl(url));
        if (!response.ok) return null;
        return await response.json();
      } catch (error) {
        console.warn('BOLQOL statistik endpoint xətası:', url, error);
        return null;
      }
    })
  );

  const homeForm = data[0];
  const awayForm = data[1];
  const homeSplits = data[2];
  const awaySplits = data[3];
  const h2hData = data[4];

  const safeHomeForm = homeForm || { matches: [] };
  const safeAwayForm = awayForm || { matches: [] };

  const homeSplit = homeSplits?.home || null;
  const awaySplit = awaySplits?.away || null;

  const prediction = calculatePrediction(
    safeHomeForm.matches || [],
    safeAwayForm.matches || [],
    homeSplit,
    awaySplit,
    h2hData?.matches || [],
    home.id,
    away.id
  );

  if (prediction) savePrediction(prediction, home, away, fixture);

  const explanation = buildHomeExplanation(
    prediction,
    home,
    away,
    safeHomeForm,
    safeAwayForm,
    homeSplit,
    awaySplit,
    h2hData?.matches || []
  );

  if (!explanation) return null;
  return { prediction, explanation };
}

async function loadHomePredictions(matches) {
  const upcoming = matches.filter(match =>
    !isFinished(match) &&
    (isLive(match) || new Date(match.fixture?.date).getTime() > Date.now()) &&
    match.fixture?.id
  );

  // Eyni oyunun əsas siyahıdakı və seçilmiş oyunlar bölməsindəki kartlarını birlikdə yenilə.
  for (let i = 0; i < upcoming.length; i += 2) {
    const batch = upcoming.slice(i, i + 2);

    await Promise.all(batch.map(async match => {
      const id = match.fixture?.id;

      // Football-Data.org oyunlarında ID-lər ilkin siyahıda olmur.
      // Seçilmiş kart üçün matç detalını soruşub Sportmonks komanda ID-lərini tap.
      if ((!match.teams?.home?.id || !match.teams?.away?.id) &&
          String(id).startsWith('fd-')) {
        try {
          const detailResponse = await fetch(apiUrl('/api/match/' + encodeURIComponent(String(id))));
          if (detailResponse.ok) {
            const detail = await detailResponse.json();
            if (detail.teams?.home?.id && detail.teams?.away?.id) {
              match.teams = detail.teams;
              match.fixture = { ...match.fixture, ...detail.fixture };
              match.provider = 'Sportmonks';
            }
          }
        } catch (mappingError) {
          console.warn('BOLQOL komanda uyğunlaşdırılması alınmadı:', id, mappingError);
        }
      }

      const getBoxes = () => [
        document.getElementById(`home-prediction-${id}`),
        document.getElementById(`key-prediction-${id}`)
      ].filter(Boolean).map(box => {
        box._bolqolMatch = match;
        return box;
      });

      let boxes = getBoxes();
      if (!boxes.length) return;

      if (!match.teams?.home?.id || !match.teams?.away?.id) {
        boxes.filter(box => box.classList.contains('key-match-prediction'))
          .forEach(box => {
            box.innerHTML = renderKeyMatchPrediction(null, match);
          });
        return;
      }

      if (homePredictionCache.has(id)) {
        boxes.forEach(box => renderPredictionIntoBox(box, homePredictionCache.get(id)));
        return;
      }

      try {
        // Vaxt limiti: provayder cavab verməsə, kart boş qalmasın.
        const result = await Promise.race([
          buildFixturePrediction(match),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Təhlil sorğusu vaxtında cavab vermədi')), 20000))
        ]);
        boxes = getBoxes();
        if (!boxes.length) return;

        homePredictionCache.set(id, result);
        boxes.forEach(box => renderPredictionIntoBox(box, result));

      } catch (error) {
        console.error('Ana səhifə proqnoz xətası:', id, error);
        boxes = getBoxes();
        boxes.forEach(box => {
          if (box.classList.contains('key-match-prediction')) {
            box.innerHTML = renderKeyMatchPrediction(null, box._bolqolMatch || {});
          } else {
            box.innerHTML = `
              <div style="font-weight:700;margin-bottom:8px">🧠 BOLQOL — İzahlı proqnoz</div>
              <div style="font-size:13px;color:#64748b">Statistik məlumatı əldə etmək mümkün olmadı.</div>
            `;
          }
        });
      }
    }));
  }
}

/* ƏTRAFLI PROQNOZ */

function probabilityRow(title, over, under, overLabel, underLabel) {
  return `
    <section class="prediction-metric-section">
      <h4 class="prediction-metric-heading">${esc(title)}</h4>
      <div class="prediction-metric-grid">
        <div class="prediction-metric-card prediction-over">
          <b>${over}%</b>
          <span>${esc(overLabel)}</span>
        </div>
        <div class="prediction-metric-card prediction-under">
          <b>${under}%</b>
          <span>${esc(underLabel)}</span>
        </div>
      </div>
    </section>
  `;
}

function renderPrediction(p, homeName, awayName) {
  if (!p) {
    return `
      <div class="prediction-panel prediction-empty">
        <h3>🤖 BOLQOL avtomatik proqnozu</h3>
        <p>Proqnoz üçün kifayət qədər qol statistikası yoxdur.</p>
      </div>
    `;
  }

  return `
    <div class="prediction-panel">
      <h3>🤖 BOLQOL avtomatik proqnozu</h3>

      <section class="prediction-metric-section">
        <h4 class="prediction-metric-heading">1X2 ehtimalları</h4>
        <div class="prediction-outcome-grid">
          <div class="prediction-outcome-card prediction-home">
            <b>${p.home}%</b>
            <strong>1</strong>
            <span>${esc(homeName)}</span>
          </div>
          <div class="prediction-outcome-card prediction-draw">
            <b>${p.draw}%</b>
            <strong>X</strong>
            <span>Heç-heçə</span>
          </div>
          <div class="prediction-outcome-card prediction-away">
            <b>${p.away}%</b>
            <strong>2</strong>
            <span>${esc(awayName)}</span>
          </div>
        </div>
      </section>

      <div class="prediction-goals-grid">
        ${probabilityRow('1.5 qol', p.over15, p.under15, 'ÜST 1.5', 'ALT 1.5')}
        ${probabilityRow('2.5 qol', p.over25, p.under25, 'ÜST 2.5', 'ALT 2.5')}
        ${probabilityRow('3.5 qol', p.over35, p.under35, 'ÜST 3.5', 'ALT 3.5')}
      </div>

      <section class="prediction-metric-section">
        <h4 class="prediction-metric-heading">Hər iki komanda qol vuracaq (BTTS)</h4>
        <div class="prediction-metric-grid">
          <div class="prediction-metric-card prediction-over">
            <b>${p.bttsYes}%</b><span>Bəli</span>
          </div>
          <div class="prediction-metric-card prediction-under">
            <b>${p.bttsNo}%</b><span>Xeyr</span>
          </div>
        </div>
      </section>

      <div class="prediction-score-card">
        <div class="prediction-score-main">
          <span>Ən ehtimallı hesab</span>
          <strong>${p.bestScore}</strong>
        </div>
        <div class="prediction-score-goals">
          <span>Gözlənilən qollar</span>
          <b>${p.homeGoals} - ${p.awayGoals}</b>
        </div>
      </div>

      <p class="prediction-disclaimer">
        Hesablama son forma, ev-səfər göstəriciləri
        ${p.h2hCount ? `və ${p.h2hCount} qarşılıqlı oyun` : ''}
        əsasında aparılır. Bu faizlər statistik ehtimallardır, nəticəyə zəmanət vermir.
      </p>
    </div>
  `;
}

/* H2H */

function formatMatchDate(date) {
  if (!date) return 'Tarix məlum deyil';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Tarix məlum deyil';

  return d.toLocaleDateString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Baku'
  });
}

function getH2HStats(matches, homeId) {
  let wins = 0, draws = 0, losses = 0, totalGoals = 0;

  matches.forEach(match => {
    const h = match.teams?.home || {};
    const a = match.teams?.away || {};
    const g = match.goals || {};

    if (g.home == null || g.away == null) return;

    const hg = Number(g.home);
    const ag = Number(g.away);
    totalGoals += hg + ag;

    if (String(h.id) === String(homeId)) {
      if (hg > ag) wins++;
      else if (ag > hg) losses++;
      else draws++;
    } else if (String(a.id) === String(homeId)) {
      if (ag > hg) wins++;
      else if (hg > ag) losses++;
      else draws++;
    }
  });

  return { wins, draws, losses, totalGoals, count: wins + draws + losses };
}

function renderH2H(data, home, away) {
  const matches = Array.isArray(data?.matches) ? data.matches : [];

  if (!matches.length) {
    return '<p>Bu komandaların əvvəlki qarşılaşmaları tapılmadı.</p>';
  }

  const s = getH2HStats(matches, home.id);

  return `
    <div style="padding:12px;border:1px solid #e3e8ef;border-radius:10px">
      <h4>Qarşılıqlı oyunların nəticələri</h4>
      <div style="display:flex;gap:7px;text-align:center;margin:12px 0">
        <div style="flex:1;background:#dcfce7;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${s.wins}</b>
          <div>Qələbə</div><small>${esc(home.name)}</small>
        </div>
        <div style="flex:1;background:#e2e8f0;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${s.draws}</b>
          <div>Heç-heçə</div>
        </div>
        <div style="flex:1;background:#fee2e2;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${s.losses}</b>
          <div>Məğlubiyyət</div><small>${esc(away.name)}</small>
        </div>
      </div>

      <p>Oyun sayı: ${s.count} · Ümumi qollar: ${s.totalGoals}</p>
      <h4>Son qarşılaşmalar</h4>

      ${matches.map(match => {
        const h = match.teams?.home || {};
        const a = match.teams?.away || {};
        const g = match.goals || {};

        return `
          <div style="display:flex;justify-content:space-between;gap:8px;padding:10px 0;border-bottom:1px solid #eee;font-size:13px">
            <div style="flex:1">
              <div>${esc(h.name)}</div>
              <div style="color:#64748b;margin-top:4px">${esc(a.name)}</div>
            </div>
            <strong>${g.home ?? '-'} : ${g.away ?? '-'}</strong>
            <small>${formatMatchDate(match.fixture?.date)}</small>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

/* KOMANDA FORMASI + EV/SƏFƏR + İZAHLI PROQNOZ */

async function loadTeamForm(home, away, fixture) {
  const box = document.getElementById('team-form-content');
  if (!box) return;

  if (!home?.id || !away?.id) {
    box.innerHTML = '<p>Komanda məlumatları tapılmadı.</p>';
    return;
  }

  box.innerHTML = '<p>Komanda statistikaları yüklənir...</p>';

  try {
    const urls = [
      `/api/team-form/${home.id}`,
      `/api/team-form/${away.id}`,
      `/api/team-splits/${home.id}`,
      `/api/team-splits/${away.id}`,
      `/api/h2h/${home.id}/${away.id}`
    ];

    const responses = await Promise.all(urls.map(url => fetch(apiUrl(url))));

    const data = await Promise.all(
      responses.map(async response => {
        if (!response.ok) return null;
        return response.json();
      })
    );

    const h = data[0];
    const a = data[1];
    const homeSplits = data[2];
    const awaySplits = data[3];
    const h2hData = data[4];

    // Bir endpoint xətası digər statistik mənbələrdən proqnoz qurulmasına mane olmasın.
    const homeForm = h || { team: home.name, matches: [] };
    const awayForm = a || { team: away.name, matches: [] };
    const homeMatches = homeForm.matches || [];
    const awayMatches = awayForm.matches || [];
    const h2hMatches = h2hData?.matches || [];

    const homeSplit = homeSplits?.home || null;
    const awaySplit = awaySplits?.away || null;

    const homeGoals = getFormGoals(homeMatches);
    const awayGoals = getFormGoals(awayMatches);

    const h2h = getH2HGoalAverages(
      h2hMatches,
      home.id,
      away.id
    );

    const points = matches => (matches || []).reduce(
      (sum, match) => sum +
        (match.result === 'W' ? 3 :
         match.result === 'D' ? 1 : 0),
      0
    );

    const homePoints = points(homeMatches);
    const awayPoints = points(awayMatches);

    const prediction = calculatePrediction(
      homeMatches,
      awayMatches,
      homeSplit,
      awaySplit,
      h2hMatches,
      home.id,
      away.id
    );

    if (prediction && fixture) {
      savePrediction(prediction, home, away, fixture);
    }

    const explanations = [];

    if (homePoints > awayPoints + 2) {
      explanations.push(
        `${home.name} son oyunlarda daha yaxşı nəticə göstərib. Ev sahibi son oyunlardan ${homePoints} xal, qonaq komanda isə ${awayPoints} xal toplayıb.`
      );
    } else if (awayPoints > homePoints + 2) {
      explanations.push(
        `${away.name} son oyunlarda daha yaxşı nəticə göstərib. Qonaq komanda son oyunlardan ${awayPoints} xal, ev sahibi isə ${homePoints} xal toplayıb.`
      );
    } else {
      explanations.push(
        `Son oyunların nəticələrinə əsasən komandaların forması yaxındır. ${home.name} ${homePoints}, ${away.name} isə ${awayPoints} xal toplayıb.`
      );
    }

    if (homeGoals && awayGoals) {
      explanations.push(
        `${home.name} son ${homeGoals.count} oyunda orta hesabla ${homeGoals.scored.toFixed(2)} qol vurub və ${homeGoals.conceded.toFixed(2)} qol buraxıb. ${away.name} son ${awayGoals.count} oyunda orta hesabla ${awayGoals.scored.toFixed(2)} qol vurub və ${awayGoals.conceded.toFixed(2)} qol buraxıb.`
      );
    } else {
      explanations.push(
        'Komandaların son oyunları üzrə qol statistikası tam deyil.'
      );
    }

    if (homeSplit?.played) {
      explanations.push(
        `${home.name} öz meydanında ${homeSplit.played} oyun keçirib: ${homeSplit.wins} qələbə, ${homeSplit.draws} heç-heçə və ${homeSplit.losses} məğlubiyyət. Orta vurduğu qol: ${Number(homeSplit.averageScored).toFixed(2)}.`
      );
    } else {
      explanations.push(
        `${home.name} komandasının ev oyunları üzrə statistik məlumatı kifayət deyil.`
      );
    }

    if (awaySplit?.played) {
      explanations.push(
        `${away.name} səfərdə ${awaySplit.played} oyun keçirib: ${awaySplit.wins} qələbə, ${awaySplit.draws} heç-heçə və ${awaySplit.losses} məğlubiyyət. Orta vurduğu qol: ${Number(awaySplit.averageScored).toFixed(2)}.`
      );
    } else {
      explanations.push(
        `${away.name} komandasının səfər oyunları üzrə statistik məlumatı kifayət deyil.`
      );
    }

    if (h2h) {
      explanations.push(
        `Komandaların ${h2h.count} qarşılıqlı oyununda orta qol göstəricisi ${h2h.home.toFixed(2)} : ${h2h.away.toFixed(2)} olub.`
      );
    } else {
      explanations.push(
        'Qarşılıqlı oyunlar üzrə kifayət qədər statistik məlumat yoxdur.'
      );
    }

    let finalExplanation =
      'Proqnoz üçün kifayət qədər statistik məlumat yoxdur.';

    if (prediction) {
      const outcomes = [
        { label: '1', name: home.name, value: prediction.home },
        { label: 'X', name: 'Heç-heçə', value: prediction.draw },
        { label: '2', name: away.name, value: prediction.away }
      ].sort((x, y) => y.value - x.value);

      finalExplanation =
        `Ən yüksək ehtimal ${outcomes[0].label} — ${outcomes[0].name} nəticəsinə verilir. Ehtimal: ${outcomes[0].value}%.`;

      explanations.push(
        `Modelin hesabladığı ən ehtimallı hesab ${prediction.bestScore}-dir. Gözlənilən qollar ${prediction.homeGoals} : ${prediction.awayGoals}-dir.`
      );

      explanations.push(
        `2.5 qol üzrə ÜST ehtimalı ${prediction.over25}%, ALT ehtimalı ${prediction.under25}%-dir. Hər iki komandanın qol vurması ehtimalı ${prediction.bttsYes}%-dir.`
      );
    }

    const sourceCount = [
      homeGoals && awayGoals,
      homeSplit?.played,
      awaySplit?.played,
      h2h
    ].filter(Boolean).length;

    const coverage = sourceCount >= 4
      ? 'Geniş statistik məlumat'
      : sourceCount === 3
        ? 'Yaxşı statistik məlumat'
        : sourceCount === 2
          ? 'Məhdud statistik məlumat'
          : 'Az statistik məlumat';

    box.innerHTML = `
      <section style="
        margin-top:18px;
        padding:16px;
        background:#fff;
        border:1px solid #dce4ee;
        border-radius:12px;
      ">
        <h3>🧠 BOLQOL — İzahlı proqnoz</h3>

        <p style="font-size:13px;color:#64748b">
          ${coverage} · ${sourceCount}/4 statistik göstərici
        </p>

        ${explanations.map((item, index) => `
          <div style="
            padding:11px 0;
            border-bottom:1px solid #edf0f4;
            line-height:1.6;
          ">
            <strong>${index + 1}.</strong>
            ${esc(item)}
          </div>
        `).join('')}

        <div style="
          margin-top:15px;
          padding:14px;
          background:#edf4ff;
          border-radius:9px;
        ">
          <strong>Yekun qiymətləndirmə</strong>
          <p style="margin:8px 0 0">
            ${esc(finalExplanation)}
          </p>
        </div>

        <p style="margin-top:12px;font-size:12px;color:#64748b">
          Təhlil mövcud statistik məlumatlara əsaslanır.
          Proqnoz nəticəyə zəmanət vermir.
        </p>
      </section>

      <h3>📊 Son 5 oyun</h3>

      ${renderTeamForm(homeForm, home.name)}
      ${renderTeamForm(awayForm, away.name)}

      <h3>🏟️ Ev və səfər statistikası</h3>

      ${renderSplitStats(`${home.name} — ev oyunları`, homeSplit)}
      ${renderSplitStats(`${away.name} — səfər oyunları`, awaySplit)}

      <div style="
        padding:14px;
        background:#fff;
        border:1px solid #e3e8ef;
        border-radius:10px;
        margin-bottom:14px
      ">
        <h3>⚔️ H2H — Qarşılıqlı oyunlar</h3>
        ${h2hData
          ? renderH2H(h2hData, home, away)
          : '<p>Qarşılıqlı oyun məlumatı əldə edilmədi.</p>'}
      </div>

      ${renderPrediction(prediction, home.name, away.name)}


    `;

  } catch (error) {
    console.error('İzahlı proqnoz xətası:', error);

    box.innerHTML = `
      <p>Komanda statistikalarını hazırda əldə etmək mümkün olmadı.</p>
      <small>Bir qədər sonra yenidən yoxlayın.</small>
    `;
  }
}

/* MATÇIN ƏTRAFLI SƏHİFƏSİ */

function renderDetails(data) {
  const home = data.teams?.home || {};
  const away = data.teams?.away || {};
  const goals = data.goals || {};

  matchesBox.innerHTML = `
    <div style="margin-bottom:15px">
      <button id="back-to-matches">← Oyunlara qayıt</button>
    </div>

    <div class="league-group" style="padding:16px">
      <div style="text-align:center;color:#718096;font-size:13px">
        ${esc(data.league?.country)} · ${esc(data.league?.name)}
      </div>

      <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;text-align:center;padding:18px 0">
        <div>${teamHTML(home)}</div>
        <strong style="font-size:25px">${goals.home ?? '-'} : ${goals.away ?? '-'}</strong>
        <div>${teamHTML(away)}</div>
      </div>

      <div style="text-align:center;color:#718096;font-size:12px">
        ${esc(data.fixture?.status?.long || 'Matç statistikası')}
      </div>
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>🧠 BOLQOL — İzahlı proqnoz</h3>
      <div id="detail-bolqol-explanation">Komandaların statistikası əsasında təhlil hazırlanır...</div>
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>📊 Komandaların statistikası və analiz</h3>
      <div id="team-form-content">Yüklənir...</div>
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>Matç statistikası</h3>
      ${renderStatistics(data.statistics)}
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>⚽ Matç hadisələri</h3>
      ${renderEvents(data.events)}
    </div>
  `;

  loadDetailBolqolPrediction(data);
  loadTeamForm(home, away, data.fixture);
}

async function loadDetailBolqolPrediction(match) {
  const box = document.getElementById('detail-bolqol-explanation');
  if (!box) return;
  try {
    const result = await buildFixturePrediction(match);
    const currentBox = document.getElementById('detail-bolqol-explanation');
    if (!currentBox) return;
    if (!result) {
      currentBox.innerHTML = '<p class="empty">Bu oyun üçün etibarlı izahlı proqnoz hazırlamağa kifayət qədər statistik məlumat yoxdur.</p>';
      return;
    }
    const homeName = match.teams?.home?.name || 'Ev sahibi';
    const awayName = match.teams?.away?.name || 'Qonaq';
    currentBox.innerHTML =
      (result.prediction ? renderPrediction(result.prediction, homeName, awayName) : '') +
      (result.explanation
        ? '<p class="key-prediction-explanation" style="line-height:1.65;margin-top:12px">' + esc(result.explanation) + '</p>'
        : '');
  } catch (error) {
    console.warn('BOLQOL izahlı proqnoz yüklənmədi:', error);
    const currentBox = document.getElementById('detail-bolqol-explanation');
    if (currentBox) currentBox.innerHTML = '<p class="empty">İzahlı proqnozu hazırda əldə etmək mümkün olmadı.</p>';
  }
}

async function loadSportApiTeamAnalysis(home, away) {
  const box = document.getElementById('sportapi-team-analysis');
  if (!box) return;

  const buildCard = (data, team) => {
    const teamId = String(team.id);
    const finished = (data?.matches || []).filter(m =>
      ['FT', 'AET', 'PEN', 'PENS'].includes(String(m.status || '').toUpperCase()) &&
      m.home_score != null && m.away_score != null &&
      (String(m.home_id) === teamId || String(m.away_id) === teamId)
    ).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 5);

    if (!finished.length) return '<section class="team-form-card"><h4 class="team-form-heading">' + esc(team.name) + '</h4><p class="team-form-empty">Son oyun məlumatı tapılmadı.</p></section>';

    let wins = 0, draws = 0, losses = 0, scored = 0, conceded = 0;
    const rows = finished.map(m => {
      const isHome = String(m.home_id) === teamId;
      const own = Number(isHome ? m.home_score : m.away_score);
      const opp = Number(isHome ? m.away_score : m.home_score);
      scored += own;
      conceded += opp;
      const result = own > opp ? 'W' : own < opp ? 'L' : 'D';
      if (result === 'W') wins++;
      else if (result === 'L') losses++;
      else draws++;
      const opponent = isHome ? m.away_team : m.home_team;
      const label = result === 'W' ? 'Qələbə' : result === 'D' ? 'Heç-heçə' : 'Məğlubiyyət';
      const cls = result === 'W' ? 'win' : result === 'D' ? 'draw' : 'loss';
      return '<div class="team-form-row"><span class="team-form-index">' + formatMatchDate(m.date) + '</span><span class="team-form-opponent">' + esc(opponent || 'Rəqib') + '</span><strong class="team-form-score">' + own + ' : ' + opp + '</strong><span class="team-form-result ' + cls + '">' + label + '</span></div>';
    }).join('');

    return '<section class="team-form-card">' +
      '<div class="team-form-header"><h4 class="team-form-heading">' + esc(team.name) + '</h4><span class="team-form-caption">Son ' + finished.length + ' oyun</span></div>' +
      '<div class="team-form-summary">' +
      '<div class="team-form-stat win"><strong>' + wins + '</strong><span>Qələbə</span></div>' +
      '<div class="team-form-stat draw"><strong>' + draws + '</strong><span>Heç-heçə</span></div>' +
      '<div class="team-form-stat loss"><strong>' + losses + '</strong><span>Məğlubiyyət</span></div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0">' +
      '<div style="background:#f1f5f9;padding:10px;border-radius:8px"><small>Vurulan qollar</small><strong style="display:block;font-size:19px">' + scored + '</strong></div>' +
      '<div style="background:#f1f5f9;padding:10px;border-radius:8px"><small>Buraxılan qollar</small><strong style="display:block;font-size:19px">' + conceded + '</strong></div></div>' +
      '<div class="team-form-list">' + rows + '</div></section>';
  };

  box.innerHTML = '<p>Komandaların son oyunları yüklənir...</p>';
  try {
    const ids = [home.id, away.id];
    const responses = await Promise.all(ids.map(id => fetch(apiUrl('/api/sportapi/team/' + id))));
    const data = await Promise.all(responses.map(async r => r.ok ? r.json() : null));
    box.innerHTML = buildCard(data[0], home) + buildCard(data[1], away);
  } catch (error) {
    console.error('SportAPI komanda analizi xətası:', error);
    box.innerHTML = '<p class="empty">Komandaların son oyun məlumatlarını əldə etmək mümkün olmadı.</p>';
  }
}

function renderSportApiDetails(match, statistics) {
  const home = match.teams?.home || {};
  const away = match.teams?.away || {};
  const goals = match.goals || {};
  const stats = statistics?.statistics || null;
  const labels = {
    shots: 'Ümumi zərbələr',
    shots_on_target: 'Qapıya dəqiq zərbələr',
    shots_off_target: 'Qapıdan kənar zərbələr',
    fouls: 'Faullar',
    total_passes: 'Ötürmələr',
    pass_accuracy: 'Ötürmə dəqiqliyi (%)',
    tackles: 'Müdafiə müdaxilələri',
    tackle_success: 'Müdaxilələrin uğuru (%)',
    saves: 'Qapıçının seyvləri',
    yellow_cards: 'Sarı vərəqələr',
    red_cards: 'Qırmızı vərəqələr',
    corners: 'Künc zərbələri',
    possession: 'Topa sahibolma (%)'
  };

  let statsHtml = '<p class="empty">Bu oyun üçün statistika hələ mövcud deyil.</p>';
  if (stats && stats.home && stats.away) {
    const rows = Object.keys(labels).filter(key =>
      stats.home[key] != null || stats.away[key] != null
    );
    if (rows.length) {
      statsHtml = rows.map(key => `
        <div class="sportapi-stat-row">
          <strong>${esc(stats.home[key] ?? '-')}</strong>
          <span style="font-size:13px;color:#64748b">${labels[key]}</span>
          <strong>${esc(stats.away[key] ?? '-')}</strong>
        </div>
      `).join('');
    }
  }

  matchesBox.innerHTML = `
    <div style="margin-bottom:15px">
      <button id="back-to-matches">← Oyunlara qayıt</button>
    </div>
    <div class="league-group" style="padding:16px">
      <div style="text-align:center;color:#718096;font-size:13px">${esc(match.league?.name || '')}</div>
      <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;text-align:center;padding:18px 0">
        <div>${teamHTML(home)}</div>
        <strong style="font-size:25px">${goals.home ?? '-'} : ${goals.away ?? '-'}</strong>
        <div>${teamHTML(away)}</div>
      </div>
      <div style="text-align:center;color:#718096;font-size:12px">${esc(match.fixture?.status?.long || 'Matç statistikası')}</div>
    </div>
    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>🧠 BOLQOL — İzahlı proqnoz</h3>
      <div id="sportapi-match-prediction">Proqnoz hesablanır...</div>
    </div>
    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>📊 Matç statistikası</h3>
      <div style="display:grid;grid-template-columns:1fr 1.5fr 1fr;gap:8px;text-align:center;font-size:12px;color:#64748b;padding:8px 0">
        <strong>${esc(home.name)}</strong><span>Göstərici</span><strong>${esc(away.name)}</strong>
      </div>
      ${statsHtml}
      <p style="font-size:11px;color:#94a3b8;margin-top:12px">Mənbə: SportAPI</p>
    </div>
    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>📊 Komandaların son 5 oyunu</h3>
      <div id="sportapi-team-analysis">Yüklənir...</div>
      <p style="font-size:11px;color:#94a3b8;margin-top:12px">Mənbə: SportAPI</p>
    </div>
  `;
  loadSportApiTeamAnalysis(home, away);
  loadSportApiMatchPrediction(match);
}

async function loadSportApiMatchPrediction(match) {
  const box = document.getElementById('sportapi-match-prediction');
  if (!box) return;
  try {
    const result = await buildSportApiFixtureAnalysis(match);
    if (!document.getElementById('sportapi-match-prediction')) return;
    box.innerHTML = result?.prediction
      ? renderPrediction(result.prediction, match.teams?.home?.name || 'Ev sahibi', match.teams?.away?.name || 'Qonaq') +
        '<p style="font-size:12px;line-height:1.5;color:#64748b;margin-top:10px">' + esc(cleanPublicAnalysisText(result.explanation || '')) + '</p>'
      : '<p>Bu oyun üçün etibarlı proqnoz hesablamağa kifayət qədər komanda statistikası yoxdur.</p>';
  } catch (error) {
    console.warn('SportAPI matç proqnozu yüklənmədi:', error);
    box.innerHTML = '<p>Proqnoz məlumatını hazırda əldə etmək mümkün olmadı.</p>';
  }
}

async function loadMatchDetails(id) {
  if (!id) return;

  showingDetails = true;
  const current = ++requestNumber;

  matchesBox.innerHTML = '<div class="empty">Matç məlumatları yüklənir...</div>';

  try {
    const selectedMatch = matchesById.get(String(id));
    if (selectedMatch?.provider === 'SportAPI') {
      const sportApiId = selectedMatch.sportApiId || String(id).replace(/^sp-/, '');
      const response = await fetch(apiUrl(`/api/sportapi/stats/${sportApiId}`));
      if (!response.ok) throw new Error('SportAPI statistikası tapılmadı');
      const statistics = await response.json();
      if (current !== requestNumber) return;
      renderSportApiDetails(selectedMatch, statistics);
      return;
    }

    const response = await fetch(apiUrl(`/api/match/${id}`));
    if (!response.ok) throw new Error('Matç tapılmadı');

    const data = await response.json();

    if (current !== requestNumber) return;
    renderDetails(data);

  } catch (error) {
    if (current !== requestNumber) return;

    matchesBox.innerHTML = `
      <button id="back-to-matches">← Oyunlara qayıt</button>
      <div class="empty">Matç məlumatlarını yükləmək mümkün olmadı.</div>
    `;
  }
}

/* OYUNLARI YÜKLƏ */

async function loadMatches() {
  if (showingDetails) return;

  statusBox.textContent = 'Oyunlar yüklənir...';

  try {
    // Provayderlərdən biri cavab verməsə, digərlərinin oyunlarını yenə göstər.
    const [sportmonksResponse, footballDataResponse, sportApiResponse, liveResponse] = await Promise.all([
      fetch(apiUrl(`/api/fixtures?date=${selectedDate}`)).catch(() => null),
      fetch(apiUrl(`/api/football-data/matches?date=${selectedDate}`)).catch(() => null),
      fetch(apiUrl(`/api/sportapi/matches?date=${selectedDate}`)).catch(() => null),
      fetch(apiUrl('/api/live'), { cache: 'no-store' }).catch(() => null)
    ]);

    const readMatches = async response => {
      if (!response || !response.ok) return [];
      try {
        const data = await response.json();
        return Array.isArray(data) ? data : Array.isArray(data.matches) ? data.matches : [];
      } catch (_) {
        return [];
      }
    };

    const [sportmonksMatches, footballDataRaw, sportApiRaw, liveRaw] = await Promise.all([
      readMatches(sportmonksResponse),
      readMatches(footballDataResponse),
      readMatches(sportApiResponse),
      readMatches(liveResponse)
    ]);

    if (!sportmonksResponse?.ok && !footballDataResponse?.ok && !sportApiResponse?.ok) {
      throw new Error('Heç bir oyun serveri cavab vermədi');
    }
    let footballDataMatches = [];

    if (footballDataResponse?.ok) {
      footballDataMatches = footballDataRaw.map(match => ({
        provider: 'Football-Data.org',
        fixture: {
          id: `fd-${match.id}`,
          date: match.utcDate,
          status: {
            short: ({
              TIMED: 'NS',
              SCHEDULED: 'NS',
              IN_PLAY: 'LIVE',
              PAUSED: 'HT',
              FINISHED: 'FT',
              POSTPONED: 'PST',
              CANCELLED: 'CANC'
            })[match.status] || 'NS',
            long: match.status
          }
        },
        teams: {
          home: { id: null, name: match.homeTeam, logo: '' },
          away: { id: null, name: match.awayTeam, logo: '' }
        },
        goals: {
          home: match.score?.home ?? null,
          away: match.score?.away ?? null
        },
        league: {
          id: match.competitionCode,
          name: match.competition,
          country: ''
        }
      }));
    }

    let sportApiMatches = [];
    if (sportApiResponse?.ok) {
      const existing = new Set(sportmonksMatches.map(match =>
        `${String(match.teams?.home?.name || '').toLowerCase()}|${String(match.teams?.away?.name || '').toLowerCase()}`
      ));
      sportApiMatches = sportApiRaw.filter(match => {
        const key = `${String(match.teams?.home?.name || '').toLowerCase()}|${String(match.teams?.away?.name || '').toLowerCase()}`;
        return !existing.has(key);
      });
    }

    const allMatches = [...sportmonksMatches, ...sportApiMatches, ...footballDataMatches]
      .sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date));

    // Əsas kartları yalnız seçilmiş günlə məhdudlaşdırma:
    // növbəti 7 günün oyunlarını bir tarix-aralığı sorğusu ilə əlavə et.
    const rangeStart = new Date(selectedDate + 'T12:00:00Z');
    rangeStart.setUTCDate(rangeStart.getUTCDate() + 1);
    const rangeEnd = new Date(rangeStart);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 13);
    const toIsoDate = date => [
      date.getUTCFullYear(),
      String(date.getUTCMonth() + 1).padStart(2, '0'),
      String(date.getUTCDate()).padStart(2, '0')
    ].join('-');
    const upcomingFrom = toIsoDate(rangeStart);
    const upcomingTo = toIsoDate(rangeEnd);

    if (upcomingKeyMatchesCache.from !== upcomingFrom ||
        upcomingKeyMatchesCache.to !== upcomingTo ||
        Date.now() - upcomingKeyMatchesCache.time > 5 * 60 * 1000) {
      try {
        // Sportmonks interval sorğusuna əlavə olaraq SportAPI-dən hər günün
        // oyunlarını topla. Beləliklə, bir provayderdə olmayan oyunlar da kartlara düşür.
        const upcomingResponse = await fetch(
          apiUrl(`/api/key-fixtures?from=${upcomingFrom}&to=${upcomingTo}`),
          { cache: 'no-store' }
        ).catch(() => null);
        const sportmonksUpcoming = upcomingResponse?.ok
          ? await upcomingResponse.json().catch(() => [])
          : [];

        const dates = [];
        for (let day = new Date(rangeStart); day <= rangeEnd; day.setDate(day.getDate() + 1)) {
          dates.push(toIsoDate(day));
        }

        const sportApiUpcoming = [];
        for (let i = 0; i < dates.length; i += 4) {
          const batch = dates.slice(i, i + 4);
          const results = await Promise.all(batch.map(async date => {
            try {
              const response = await fetch(
                apiUrl(`/api/sportapi/matches?date=${date}&scope=all`),
                { cache: 'no-store' }
              );
              if (!response.ok) return [];
              const data = await response.json();
              return Array.isArray(data.matches) ? data.matches : [];
            } catch (_) {
              return [];
            }
          }));
          sportApiUpcoming.push(...results.flat());
        }

        const combinedUpcoming = [
          ...(Array.isArray(sportmonksUpcoming) ? sportmonksUpcoming : []),
          ...sportApiUpcoming
        ];
        const seenUpcoming = new Set();
        const uniqueUpcoming = combinedUpcoming.filter(match => {
          const date = String(match.fixture?.date || '').slice(0, 10);
          const home = String(match.teams?.home?.name || '').trim().toLowerCase();
          const away = String(match.teams?.away?.name || '').trim().toLowerCase();
          const key = `${date}|${home}|${away}`;
          if (!date || !home || !away || seenUpcoming.has(key)) return false;
          seenUpcoming.add(key);
          return true;
        });

        upcomingKeyMatchesCache = {
          time: Date.now(),
          from: upcomingFrom,
          to: upcomingTo,
          matches: uniqueUpcoming
        };
      } catch (_) {
        upcomingKeyMatchesCache = {
          time: Date.now(),
          from: upcomingFrom,
          to: upcomingTo,
          matches: []
        };
      }
    }

    const featuredMatches = [...allMatches, ...upcomingKeyMatchesCache.matches];
    renderMatches(allMatches, featuredMatches);
    // Canlı oyunları seçilmiş günün matçlarından asılı saxlamırıq.
    renderLiveGames(liveResponse?.ok ? liveRaw : allMatches.filter(isLive));

    statusBox.textContent = `${selectedDate} · ${allMatches.length} oyun`;

  } catch (error) {
    statusBox.textContent = 'Məlumat yüklənmədi';
    matchesBox.innerHTML = '<div class="empty">Serverlə əlaqə yaratmaq mümkün olmadı.</div>';
  }
}

/* DÜYMƏLƏR VƏ HADİSƏLƏR */

matchesBox.addEventListener('click', event => {
  const back = event.target.closest('#back-to-matches');

  if (back) {
    showingDetails = false;
    requestNumber++;
    loadMatches();
    return;
  }

  const toggle = event.target.closest('.league-toggle');

  if (toggle) {
    const target = document.getElementById(toggle.dataset.target);

    if (target) {
      target.hidden = !target.hidden;
      toggle.classList.toggle('collapsed', target.hidden);
      toggle.setAttribute('aria-expanded', String(!target.hidden));
    }

    return;
  }

  const card = event.target.closest('.match');

  if (card) {
    if (String(card.dataset.matchId).startsWith('fd-')) return;
    loadMatchDetails(card.dataset.matchId);
  }
});

liveNavButton?.addEventListener('click', () => {
  if (!liveGamesPanel) return;
  const willOpen = liveGamesPanel.hidden;
  liveGamesPanel.hidden = !willOpen;
  liveNavButton.setAttribute('aria-expanded', String(willOpen));
  liveNavButton.classList.toggle('active', willOpen);
  if (willOpen) {
    document.getElementById('games')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    loadLiveMatchProgress(window.currentLiveMatches || []);
  }
});

refreshButton?.addEventListener('click', loadMatches);

todayButton?.addEventListener('click', () => {
  selectedDate = getDate(0);
  showingDetails = false;
  todayButton.classList.add('active');
  tomorrowButton?.classList.remove('active');
  loadMatches();
});

tomorrowButton?.addEventListener('click', () => {
  selectedDate = getDate(1);
  showingDetails = false;
  tomorrowButton.classList.add('active');
  todayButton?.classList.remove('active');
  loadMatches();
});

const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();

loadMatches();

if (refreshTimer) clearInterval(refreshTimer);

refreshTimer = setInterval(() => {
  if (!document.hidden && !showingDetails) loadMatches();
}, 30000);
