
const matchesEl = document.querySelector('#matches');
const statusEl = document.querySelector('#status');

let dayOffset = 0;
let isLoading = false;
let showingDetails = false;
let lastMatches = [];

const dateFor = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function isLive(match) {
  const status = match.fixture?.status || {};
  const short = String(status.short || '').toUpperCase();
  const long = String(status.long || '');

  return (
    ['1H', 'HT', '2H', 'ET', 'P', 'LIVE'].includes(short) ||
    /live|in play|1st half|2nd half|first half|second half|extra time/i.test(long)
  );
}

function teamHTML(team, side) {
  const name = team?.name || 'Komanda';
  const logo = team?.logo || '';
  const initials = name.trim().slice(0, 2).toUpperCase();

  const image = logo
    ? `<img src="${esc(logo)}"
        alt="${esc(name)}"
        style="width:30px;height:30px;object-fit:contain;flex-shrink:0;"
        onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">`
    : '';

  return `
    <div class="team-line" style="
      display:flex;
      align-items:center;
      gap:8px;
      justify-content:${side === 'home' ? 'flex-start' : 'flex-end'};
    ">
      ${side === 'home' ? image : ''}
      <span class="team-fallback" style="
        width:30px;
        height:30px;
        border-radius:50%;
        background:#e9eef5;
        color:#1769e0;
        align-items:center;
        justify-content:center;
        font-size:11px;
        font-weight:900;
        flex-shrink:0;
        display:${logo ? 'none' : 'flex'};
      ">${esc(initials)}</span>
      <span>${esc(name)}</span>
      ${side === 'away' ? image : ''}
    </div>
  `;
}

function renderMatch(x) {
  const f = x.fixture || {};
  const t = x.teams || {};
  const g = x.goals || {};

  const live = isLive(x);
  const minute = f.status?.minute;

  let gameStatus = esc(f.status?.long || '');

  if (live) {
    gameStatus = minute !== null && minute !== undefined
      ? `${esc(minute)}' · 🔴 CANLI`
      : '🔴 CANLI';
  }

  return `
    <article class="match"
      data-match-id="${esc(f.id)}"
      style="cursor:pointer;"
      title="Matç statistikasına bax">

      <div class="team">
        ${teamHTML(t.home, 'home')}
      </div>

      <div class="score">
        ${g.home ?? '-'} : ${g.away ?? '-'}
        <div class="meta">${gameStatus}</div>
      </div>

      <div class="team">
        ${teamHTML(t.away, 'away')}
        <div class="meta">
          ${f.date ? new Date(f.date).toLocaleTimeString('az-AZ', {
            hour: '2-digit',
            minute: '2-digit'
          }) : ''}
        </div>
      </div>
    </article>
  `;
}

function renderMatches(data) {
  if (!data.length) {
    matchesEl.innerHTML =
      '<div class="empty">Bu tarix üçün oyun tapılmadı.</div>';
    return;
  }

  const liveMatches = data.filter(isLive);
  const groups = new Map();

  data.forEach(match => {
    const league = match.league?.name || 'Digər oyunlar';

    if (!groups.has(league)) {
      groups.set(league, []);
    }

    groups.get(league).push(match);
  });

  const sortedGroups = [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]));

  let html = '';

  if (liveMatches.length) {
    html += `
      <section class="league-group live-section">
        <div class="league-title">
          <span>🔴 CANLI OYUNLAR</span>
          <span class="league-count">${liveMatches.length} oyun</span>
        </div>

        <div class="league-matches">
          ${liveMatches.map(renderMatch).join('')}
        </div>
      </section>
    `;
  }

  html += sortedGroups.map(([league, matches], index) => {
    const sortedMatches = [...matches].sort((a, b) => {
      return Number(isLive(b)) - Number(isLive(a));
    });

    const flag = matches[0]?.league?.flag;
    const country = matches[0]?.league?.country || '';

    const flagHTML = flag
      ? `<img src="${esc(flag)}" alt="${esc(country)}"
          style="width:22px;height:16px;object-fit:cover;border-radius:3px;vertical-align:middle;margin-right:8px;">`
      : '';

    const id = `league-${index}`;

    return `
      <section class="league-group">
        <button class="league-title league-toggle"
          type="button"
          aria-expanded="true"
          aria-controls="${id}"
          data-target="${id}">
          <span>${flagHTML}${esc(league)}</span>
          <span class="league-count">
            ${matches.length} oyun　⌄
          </span>
        </button>

        <div class="league-matches" id="${id}">
          ${sortedMatches.map(renderMatch).join('')}
        </div>
      </section>
    `;
  }).join('');

  matchesEl.innerHTML = html;
}

