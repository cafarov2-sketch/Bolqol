
const matchesBox = document.getElementById('matches');
const statusBox = document.getElementById('status');
const refreshButton = document.getElementById('refresh');
const todayButton = document.getElementById('today');
const tomorrowButton = document.getElementById('tomorrow');

let selectedDate = localDate(0);
let lastMatches = [];
let showingDetails = false;
let refreshTimer = null;
let detailRequest = 0;

function localDate(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function getTeam(match, side) {
  return match?.[side] ||
    match?.participants?.find(p =>
      p?.meta?.location === side
    ) || {};
}

function getTeamName(team) {
  return team?.name || team?.team_name || 'Naməlum';
}

function getTeamLogo(team) {
  return team?.logo || team?.image_path || team?.logo_path || '';
}

function teamHTML(team) {
  const name = getTeamName(team);
  const logo = getTeamLogo(team);

  return `
    <span class="team">
      ${logo
        ? `<img class="team-logo" src="${escapeHTML(logo)}" alt="" onerror="this.style.display='none'">`
        : `<span class="team-fallback">${escapeHTML(name.slice(0, 2).toUpperCase())}</span>`
      }
      <span>${escapeHTML(name)}</span>
    </span>
  `;
}

function isLive(match) {
  const status = String(
    match?.status?.short ||
    match?.state?.state ||
    match?.status ||
    ''
  ).toUpperCase();

  return [
    'LIVE', '1H', '2H', 'HT', 'ET', 'P', 'INPLAY',
    'IN_PLAY', 'BREAK'
  ].includes(status);
}

function matchStatus(match) {
  const status = match?.status || {};
  const short = String(status.short || status.state || status || '').toUpperCase();

  if (isLive(match)) {
    const minute = match?.minute ?? match?.state?.minute ??
      match?.time?.minute ?? '';
    return `<span class="live-label">🔴 CANLI ${minute ? `${escapeHTML(minute)}'` : ''}</span>`;
  }

  if (['FT', 'AET', 'PEN', 'FINISHED'].includes(short)) {
    return '<span class="finished-label">Bitib</span>';
  }

  if (['NS', 'NOT_STARTED', 'SCHEDULED'].includes(short)) {
    return `<span class="match-time">${formatTime(match?.date || match?.starting_at)}</span>`;
  }

  return `<span class="match-time">${escapeHTML(status.long || short || 'Gözlənilir')}</span>`;
}

function formatTime(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('az-AZ', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Baku'
  });
}

function getGoals(match, side) {
  if (match?.goals?.[side] !== undefined) return match.goals[side];
  if (match?.scores?.[side] !== undefined) return match.scores[side];
  if (match?.[`${side}_score`] !== undefined) return match[`${side}_score`];

  const score = match?.scores?.find?.(s =>
    s?.score?.participant === side &&
    ['CURRENT', '2ND_HALF', 'FULLTIME'].includes(s?.description)
  );

  return score?.score?.goals ?? '-';
}

function renderMatch(match) {
  const home = getTeam(match, 'home');
  const away = getTeam(match, 'away');
  const homeGoals = getGoals(match, 'home');
  const awayGoals = getGoals(match, 'away');
  const id = match?.id || match?.fixture_id;

  return `
    <div class="match-card" data-match-id="${escapeHTML(id)}">
      <div class="match-league">
        ${escapeHTML(match?.league?.name || match?.league_name || '')}
      </div>
      <div class="match-content">
        <div class="match-team home-team">${teamHTML(home)}</div>
        <div class="match-score">
          <strong>${escapeHTML(homeGoals)}</strong>
          <span>:</span>
          <strong>${escapeHTML(awayGoals)}</strong>
          ${matchStatus(match)}
        </div>
        <div class="match-team away-team">${teamHTML(away)}</div>
      </div>
      <div class="match-more">Matç statistikası <span>›</span></div>
    </div>
  `;
}

