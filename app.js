
const matchesBox = document.getElementById('matches');
const statusBox = document.getElementById('status');
const refreshButton = document.getElementById('refresh');
const todayButton = document.getElementById('today');
const tomorrowButton = document.getElementById('tomorrow');

let selectedDate = localDate(0);
let lastMatches = [];
let showingDetails = false;
let refreshTimer = null;

function localDate(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);

  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function isLive(match) {
  return match.fixture?.status?.short === 'LIVE';
}

function formatTime(date) {
  if (!date) return '';

  const d = new Date(
    date.includes('T') ? date : date.replace(' ', 'T') + 'Z'
  );

  if (isNaN(d.getTime())) return '';

  return d.toLocaleTimeString('az-AZ', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Baku'
  });
}

function matchStatus(match) {
  const status = match.fixture?.status || {};

  if (status.short === 'LIVE') {
    const minute = status.minute;

    return `<span class="live-label">🔴 CANLI ${
      minute !== null && minute !== undefined
        ? escapeHTML(minute) + "'"
        : ''
    }</span>`;
  }

  if (status.short === 'FT') return 'Bitib';

  return escapeHTML(status.long || formatTime(match.fixture?.date));
}

function teamHTML(team) {
  const name = team?.name || 'Komanda';
  const logo = team?.logo;

  return `
    <div class="team">
      ${
        logo
          ? `<img class="team-logo" src="${escapeHTML(logo)}"
              alt="" onerror="this.style.display='none'">`
          : ''
      }
      <span>${escapeHTML(name)}</span>
    </div>
  `;
}

function renderMatch(match) {
  const id = match.fixture?.id;

  return `
    <article class="match-card"
      data-match-id="${escapeHTML(id)}">

      <div class="match-league">
        ${escapeHTML(match.league?.name || '')}
      </div>

      <div class="match-content">
        <div class="match-teams">
          ${teamHTML(match.teams?.home)}
          ${teamHTML(match.teams?.away)}
        </div>

        <div class="match-score">
          <strong>${match.goals?.home ?? '-'}</strong>
          <strong>${match.goals?.away ?? '-'}</strong>
        </div>

        <div class="match-status">
          ${matchStatus(match)}
        </div>
      </div>

      <div class="match-more">Matç statistikası →</div>
    </article>
  `;
}

function renderMatches(matches) {
  showingDetails = false;
  lastMatches = matches;

  if (!matches.length) {
    matchesBox.innerHTML =
      '<div class="empty">Bu tarixdə oyun tapılmadı.</div>';
    return;
  }

  const live = matches.filter(isLive);

  const leagues = {};

  matches.forEach(match => {
    const name = match.league?.name || 'Digər oyunlar';

    if (!leagues[name]) {
      leagues[name] = [];
    }

    leagues[name].push(match);
  });

  let html = '';

  if (live.length) {
    html += `
      <section class="live-section">
        <h3>🔴 CANLI OYUNLAR</h3>
        <div class="matches">
          ${live.map(renderMatch).join('')}
        </div>
      </section>
    `;
  }

  html += '<section class="league-groups">';

  Object.keys(leagues).sort((a, b) =>
    a.localeCompare(b, 'az')
  ).forEach((league, index) => {
    const games = leagues[league];

    html += `
      <section class="league-group">
        <button class="league-title"
          data-league="${escapeHTML(index)}">
          <span>🏆 ${escapeHTML(league)}</span>
          <span>${games.length} oyun　⌄</span>
        </button>

        <div class="league-matches" data-group="${index}">
          ${games.map(renderMatch).join('')}
        </div>
      </section>
    `;
  });

  html += '</section>';

  matchesBox.innerHTML = html;
}

function getStat(stats, id) {
  const item = stats.find(s => Number(s.type_id) === id);

  if (!item) return null;

  const value = item.value;

  if (value === null || value === undefined) return null;

  return value;
}

function statNumber(value) {
  if (value === null || value === undefined) return 0;

  const number = Number(
    String(value).replace('%', '').replace(',', '.')
  );

  return Number.isFinite(number) ? number : 0;
}

