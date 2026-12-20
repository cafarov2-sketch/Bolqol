const matchesBox = document.getElementById('matches');
const statusBox = document.getElementById('status');
const refreshButton = document.getElementById('refresh');
const todayButton = document.getElementById('today');
const tomorrowButton = document.getElementById('tomorrow');

let selectedDate = getDate(0);
let showingDetails = false;
let refreshTimer = null;
let requestNumber = 0;

function getDate(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function esc(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[c]);
}

function teamHTML(team) {
  team = team || {};
  const name = team.name || 'Naməlum';
  const logo = team.logo || '';

  return `
    <div class="team">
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

  return 'Gözlənilir';
}

function isLive(match) {
  const s = String(match.fixture?.status?.short || '').toUpperCase();
  return ['LIVE', '1H', '2H', 'HT', 'ET', 'P', 'BT'].includes(s);
}

function renderMatch(match) {
  const home = match.teams?.home || {};
  const away = match.teams?.away || {};
  const goals = match.goals || {};
  const id = match.fixture?.id;

  return `
    <div class="match" data-match-id="${esc(id)}" style="cursor:pointer">
      <div class="team">${teamHTML(home)}</div>
      <div class="score">
        ${goals.home ?? '-'} : ${goals.away ?? '-'}
        <div class="meta">${getStatus(match)}</div>
      </div>
      <div class="team">${teamHTML(away)}</div>
      <div class="meta" style="grid-column:1/-1;text-align:center">
        Matç statistikası ›
      </div>
    </div>
  `;
}

function renderMatches(matches) {
  if (!Array.isArray(matches)) matches = [];

  if (!matches.length) {
    matchesBox.innerHTML = '<div class="empty">Bu tarix üçün oyun tapılmadı.</div>';
    return;
  }

  const live = matches.filter(isLive);
  const groups = {};

  matches.filter(m => !isLive(m)).forEach(match => {
    const name = match.league?.name || 'Digər oyunlar';

    if (!groups[name]) {
      groups[name] = {
        country: match.league?.country || '',
        flag: match.league?.flag || '',
        matches: []
      };
    }

    groups[name].matches.push(match);
  });

  let html = '';

  if (live.length) {
    html += `
      <div class="league-group live-section">
        <div class="league-title">🔴 CANLI OYUNLAR</div>
        <div class="league-matches">
          ${live.map(renderMatch).join('')}
        </div>
      </div>
    `;
  }

  Object.keys(groups).sort((a, b) => a.localeCompare(b, 'az')).forEach((name, index) => {
    const id = `league-${index}`;
    const group = groups[name];

    html += `
      <div class="league-group">
        <button class="league-title league-toggle" data-target="${id}">
          <span>
            ${group.flag ? `<img src="${esc(group.flag)}" width="18" alt=""> ` : ''}
            ${esc(group.country)} ${esc(name)}
          </span>
          <span class="league-count">${group.matches.length} oyun　⌄</span>
        </button>
        <div class="league-matches" id="${id}">
          ${group.matches.map(renderMatch).join('')}
        </div>
      </div>
    `;
  });

  matchesBox.innerHTML = html;
}

function translateStat(name) {
  const map = {
    'Ball Possession': 'Topa sahib olma',
    'Possession': 'Topa sahib olma',
    'Total Shots': 'Ümumi zərbələr',
    'Shots Total': 'Ümumi zərbələr',
    'Shots on Target': 'Qapıya dəqiq zərbələr',
    'Shots on Goal': 'Qapıya dəqiq zərbələr',
    'Shots Off Goal': 'Qapıdan kənar zərbələr',
    'Corner Kicks': 'Künc zərbələri',
    'Corners': 'Künc zərbələri',
    'Yellow Cards': 'Sarı vərəqələr',
    'Red Cards': 'Qırmızı vərəqələr',
    'Fouls': 'Faullar',
    'Offsides': 'Ofsaydlar',
    'Goalkeeper Saves': 'Qapıçının seyvləri',
    'Total Passes': 'Ümumi ötürmələr',
    'Passes Accurate': 'Dəqiq ötürmələr',
    'Expected Goals': 'Gözlənilən qollar',
    'Successful Dribbles Percentage': 'Uğurlu driblinq',
    'Tackles': 'Top alma',
    'Blocked Shots': 'Bloklanan zərbələr',
    'Hit Woodwork': 'Dirəyə dəyən zərbələr'
  };

  return map[name] || name;
}

function statBar(name, home, away) {
  const h = Number(String(home ?? 0).replace('%', '').replace(',', '.')) || 0;
  const a = Number(String(away ?? 0).replace('%', '').replace(',', '.')) || 0;
  const total = h + a;
  const hp = total ? h / total * 100 : 50;
  const ap = 100 - hp;
  const suffix = /possession|percentage|accuracy/i.test(name) ? '%' : '';

  return `
    <div style="padding:12px 0;border-bottom:1px solid #e3e8ef">
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:13px">
        <strong>${esc(home)}${suffix}</strong>
        <span style="text-align:center">${esc(translateStat(name))}</span>
        <strong>${esc(away)}${suffix}</strong>
      </div>
      <div style="display:flex;gap:4px;margin-top:8px;height:6px">
        <div style="width:${hp}%;background:#1769e0;border-radius:5px"></div>
        <div style="width:${ap}%;background:#e53945;border-radius:5px"></div>
      </div>
    </div>
  `;
}

function renderStatistics(stats) {
  if (!Array.isArray(stats) || !stats.length) {
    return '<p class="empty">Statistika hələ mövcud deyil.</p>';
  }

  const groups = {};

  stats.forEach(item => {
    const name = item.name || 'Digər';

    if (!groups[name]) groups[name] = { home: '-', away: '-' };

    if (item.location === 'home') groups[name].home = item.value ?? '-';
    if (item.location === 'away') groups[name].away = item.value ?? '-';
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

  preferred.forEach(name => {
    if (groups[name]) {
      html += statBar(name, groups[name].home, groups[name].away);
      delete groups[name];
    }
  });

  const remaining = Object.keys(groups).filter(name =>
    !['Goals', 'Assists'].includes(name)
  );

  if (remaining.length) {
    html += '<h3 style="margin-top:22px">Digər göstəricilər</h3>';

    remaining.forEach(name => {
      html += statBar(name, groups[name].home, groups[name].away);
    });
  }

  return html;
}

function renderEvents(events) {
  if (!Array.isArray(events) || !events.length) {
    return '<p>Matç hadisələri mövcud deyil.</p>';
  }

  return events.map(event => {
    const type = event.type || 'Hadisə';

    const icon = /goal/i.test(type) ? '⚽' :
      /card/i.test(type) ? '🟨' :
      /subst/i.test(type) ? '🔄' : '•';

    return `
      <div style="padding:9px 0;border-bottom:1px solid #e3e8ef">
        <strong>${esc(event.minute ?? '')}'</strong>
        ${icon}
        ${esc(type)}
        ${esc(event.player)}
        ${event.related_player ? `(${esc(event.related_player)})` : ''}
      </div>
    `;
  }).join('');
}

function formBadge(result) {
  if (result === 'W') return '<b style="color:#16a36a">Q</b>';
  if (result === 'D') return '<b style="color:#d69b20">H</b>';
  if (result === 'L') return '<b style="color:#e53945">M</b>';
  return '-';
}

function renderTeamForm(data, fallbackName) {
  const matches = data.matches || [];

  if (!matches.length) {
    return `<div><h4>${esc(fallbackName)}</h4><p>Son oyun məlumatı tapılmadı.</p></div>`;
  }

  const wins = matches.filter(m => m.result === 'W').length;
  const draws = matches.filter(m => m.result === 'D').length;
  const losses = matches.filter(m => m.result === 'L').length;

  return `
    <div style="padding:12px;border:1px solid #e3e8ef;border-radius:10px;margin-bottom:12px">
      <h4>${esc(data.team || fallbackName)}</h4>
      <p>Qələbə: ${wins} · Heç-heçə: ${draws} · Məğlubiyyət: ${losses}</p>

      <div style="display:flex;gap:12px;font-size:19px">
        ${matches.map(m => formBadge(m.result)).join('')}
      </div>

      ${matches.map(m => `
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #eee;font-size:13px">
          <span>${esc(m.opponent)}</span>
          <strong>${esc(m.score)}</strong>
          ${formBadge(m.result)}
        </div>
      `).join('')}
    </div>
  `;
}

/* QOL EHTIMALLARININ HESABLANMASI */

function poisson(k, lambda) {
  let p = Math.exp(-lambda);

  for (let i = 1; i <= k; i++) {
    p *= lambda / i;
  }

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

    if (parts.length === 2 && parts.every(Number.isFinite)) {
      scored += parts[0];
      conceded += parts[1];
    }
  });

  return {
    scored: scored / valid.length,
    conceded: conceded / valid.length,
    count: valid.length
  };
}

function probabilityAtMost(limit, lambda) {
  let result = 0;

  for (let i = 0; i <= limit; i++) {
    result += poisson(i, lambda);
  }

  return result;
}

function calculatePrediction(homeMatches, awayMatches) {
  const h = getFormGoals(homeMatches);
  const a = getFormGoals(awayMatches);

  if (!h || !a) return null;

  const homeGoals = Math.max(
    0.2,
    Math.min(3.5, (h.scored + a.conceded) / 2)
  );

  const awayGoals = Math.max(
    0.2,
    Math.min(3.5, (a.scored + h.conceded) / 2)
  );

  let home = 0;
  let draw = 0;
  let away = 0;
  let bestScore = '';
  let bestProbability = 0;

  for (let x = 0; x <= 7; x++) {
    for (let y = 0; y <= 7; y++) {
      const probability =
        poisson(x, homeGoals) * poisson(y, awayGoals);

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
    sample: Math.min(h.count, a.count)
  };
}

function probabilityRow(title, over, under, overLabel, underLabel) {
  return `
    <div style="margin-top:15px">
      <b>${esc(title)}</b>

      <div style="display:flex;gap:8px;margin-top:8px;text-align:center">
        <div style="flex:1;background:#dbeafe;padding:10px 5px;border-radius:8px">
          <b style="font-size:19px">${over}%</b>
          <div>${esc(overLabel)}</div>
        </div>

        <div style="flex:1;background:#fef3c7;padding:10px 5px;border-radius:8px">
          <b style="font-size:19px">${under}%</b>
          <div>${esc(underLabel)}</div>
        </div>
      </div>
    </div>
  `;
}

function renderPrediction(prediction, homeName, awayName) {
  if (!prediction) {
    return `
      <div style="padding:14px;background:#f1f5f9;border-radius:10px;margin-top:15px">
        <h3>🤖 BOLQOL avtomatik proqnozu</h3>
        <p>Proqnoz üçün kifayət qədər qol statistikası yoxdur.</p>
      </div>
    `;
  }

  return `
    <div style="padding:16px;background:#f1f5f9;border-radius:12px;color:#172033;margin-top:15px">
      <h3 style="margin:0 0 15px">🤖 BOLQOL avtomatik proqnozu</h3>

      <b>1X2 ehtimalları</b>

      <div style="display:flex;gap:7px;text-align:center;margin-top:8px">
        <div style="flex:1;background:#dbeafe;padding:11px 5px;border-radius:8px">
          <b style="font-size:19px">${prediction.home}%</b>
          <div>1</div>
          <small>${esc(homeName)}</small>
        </div>

        <div style="flex:1;background:#e2e8f0;padding:11px 5px;border-radius:8px">
          <b style="font-size:19px">${prediction.draw}%</b>
          <div>X</div>
          <small>Heç-heçə</small>
        </div>

        <div style="flex:1;background:#dcfce7;padding:11px 5px;border-radius:8px">
          <b style="font-size:19px">${prediction.away}%</b>
          <div>2</div>
          <small>${esc(awayName)}</small>
        </div>
      </div>

      ${probabilityRow('1.5 qol', prediction.over15, prediction.under15, 'ÜST 1.5', 'ALT 1.5')}
      ${probabilityRow('2.5 qol', prediction.over25, prediction.under25, 'ÜST 2.5', 'ALT 2.5')}
      ${probabilityRow('3.5 qol', prediction.over35, prediction.under35, 'ÜST 3.5', 'ALT 3.5')}

      <div style="margin-top:17px">
        <b>Hər iki komanda qol vuracaq (BTTS)</b>

        <div style="display:flex;gap:8px;margin-top:8px;text-align:center">
          <div style="flex:1;background:#dcfce7;padding:11px;border-radius:8px">
            <b style="font-size:19px">${prediction.bttsYes}%</b>
            <div>Bəli</div>
          </div>

          <div style="flex:1;background:#fee2e2;padding:11px;border-radius:8px">
            <b style="font-size:19px">${prediction.bttsNo}%</b>
            <div>Xeyr</div>
          </div>
        </div>
      </div>

      <div style="margin-top:17px;padding:13px;background:#fff;border-radius:9px">
        <div style="font-size:13px;color:#64748b">Ən ehtimallı hesab</div>
        <strong style="font-size:25px">${prediction.bestScore}</strong>

        <p style="margin:5px 0 0;font-size:13px">
          Gözlənilən qollar: ${prediction.homeGoals} - ${prediction.awayGoals}
        </p>
      </div>

      <p style="font-size:12px;color:#64748b;margin-bottom:0">
        Hesablama komandaların son ${prediction.sample} oyunundakı qol göstəricilərinə əsaslanır.
        Faizlər statistik ehtimallardır, nəticəyə zəmanət vermir.
      </p>
    </div>
  `;
}

/* H2H - QARŞILIQLI OYUNLAR */

function formatMatchDate(date) {
  if (!date) return 'Tarix məlum deyil';

  const d = new Date(date);

  if (Number.isNaN(d.getTime())) return 'Tarix məlum deyil';

  return d.toLocaleDateString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function getH2HStats(matches, homeId) {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let totalGoals = 0;

  matches.forEach(match => {
    const home = match.teams?.home || {};
    const away = match.teams?.away || {};
    const goals = match.goals || {};

    if (goals.home == null || goals.away == null) return;

    const homeGoals = Number(goals.home);
    const awayGoals = Number(goals.away);

    totalGoals += homeGoals + awayGoals;

    const homeWon = homeGoals > awayGoals;
    const awayWon = awayGoals > homeGoals;

    if (String(home.id) === String(homeId)) {
      if (homeWon) wins++;
      else if (awayWon) losses++;
      else draws++;
    } else {
      if (awayWon) wins++;
      else if (homeWon) losses++;
      else draws++;
    }
  });

  return {
    wins,
    draws,
    losses,
    totalGoals,
    count: wins + draws + losses
  };
}

function renderH2H(data, home, away) {
  const matches = Array.isArray(data?.matches) ? data.matches : [];

  if (!matches.length) {
    return `
      <div style="padding:13px;background:#f8fafc;border-radius:9px">
        <p>Bu komandaların əvvəlki qarşılaşmaları tapılmadı.</p>
      </div>
    `;
  }

  const stats = getH2HStats(matches, home.id);

  return `
    <div style="padding:12px;border:1px solid #e3e8ef;border-radius:10px">
      <h4>Qarşılıqlı oyunların nəticələri</h4>

      <div style="display:flex;gap:7px;text-align:center;margin:12px 0">
        <div style="flex:1;background:#dcfce7;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${stats.wins}</b>
          <div style="font-size:12px">Qələbə</div>
          <small>${esc(home.name)}</small>
        </div>

        <div style="flex:1;background:#e2e8f0;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${stats.draws}</b>
          <div style="font-size:12px">Heç-heçə</div>
        </div>

        <div style="flex:1;background:#fee2e2;padding:10px 4px;border-radius:8px">
          <b style="font-size:20px">${stats.losses}</b>
          <div style="font-size:12px">Qələbə</div>
          <small>${esc(away.name)}</small>
        </div>
      </div>

      <p style="font-size:13px;color:#64748b">
        Göstərilən oyun sayı: ${stats.count} · Ümumi qollar: ${stats.totalGoals}
      </p>

      <h4 style="margin-top:18px">Son qarşılaşmalar</h4>

      ${matches.map(match => {
        const h = match.teams?.home || {};
        const a = match.teams?.away || {};
        const g = match.goals || {};

        return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid #eee;font-size:13px">
            <div style="flex:1">
              <div>${esc(h.name)}</div>
              <div style="color:#64748b;margin-top:4px">${esc(a.name)}</div>
            </div>

            <strong style="white-space:nowrap;font-size:16px">
              ${g.home ?? '-'} : ${g.away ?? '-'}
            </strong>

            <small style="color:#64748b;white-space:nowrap">
              ${formatMatchDate(match.fixture?.date)}
            </small>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function loadTeamForm(home, away) {
  const box = document.getElementById('team-form-content');
  if (!box) return;

  if (!home?.id || !away?.id) {
    box.innerHTML = '<p>Komanda məlumatı mövcud deyil.</p>';
    return;
  }

  box.innerHTML = '<p>Son oyunlar və qarşılıqlı nəticələr yüklənir...</p>';

  try {
    const responses = await Promise.all([
      fetch(`/api/team-form/${home.id}`),
      fetch(`/api/team-form/${away.id}`)
    ]);

    if (!responses.every(r => r.ok)) {
      throw new Error('Form məlumatı yoxdur');
    }

    const [h, a] = await Promise.all(
      responses.map(r => r.json())
    );

    /* H2H sorğusu ayrıca icra olunur.
       H2H işləməsə, digər proqnozlar yenə göstəriləcək. */

    let h2hData = null;

    try {
      const h2hResponse = await fetch(
        `/api/h2h/${home.id}/${away.id}`
      );

      if (h2hResponse.ok) {
        h2hData = await h2hResponse.json();
      }
    } catch (e) {
      h2hData = null;
    }

    const points = data => (data.matches || []).reduce(
      (sum, m) =>
        sum + (m.result === 'W' ? 3 : m.result === 'D' ? 1 : 0),
      0
    );

    let analysis = 'Komandaların son oyun forması bir-birinə yaxındır.';

    if (points(h) > points(a) + 3) {
      analysis = `${h.team || home.name} son oyunların nəticələrinə görə daha yaxşı formadadır.`;
    } else if (points(a) > points(h) + 3) {
      analysis = `${a.team || away.name} son oyunların nəticələrinə görə daha yaxşı formadadır.`;
    }

    const prediction = calculatePrediction(
      h.matches || [],
      a.matches || []
    );

    box.innerHTML = `
      ${renderTeamForm(h, home.name)}
      ${renderTeamForm(a, away.name)}

      <div style="padding:14px;background:#edf2f8;border-radius:10px;margin-bottom:14px">
        <h4>🤖 Avtomatik forma analizi</h4>
        <p>${esc(analysis)}</p>
        <small>Analiz son oyunların nəticələrinə əsaslanır.</small>
      </div>

      <div style="padding:14px;background:#fff;border:1px solid #e3e8ef;border-radius:10px;margin-bottom:14px">
        <h3 style="margin-top:0">⚔️ H2H — Qarşılıqlı oyunlar</h3>
        ${h2hData
          ? renderH2H(h2hData, home, away)
          : '<p>Qarşılıqlı oyun məlumatı hazırda əldə edilə bilmədi.</p>'}
      </div>

      ${renderPrediction(prediction, home.name, away.name)}
    `;
  } catch (error) {
    box.innerHTML = '<p>Son 5 oyun məlumatı hazırda əldə edilə bilmədi.</p>';
  }
}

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
      <h3>Matç statistikası</h3>
      ${renderStatistics(data.statistics)}
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>⚽ Matç hadisələri</h3>
      ${renderEvents(data.events)}
    </div>

    <div class="league-group" style="padding:16px;margin-top:14px">
      <h3>📊 Komandaların son 5 oyunu və analiz</h3>
      <div id="team-form-content">Yüklənir...</div>
    </div>
  `;

  loadTeamForm(home, away);
}

async function loadMatchDetails(id) {
  if (!id) return;

  showingDetails = true;
  const current = ++requestNumber;

  matchesBox.innerHTML = '<div class="empty">Matç məlumatları yüklənir...</div>';

  try {
    const response = await fetch(`/api/match/${id}`);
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

async function loadMatches() {
  if (showingDetails) return;

  statusBox.textContent = 'Oyunlar yüklənir...';

  try {
    const response = await fetch(`/api/fixtures?date=${selectedDate}`);
    if (!response.ok) throw new Error('Server xətası');

    const matches = await response.json();

    renderMatches(matches);

    statusBox.textContent = `${selectedDate} · ${matches.length} oyun`;
  } catch (error) {
    statusBox.textContent = 'Məlumat yüklənmədi';
    matchesBox.innerHTML = '<div class="empty">Serverlə əlaqə yaratmaq mümkün olmadı.</div>';
  }
}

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
    }

    return;
  }

  const card = event.target.closest('.match');

  if (card) loadMatchDetails(card.dataset.matchId);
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