/* MATC STATISTIKASI */

function statisticValue(value) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (typeof value === 'object') {
    return esc(JSON.stringify(value));
  }

  return esc(value);
}

function renderDetails(match) {
  const t = match.teams || {};
  const g = match.goals || {};
  const stats = match.statistics || [];

  const homeName = t.home?.name || 'Ev sahibi';
  const awayName = t.away?.name || 'Qonaq';

  const grouped = new Map();

  stats.forEach(item => {
    const key = item.type_id || item.name || 'stat';
    if (!grouped.has(key)) {
      grouped.set(key, {
        name: item.name || 'Digər statistika',
        home: null,
        away: null
      });
    }

    const row = grouped.get(key);

    if (item.location === 'home') {
      row.home = item.value;
    } else if (item.location === 'away') {
      row.away = item.value;
    }
  });

  const rows = [...grouped.values()];

  const statsHTML = rows.length
    ? rows.map(item => `
        <div class="stat-row" style="
          display:grid;
          grid-template-columns:1fr 1.4fr 1fr;
          gap:8px;
          align-items:center;
          padding:13px 10px;
          border-bottom:1px solid #e3e8ef;
          text-align:center;
        ">
          <strong>${statisticValue(item.home)}</strong>
          <span style="font-size:13px;color:#718096;">
            ${esc(item.name)}
          </span>
          <strong>${statisticValue(item.away)}</strong>
        </div>
      `).join('')
    : `
      <div class="empty">
        Bu oyun üçün statistika hələ mövcud deyil.
        Oyun başladıqdan sonra yenidən yoxlayın.
      </div>
    `;

  const status = match.fixture?.status || {};
  const minute = status.minute;

  const gameStatus = isLive(match)
    ? (minute !== null && minute !== undefined
        ? `${esc(minute)}' · 🔴 CANLI`
        : '🔴 CANLI')
    : esc(status.long || '');

  matchesEl.innerHTML = `
    <div style="margin-bottom:18px;">
      <button type="button" id="back-to-matches">
        ← Geri qayıt
      </button>
    </div>

    <section class="league-group">
      <div class="league-title">
        <span>${esc(match.league?.name || 'Matç')}</span>
        <span class="league-count">${gameStatus}</span>
      </div>

      <div style="
        display:grid;
        grid-template-columns:1fr auto 1fr;
        gap:10px;
        align-items:center;
        text-align:center;
        padding:25px 12px;
      ">
        <div>
          ${t.home?.logo
            ? `<img src="${esc(t.home.logo)}" alt=""
                style="width:55px;height:55px;object-fit:contain;"
                onerror="this.style.display='none';">`
            : ''}
          <div style="font-weight:800;margin-top:8px;">
            ${esc(homeName)}
          </div>
        </div>

        <div style="font-size:28px;font-weight:900;">
          ${g.home ?? '-'} : ${g.away ?? '-'}
        </div>

        <div>
          ${t.away?.logo
            ? `<img src="${esc(t.away.logo)}" alt=""
                style="width:55px;height:55px;object-fit:contain;"
                onerror="this.style.display='none';">`
            : ''}
          <div style="font-weight:800;margin-top:8px;">
            ${esc(awayName)}
          </div>
        </div>
      </div>
    </section>

    <section class="league-group">
      <div class="league-title">
        <span>MATÇ STATİSTİKASI</span>
      </div>

      <div style="padding:10px;">
        <div style="
          display:grid;
          grid-template-columns:1fr 1.4fr 1fr;
          gap:8px;
          text-align:center;
          padding:12px 10px;
          font-size:12px;
          font-weight:800;
          color:#1769e0;
        ">
          <span>${esc(homeName)}</span>
          <span>Göstərici</span>
          <span>${esc(awayName)}</span>
        </div>

        ${statsHTML}
      </div>
    </section>
  `;
}