function statBar(name, home, away, suffix = '') {
  if (home === null && away === null) return '';

  const h = statNumber(home);
  const a = statNumber(away);
  const total = h + a || 1;

  const homeWidth = h / total * 100;
  const awayWidth = a / total * 100;

  return `
    <div class="stat-row">
      <div class="stat-values">
        <strong>${escapeHTML(home ?? '-')} ${suffix}</strong>
        <span>${escapeHTML(name)}</span>
        <strong>${escapeHTML(away ?? '-')} ${suffix}</strong>
      </div>

      <div class="stat-bars">
        <div class="stat-home"
          style="width:${homeWidth}%"></div>
        <div class="stat-away"
          style="width:${awayWidth}%"></div>
      </div>
    </div>
  `;
}

function eventIcon(event) {
  const type = (
    event.type + ' ' + event.info + ' ' + event.result
  ).toLowerCase();

  if (type.includes('goal') || type.includes('penalty')) {
    return '⚽';
  }

  if (type.includes('yellow')) return '🟨';
  if (type.includes('red')) return '🟥';

  if (
    type.includes('substitution') ||
    type.includes('substitution')
  ) return '🔄';

  return '📌';
}

function eventDescription(event) {
  const type = (
    event.type + ' ' + event.info
  ).toLowerCase();

  if (type.includes('goal')) return 'Qol';
  if (type.includes('yellow')) return 'Sarı vərəqə';
  if (type.includes('red')) return 'Qırmızı vərəqə';

  if (type.includes('substitution')) {
    return 'Əvəzetmə';
  }

  return event.type || 'Hadisə';
}