function renderMatches(matches) {
  lastMatches = Array.isArray(matches) ? matches : [];

  if (!lastMatches.length) {
    matchesBox.innerHTML = '<div class="empty-state">Bu tarix üçün oyun tapılmadı.</div>';
    return;
  }

  const live = lastMatches.filter(isLive);
  const others = lastMatches.filter(m => !isLive(m));

  let html = '';

  if (live.length) {
    html += `
      <section class="league-section">
        <h3 class="league-heading">🔴 CANLI OYUNLAR</h3>
        <div class="league-matches">
          ${live.map(renderMatch).join('')}
        </div>
      </section>
    `;
  }

  const groups = {};

  others.forEach(match => {
    const league = match?.league?.name || match?.league_name || 'Digər oyunlar';
    if (!groups[league]) groups[league] = [];
    groups[league].push(match);
  });

  Object.keys(groups).sort((a, b) => a.localeCompare(b, 'az')).forEach(league => {
    const safeId = 'league-' + Object.keys(groups).indexOf(league);

    html += `
      <section class="league-section">
        <h3 class="league-heading" data-league="${safeId}">
          <span>${escapeHTML(league)}</span>
          <span class="league-arrow">⌄</span>
        </h3>
        <div class="league-matches" id="${safeId}">
          ${groups[league].map(renderMatch).join('')}
        </div>
      </section>
    `;
  });

  matchesBox.innerHTML = html;
}

function translateStat(name) {
  const translations = {
    'Ball Possession': 'Topa sahib olma',
    'Possession': 'Topa sahib olma',
    'Corner Kicks': 'Künc zərbələri',
    'Corners': 'Künc zərbələri',
    'Yellow Cards': 'Sarı vərəqələr',
    'Red Cards': 'Qırmızı vərəqələr',
    'Total Shots': 'Ümumi zərbələr',
    'Shots Total': 'Ümumi zərbələr',
    'Shots on Goal': 'Qapıya dəqiq zərbələr',
    'Shots on Target': 'Qapıya dəqiq zərbələr',
    'Shots Off Goal': 'Qapıdan kənar zərbələr',
    'Fouls': 'Qayda pozuntuları',
    'Offsides': 'Ofsaydlar',
    'Goalkeeper Saves': 'Qapıçının seyvləri',
    'Saves': 'Qapıçının seyvləri',
    'Total Passes': 'Ümumi ötürmələr',
    'Passes': 'Ötürmələr',
    'Passes Accurate': 'Dəqiq ötürmələr',
    'Pass Accuracy': 'Ötürmə dəqiqliyi',
    'Expected Goals': 'Gözlənilən qollar',
    'Goals': 'Qollar',
    'Assists': 'Qol ötürmələri',
    'Successful Dribbles Percentage': 'Uğurlu driblinq',
    'Dribbles': 'Driblinqlər',
    'Tackles': 'Top alma',
    'Blocked Shots': 'Bloklanan zərbələr',
    'Hit Woodwork': 'Dirəyə dəyən zərbələr'
  };

  return translations[name] || translations[String(name).trim()] || name;
}

function isPercentage(name) {
  return /possession|percentage|accuracy/i.test(name);
}

function statNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  const number = parseFloat(String(value).replace('%', '').replace(',', '.'));
  return Number.isFinite(number) ? number : 0;
}

function statBar(name, home, away) {
  const h = statNumber(home);
  const a = statNumber(away);
  const total = h + a;
  const hp = total > 0 ? h / total * 100 : 50;
  const ap = total > 0 ? a / total * 100 : 50;

  const suffix = isPercentage(name) ? '%' : '';

  return `
    <div class="stat-row">
      <div class="stat-values">
        <strong>${escapeHTML(home ?? '-')} ${suffix}</strong>
        <span>${escapeHTML(translateStat(name))}</span>
        <strong>${escapeHTML(away ?? '-')} ${suffix}</strong>
      </div>
      <div class="stat-bars">
        <div class="stat-bar-home"><span style="width:${hp}%"></span></div>
        <div class="stat-bar-away"><span style="width:${ap}%"></span></div>
      </div>
    </div>
  `;
}

function getStat(stats, id, side) {
  const item = (stats || []).find(s =>
    Number(s?.type?.id ?? s?.type_id ?? s?.id) === Number(id) &&
    (s?.participant?.meta?.location === side ||
     s?.location === side ||
     s?.side === side)
  );

  return item?.data?.value ?? item?.value ?? item?.data ?? '-';
}

