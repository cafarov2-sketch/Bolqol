
const matchesEl = document.querySelector('#matches');
const statusEl = document.querySelector('#status');

let dayOffset = 0;
let isLoading = false;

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
    <article class="match">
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

matchesEl.addEventListener('click', (event) => {
  const button = event.target.closest('.league-toggle');

  if (!button) return;

  const target = document.getElementById(button.dataset.target);

  if (!target) return;

  const expanded = button.getAttribute('aria-expanded') === 'true';

  button.setAttribute('aria-expanded', String(!expanded));
  target.hidden = expanded;

  const count = button.querySelector('.league-count');

  if (count) {
    count.textContent = count.textContent.replace(
      expanded ? '⌄' : '⌃',
      expanded ? '⌃' : '⌄'
    );
  }
});

async function load() {
  if (isLoading) return;
  isLoading = true;

  try {
    const r = await fetch(
      `/api/fixtures?date=${dateFor(dayOffset)}&_=${Date.now()}`
    );

    const data = await r.json();

    if (!r.ok) {
      throw new Error(data.error || 'API bağlantısı alınmadı');
    }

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
  if (!document.hidden) {
    load();
  }
}, 30000);
