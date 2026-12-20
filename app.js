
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

function renderMatches(data) {
  if (!data.length) {
    matchesEl.innerHTML =
      '<div class="empty">Bu tarix üçün oyun tapılmadı.</div>';
    return;
  }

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

  matchesEl.innerHTML = sortedGroups.map(([league, matches]) => `
    <section class="league-group">
      <div class="league-title">
        <span>${esc(league)}</span>
        <span class="league-count">${matches.length} oyun</span>
      </div>

      <div class="league-matches">
        ${matches.map(x => {
          const f = x.fixture || {};
          const t = x.teams || {};
          const g = x.goals || {};

          const short = String(f.status?.short || '').toUpperCase();
          const long = String(f.status?.long || '');

          const live =
            ['1H', 'HT', '2H', 'ET', 'P', 'LIVE'].includes(short) ||
            /live|in play|1st half|2nd half|first half|second half|extra time/i.test(long);

          const minute = f.status?.minute;

          let gameStatus = esc(long);

          if (live) {
            gameStatus = minute !== null && minute !== undefined
              ? `${esc(minute)}' · 🔴 CANLI`
              : '🔴 CANLI';
          }

          return `
            <article class="match">
              <div class="team">
                ${esc(t.home?.name)}
              </div>

              <div class="score">
                ${g.home ?? '-'} : ${g.away ?? '-'}
                <div class="meta">${gameStatus}</div>
              </div>

              <div class="team">
                ${esc(t.away?.name)}
                <div class="meta">
                  ${f.date ? new Date(f.date).toLocaleTimeString('az-AZ', {
                    hour: '2-digit',
                    minute: '2-digit'
                  }) : ''}
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `).join('');
}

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