function getStatName(item) {
  return item?.type?.name || item?.name || item?.type_name || 'Statistika';
}

function normalizeSide(value) {
  if (value === 'home' || value === 'away') return value;
  return '';
}

function eventIcon(event) {
  const type = String(event?.type || event?.type_name || event?.type?.name || '').toLowerCase();
  const detail = String(event?.detail || event?.sub_type || '').toLowerCase();

  if (type.includes('goal')) return '⚽';
  if (type.includes('card') && detail.includes('red')) return '🟥';
  if (type.includes('card')) return '🟨';
  if (type.includes('subst')) return '🔄';
  if (type.includes('var')) return '📺';
  return '•';
}

function eventDescription(event) {
  const type = String(event?.type || event?.type_name || event?.type?.name || '');
  const detail = String(event?.detail || event?.sub_type || '');
  const player = event?.player?.name || event?.player_name || '';
  const assist = event?.assist?.name || event?.related_player_name || '';

  if (/goal/i.test(type)) return `Qol${player ? ': ' + player : ''}${assist ? ' (ötürmə: ' + assist + ')' : ''}`;
  if (/card/i.test(type)) return `${detail || 'Vərəqə'}${player ? ': ' + player : ''}`;
  if (/subst/i.test(type)) return `Əvəzetmə${player ? ': ' + player : ''}`;
  return `${type || detail}${player ? ': ' + player : ''}`;
}

function renderEvents(events) {
  if (!Array.isArray(events) || !events.length) {
    return '<p class="no-events">Hadisə məlumatı yoxdur.</p>';
  }

  return `
    <div class="events-list">
      ${events.map(event => `
        <div class="event-row">
          <span class="event-minute">${escapeHTML(event?.minute ?? event?.time?.minute ?? '')}'</span>
          <span>${eventIcon(event)}</span>
          <span>${escapeHTML(eventDescription(event))}</span>
        </div>
      `).join('')}
    </div>
  `;
}

function getParticipants(data) {
  const participants = data?.participants || data?.fixture?.participants || [];
  const home = participants.find(p => p?.meta?.location === 'home') || data?.home || {};
  const away = participants.find(p => p?.meta?.location === 'away') || data?.away || {};
  return { home, away };
}

function getFormBadge(result) {
  const r = String(result || '').toUpperCase();
  if (r === 'W') return '<span class="form-badge win">Q</span>';
  if (r === 'D') return '<span class="form-badge draw">H</span>';
  if (r === 'L') return '<span class="form-badge loss">M</span>';
  return '<span class="form-badge">-</span>';
}

function formSummary(matches) {
  const wins = matches.filter(m => m.result === 'W').length;
  const draws = matches.filter(m => m.result === 'D').length;
  const losses = matches.filter(m => m.result === 'L').length;

  return `
    <div class="form-summary">
      <span>Qələbə: <b>${wins}</b></span>
      <span>Heç-heçə: <b>${draws}</b></span>
      <span>Məğlubiyyət: <b>${losses}</b></span>
    </div>
  `;
}

function analyzeForm(home, away) {
  const score = matches => matches.reduce((sum, m) =>
    sum + (m.result === 'W' ? 3 : m.result === 'D' ? 1 : 0), 0);

  const h = score(home);
  const a = score(away);

  if (!home.length || !away.length) {
    return 'Komandaların son oyunları barədə kifayət qədər məlumat yoxdur.';
  }

  if (h > a + 3) {
    return 'Son oyunların formasına görə ev sahibi komanda daha üstün görünür.';
  }

  if (a > h + 3) {
    return 'Son oyunların formasına görə qonaq komanda daha üstün görünür.';
  }

  return 'Komandaların son oyunlardakı forması bir-birinə yaxındır. Qarşılaşma balanslı görünür.';
}