function renderEvents(events, match) {
  if (!events || !events.length) {
    return `
      <div class="empty">
        Bu matç üçün hadisə məlumatı yoxdur.
      </div>
    `;
  }

  const homeId = match.teams?.home?.id;

  const sorted = [...events].sort((a, b) => {
    const am = Number(a.minute ?? 0);
    const bm = Number(b.minute ?? 0);

    if (am !== bm) return am - bm;

    return Number(a.extra_minute ?? 0) -
      Number(b.extra_minute ?? 0);
  });

  return `
    <div class="event-timeline">
      ${sorted.map(event => {
        const minute = event.minute ?? '';
        const extra = event.extra_minute
          ? '+' + event.extra_minute
          : '';

        const isHome =
          event.team_id !== null &&
          Number(event.team_id) === Number(homeId);

        const player = event.player || '';
        const related = event.related_player || '';

        return `
          <div class="event-item">
            <div class="event-minute">
              ${escapeHTML(minute)}${escapeHTML(extra)}'
            </div>

            <div class="event-icon">
              ${eventIcon(event)}
            </div>

            <div class="event-info">
              <strong>${escapeHTML(eventDescription(event))}</strong>
              <span>${escapeHTML(player)}</span>
              ${
                related
                  ? `<small>${escapeHTML(related)}</small>`
                  : ''
              }
            </div>

            <div class="event-side">
              ${isHome ? 'Ev' : 'Qonaq'}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderDetails(data) {
  showingDetails = true;

  const home = data.teams?.home?.name || 'Ev sahibi';
  const away = data.teams?.away?.name || 'Qonaq';

  const stats = data.statistics || [];

  const featured = [
    [45, 'Topa sahib olma', '%'],
    [42, 'Ümumi zərbələr', ''],
    [86, 'Qapıya dəqiq zərbələr', ''],
    [34, 'Künc zərbələri', ''],
    [84, 'Sarı vərəqələr', ''],
    [83, 'Qırmızı vərəqələr', '']
  ];

  let statsHTML = '';

  featured.forEach(([id, name, suffix]) => {
    const homeStat = getStat(
      stats.filter(s => s.location === 'home'), id
    );

    const awayStat = getStat(
      stats.filter(s => s.location === 'away'), id
    );

    statsHTML += statBar(
      name,
      homeStat,
      awayStat,
      suffix
    );
  });

  const knownIds = featured.map(item => item[0]);

  const otherStats = stats.filter(
    s => !knownIds.includes(Number(s.type_id))
  );

  if (otherStats.length) {
    statsHTML += `
      <h3>Digər göstəricilər</h3>
      ${otherStats.map(item => `
        <div class="stat-row">
          <div class="stat-values">
            <strong>${item.location === 'home'
              ? escapeHTML(item.value ?? '-')
              : '-'}</strong>
            <span>${escapeHTML(item.name || 'Statistika')}</span>
            <strong>${item.location === 'away'
              ? escapeHTML(item.value ?? '-')
              : '-'}</strong>
          </div>
        </div>
      `).join('')}
    `;
  }

  matchesBox.innerHTML = `
    <div class="details-page">

      <button id="back-to-matches" class="back-button">
        ← Oyunlara qayıt
      </button>

      <div class="details-league">
        ${escapeHTML(data.league?.name || '')}
      </div>

      <div class="details-score">
        <div>
          ${teamHTML(data.teams?.home)}
          <strong>${escapeHTML(home)}</strong>
        </div>

        <div class="big-score">
          ${data.goals?.home ?? '-'}
          :
          ${data.goals?.away ?? '-'}
        </div>

        <div>
          ${teamHTML(data.teams?.away)}
          <strong>${escapeHTML(away)}</strong>
        </div>
      </div>

      <div class="details-status">
        ${matchStatus(data)}
      </div>

      <section class="details-section">
        <h3>📊 Matç statistikası</h3>
        ${statsHTML || '<div class="empty">Statistika mövcud deyil.</div>'}
      </section>

      <section class="details-section">
        <h3>⏱ Matçın hadisələri</h3>
        ${renderEvents(data.events, data)}
      </section>

    </div>
  `;

  document.getElementById('back-to-matches')
    ?.addEventListener('click', () => {
      renderMatches(lastMatches);
      statusBox.textContent = 'Oyunlar göstərilir';
    });
}

async function loadMatchDetails(id) {
  statusBox.textContent = 'Matç məlumatları yüklənir...';

  matchesBox.innerHTML =
    '<div class="empty">Matç məlumatları yüklənir...</div>';

  try {
    const response = await fetch(
      `/api/match/${encodeURIComponent(id)}?t=${Date.now()}`
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Matç məlumatı alınmadı');
    }

    renderDetails(data);
    statusBox.textContent = 'Matç məlumatları';

  } catch (error) {
    matchesBox.innerHTML = `
      <div class="empty">
        Xəta: ${escapeHTML(error.message)}
        <br><br>
        <button id="back-to-matches">← Geri qayıt</button>
      </div>
    `;

    document.getElementById('back-to-matches')
      ?.addEventListener('click', () => renderMatches(lastMatches));

    statusBox.textContent = 'Məlumat alınmadı';
  }
}

async function loadMatches() {
  if (showingDetails) return;

  statusBox.textContent = 'Yenilənir...';

  try {
    const response = await fetch(
      `/api/fixtures?date=${selectedDate}&t=${Date.now()}`
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Məlumat alınmadı');
    }

    renderMatches(data);

    statusBox.textContent =
      `${data.length} oyun · Son yenilənmə: ${
        new Date().toLocaleTimeString('az-AZ')
      }`;

  } catch (error) {
    statusBox.textContent = 'Xəta: ' + error.message;

    if (!lastMatches.length) {
      matchesBox.innerHTML = `
        <div class="empty">
          Oyunlar yüklənmədi.
          <br>
          ${escapeHTML(error.message)}
        </div>
      `;
    }
  }
}

matchesBox.addEventListener('click', event => {
  const leagueButton = event.target.closest('.league-title');

  if (leagueButton) {
    const group = matchesBox.querySelector(
      `[data-group="${leagueButton.dataset.league}"]`
    );

    if (group) {
      group.hidden = !group.hidden;
      leagueButton.classList.toggle('active', !group.hidden);
    }

    return;
  }

  const card = event.target.closest('[data-match-id]');

  if (card) {
    loadMatchDetails(card.dataset.matchId);
  }
});

refreshButton?.addEventListener('click', loadMatches);

todayButton?.addEventListener('click', () => {
  selectedDate = localDate(0);

  todayButton.classList.add('active');
  tomorrowButton?.classList.remove('active');

  loadMatches();
});

tomorrowButton?.addEventListener('click', () => {
  selectedDate = localDate(1);

  tomorrowButton.classList.add('active');
  todayButton?.classList.remove('active');

  loadMatches();
});

const year = document.getElementById('year');

if (year) {
  year.textContent = new Date().getFullYear();
}

loadMatches();

if (refreshTimer) clearInterval(refreshTimer);

refreshTimer = setInterval(() => {
  if (!document.hidden && !showingDetails) {
    loadMatches();
  }
}, 30000);