async function loadMatchDetails(id) {
  showingDetails = true;

  matchesEl.innerHTML = `
    <div class="empty">Matç statistikası yüklənir...</div>
  `;

  try {
    const response = await fetch(`/api/match/${encodeURIComponent(id)}`);
    const match = await response.json();

    if (!response.ok) {
      throw new Error(match.error || 'Statistika yüklənmədi.');
    }

    renderDetails(match);

  } catch (error) {
    matchesEl.innerHTML = `
      <div class="empty">
        ${esc(error.message)}
        <br><br>
        <button type="button" id="back-to-matches">
          ← Geri qayıt
        </button>
      </div>
    `;
  }
}

/* MATC VE LIQA DÜYMLERI */

matchesEl.addEventListener('click', (event) => {
  const backButton = event.target.closest('#back-to-matches');

  if (backButton) {
    showingDetails = false;
    renderMatches(lastMatches);
    return;
  }

  const leagueButton = event.target.closest('.league-toggle');

  if (leagueButton) {
    const target = document.getElementById(
      leagueButton.dataset.target
    );

    if (!target) return;

    const expanded =
      leagueButton.getAttribute('aria-expanded') === 'true';

    leagueButton.setAttribute('aria-expanded', String(!expanded));
    target.hidden = expanded;

    const count = leagueButton.querySelector('.league-count');

    if (count) {
      count.textContent = count.textContent.replace(
        expanded ? '⌄' : '⌃',
        expanded ? '⌃' : '⌄'
      );
    }

    return;
  }

  const matchCard = event.target.closest('.match[data-match-id]');

  if (matchCard) {
    loadMatchDetails(matchCard.dataset.matchId);
  }
});

/* OYUNLARI YÜKLƏ */

async function load() {
  if (isLoading) return;

  showingDetails = false;
  isLoading = true;

  try {
    const r = await fetch(
      `/api/fixtures?date=${dateFor(dayOffset)}&_=${Date.now()}`
    );

    const data = await r.json();

    if (!r.ok) {
      throw new Error(data.error || 'API bağlantısı alınmadı');
    }

    lastMatches = data;
    renderMatches(data);

    statusEl.textContent =
      `${data.length} oyun tapıldı · Son yenilənmə: ${new Date().toLocaleTimeString('az-AZ')}`;

  } catch (e) {
    statusEl.textContent = 'Məlumat əlçatan deyil';

    matchesEl.innerHTML = `
      <div class="empty">
        ${esc(e.message)}
        <br>
        <small>Bir az sonra yenidən yoxlayın.</small>
      </div>
    `;
  } finally {
    isLoading = false;
  }
}

document.querySelector('#today').onclick = () => {
  dayOffset = 0;
  setActive();
  load();
};

document.querySelector('#tomorrow').onclick = () => {
  dayOffset = 1;
  setActive();
  load();
};

document.querySelector('#refresh').onclick = load;

function setActive() {
  document.querySelector('#today').classList.toggle('active', dayOffset === 0);
  document.querySelector('#tomorrow').classList.toggle('active', dayOffset === 1);
}

document.querySelector('#year').textContent = new Date().getFullYear();

setActive();
load();

setInterval(() => {
  if (!document.hidden && !showingDetails) {
    load();
  }
}, 30000);