function renderTeamForm(teamName, data) {
  const matches = Array.isArray(data?.matches) ? data.matches : [];

  if (!matches.length) {
    return `
      <div class="team-form">
        <h4>${escapeHTML(teamName)}</h4>
        <p>Son oyunların məlumatı tapılmadı.</p>
      </div>
    `;
  }

  return `
    <div class="team-form">
      <h4>${escapeHTML(data.team || teamName)}</h4>
      ${formSummary(matches)}
      <div class="form-badges">
        ${matches.map(m => getFormBadge(m.result)).join('')}
      </div>
      <div class="form-match-list">
        ${matches.map(m => `
          <div class="form-match">
            <span>${escapeHTML(m.opponent || 'Rəqib')}</span>
            <strong>${escapeHTML(m.score || '-')}</strong>
            ${getFormBadge(m.result)}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

async function loadTeamForms(home, away, homeName, awayName) {
  const container = document.getElementById('team-form-content');
  if (!container) return;

  if (!home?.id || !away?.id) {
    container.innerHTML = '<p>Komanda forması üçün ID məlumatı yoxdur.</p>';
    return;
  }

  container.innerHTML = '<p>Son 5 oyun yüklənir...</p>';

  try {
    const [homeResponse, awayResponse] = await Promise.all([
      fetch(`/api/team-form/${home.id}`),
      fetch(`/api/team-form/${away.id}`)
    ]);

    if (!homeResponse.ok || !awayResponse.ok) {
      throw new Error('Komanda forması yüklənmədi');
    }

    const [homeData, awayData] = await Promise.all([
      homeResponse.json(),
      awayResponse.json()
    ]);

    const homeMatches = homeData.matches || [];
    const awayMatches = awayData.matches || [];

    container.innerHTML = `
      <div class="team-form-grid">
        ${renderTeamForm(homeName, homeData)}
        ${renderTeamForm(awayName, awayData)}
      </div>
      <div class="form-analysis">
        <h4>🤖 Avtomatik forma analizi</h4>
        <p>${escapeHTML(analyzeForm(homeMatches, awayMatches))}</p>
        <small>Analiz yalnız son oyunların nəticələrinə əsaslanır. Bu, dəqiq nəticə zəmanəti deyil.</small>
      </div>
    `;
  } catch (error) {
    container.innerHTML = '<p>Komandaların son oyun məlumatlarını hazırda yükləmək mümkün olmadı.</p>';
  }
}

function renderDetails(data) {
  const fixture = data?.fixture || data;
  const { home, away } = getParticipants(data);
  const homeName = getTeamName(home);
  const awayName = getTeamName(away);

  const homeGoals = getGoals(fixture, 'home');
  const awayGoals = getGoals(fixture, 'away');

  const stats = data?.statistics || data?.stats || [];
  const events = data?.events || data?.timeline || [];

  const featured = [
    'Ball Possession',
    'Total Shots',
    'Shots on Target',
    'Corner Kicks',
    'Yellow Cards',
    'Red Cards'
  ];

  let statsHTML = '';

  featured.forEach(name => {
    const item = stats.find(s => getStatName(s) === name);
    if (!item) return;

    const itemName = getStatName(item);
    const h = item?.home ?? item?.home_value ?? item?.values?.home ??
      getStat(stats, item?.type?.id ?? item?.type_id ?? item?.id, 'home');
    const a = item?.away ?? item?.away_value ?? item?.values?.away ??
      getStat(stats, item?.type?.id ?? item?.type_id ?? item?.id, 'away');

    if (h !== '-' || a !== '-') {
      statsHTML += statBar(itemName, h, a);
    }
  });

  const remaining = stats.filter(s =>
    !featured.includes(getStatName(s)) &&
    !['Goals', 'Assists'].includes(getStatName(s))
  );

  if (remaining.length) {
    statsHTML += '<h4 class="other-stats-title">Digər göstəricilər</h4>';

    remaining.forEach(item => {
      const name = getStatName(item);
      const h = item?.home ?? item?.home_value ?? item?.values?.home ??
        getStat(stats, item?.type?.id ?? item?.type_id ?? item?.id, 'home');
      const a = item?.away ?? item?.away_value ?? item?.values?.away ??
        getStat(stats, item?.type?.id ?? item?.type_id ?? item?.id, 'away');

      if (h !== '-' || a !== '-') statsHTML += statBar(name, h, a);
    });
  }

  matchesBox.innerHTML = `
    <button class="back-button" id="back-to-matches">← Oyunlara qayıt</button>
    <div class="detail-card">
      <div class="detail-league">${escapeHTML(data?.league?.name || fixture?.league?.name || '')}</div>
      <div class="detail-score">
        <div>${teamHTML(home)}</div>
        <div class="detail-result">
          <strong>${escapeHTML(homeGoals)} : ${escapeHTML(awayGoals)}</strong>
          ${matchStatus(fixture)}
        </div>
        <div>${teamHTML(away)}</div>
      </div>
    </div>

    <section class="detail-section">
      <h3>Matç statistikası</h3>
      ${statsHTML || '<p>Statistika məlumatı hələ mövcud deyil.</p>'}
    </section>

    <section class="detail-section">
      <h3>⚽ Matç hadisələri</h3>
      ${renderEvents(events)}
    </section>

    <section class="detail-section" id="team-form-section">
      <h3>📊 Komandaların son 5 oyunu</h3>
      <div id="team-form-content">Yüklənir...</div>
    </section>
  `;

  loadTeamForms(home, away, homeName, awayName);
}

async function loadMatchDetails(id) {
  if (!id) return;

  showingDetails = true;
  const request = ++detailRequest;

  matchesBox.innerHTML = '<div class="loading">Matç məlumatları yüklənir...</div>';

  try {
    const response = await fetch(`/api/match/${encodeURIComponent(id)}`);

    if (!response.ok) throw new Error('Matç məlumatı yüklənmədi');

    const data = await response.json();

    if (request !== detailRequest) return;

    renderDetails(data);
  } catch (error) {
    if (request !== detailRequest) return;

    matchesBox.innerHTML = `
      <button class="back-button" id="back-to-matches">← Oyunlara qayıt</button>
      <p class="error-message">Matç məlumatlarını yükləmək mümkün olmadı.</p>
    `;
  }
}

async function loadMatches() {
  if (showingDetails) return;

  statusBox.textContent = 'Oyunlar yüklənir...';

  try {
    const response = await fetch(`/api/fixtures?date=${encodeURIComponent(selectedDate)}`);

    if (!response.ok) throw new Error('Oyunları yükləmək mümkün olmadı');

    const data = await response.json();

    let matches = Array.isArray(data) ? data :
      data?.data || data?.fixtures || data?.matches || [];

    renderMatches(matches);

    statusBox.textContent = `${selectedDate} · ${matches.length} oyun`;
  } catch (error) {
    statusBox.textContent = 'Məlumatları yükləmək mümkün olmadı.';
    matchesBox.innerHTML = '<p class="error-message">Serverlə əlaqə yaratmaq mümkün olmadı. Bir az sonra yenidən yoxlayın.</p>';
  }
}

matchesBox.addEventListener('click', event => {
  const back = event.target.closest('#back-to-matches');

  if (back) {
    showingDetails = false;
    detailRequest++;
    loadMatches();
    return;
  }

  const leagueHeading = event.target.closest('.league-heading');

  if (leagueHeading) {
    const target = document.getElementById(leagueHeading.dataset.league);
    if (target) {
      target.classList.toggle('league-collapsed');
      leagueHeading.classList.toggle('collapsed');
    }
    return;
  }

  const card = event.target.closest('.match-card');

  if (card) {
    loadMatchDetails(card.dataset.matchId);
  }
});

refreshButton?.addEventListener('click', () => {
  if (!showingDetails) loadMatches();
});

todayButton?.addEventListener('click', () => {
  selectedDate = localDate(0);
  showingDetails = false;
  loadMatches();
});

tomorrowButton?.addEventListener('click', () => {
  selectedDate = localDate(1);
  showingDetails = false;
  loadMatches();
});

const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();

loadMatches();

if (refreshTimer) clearInterval(refreshTimer);

refreshTimer = setInterval(() => {
  if (!document.hidden && !showingDetails) {
    loadMatches();
  }
}, 30000);
