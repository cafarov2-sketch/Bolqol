
const statsBox = document.getElementById('prediction-stats-content');
const statsRefresh = document.getElementById('refresh-prediction-stats');

function statCard(title, value, subtitle) {
  return `
    <div style="background:#18242d;border:1px solid #293944;border-radius:12px;padding:18px">
      <div style="color:#aab8c2;font-size:13px;margin-bottom:10px">${title}</div>
      <div style="font-size:28px;font-weight:800;color:#fff">${value}</div>
      <div style="color:#9aaab5;font-size:12px;margin-top:7px">${subtitle}</div>
    </div>
  `;
}

function accuracyCard(title, data, total) {
  const correct = Number(data?.correct || 0);
  const accuracy = Number(data?.accuracy || 0);
  const wrong = Math.max(0, total - correct);

  return `
    <div style="background:#18242d;border:1px solid #293944;border-radius:12px;padding:18px">
      <div style="font-size:15px;color:#dce5eb;font-weight:700">${title}</div>
      <div style="font-size:30px;font-weight:800;color:#42d392;margin:12px 0">
        ${accuracy.toFixed(1)}%
      </div>
      <div style="height:7px;background:#30404b;border-radius:10px;overflow:hidden">
        <div style="width:${Math.max(0,Math.min(100,accuracy))}%;height:100%;background:#42d392"></div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px;color:#aab8c2;font-size:12px">
        <span>Düzgün: ${correct}</span>
        <span>Səhv: ${wrong}</span>
      </div>
    </div>
  `;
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

function outcomeLabel(value) {
  return value === '1' ? '1 (Ev sahibi)' :
         value === 'X' ? 'X (Heç-heçə)' :
         value === '2' ? '2 (Qonaq)' : '—';
}

function compareResult(prediction, home, away) {
  if (home == null || away == null) return null;
  const actual = home > away ? '1' : home < away ? '2' : 'X';
  return prediction === actual;
}

function compareOver(prediction, home, away) {
  if (home == null || away == null) return null;
  return prediction === (home + away > 2);
}

function compareBTTS(prediction, home, away) {
  if (home == null || away == null) return null;
  return prediction === (home > 0 && away > 0);
}

function resultBadge(value) {
  if (value === null) {
    return '<span style="color:#e5b95c">Gözləyir</span>';
  }

  return value
    ? '<span style="color:#42d392;font-weight:700">Düzgün ✓</span>'
    : '<span style="color:#ff7777;font-weight:700">Səhv ✕</span>';
}

async function loadPredictionStats() {
  if (!statsBox) return;

  statsBox.innerHTML = '<div class="empty">Statistika yüklənir…</div>';

  try {
    const response = await fetch('/api/predictions/stats', {
      cache: 'no-store'
    });

    if (!response.ok) throw new Error('Statistika alınmadı');

    const data = await response.json();
    if (!data.ok) throw new Error(data.error || 'Statistika xətası');

    const total = Number(data.total || 0);
    const pending = Number(data.pending || 0);
    const allPredictions = total + pending;

    statsBox.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:22px 0">
        ${statCard('Ümumi proqnoz', allPredictions, 'Bütün qeydə alınmış oyunlar')}
        ${statCard('Hesablanmış', total, 'Nəticəsi yoxlanılmış oyunlar')}
        ${statCard('Gözləyən', pending, 'Hələ bitməmiş oyunlar')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:12px 0 22px">
        ${accuracyCard('1X2 dəqiqliyi', data.result, total)}
        ${accuracyCard('2.5 üst/alt dəqiqliyi', data.over25, total)}
        ${accuracyCard('Hər iki komanda qol vuracaq', data.btts, total)}
      </div>

      <p style="color:#9aaab5;font-size:12px;margin-top:12px">
        Dəqiqlik yalnız nəticəsi müəyyənləşdirilmiş oyunlar əsasında hesablanır.
      </p>
    `;
  } catch (error) {
    console.error('BOLQOL statistikası:', error);
    statsBox.innerHTML = '<div class="empty">Statistika yüklənmədi. Yenidən cəhd et.</div>';
  }
}

async function loadPredictionHistory() {
  const box = document.getElementById('prediction-history-content');
  if (!box) return;

  box.innerHTML = '<div class="empty">Proqnoz tarixçəsi yüklənir…</div>';

  try {
    const response = await fetch('/api/predictions/history', {
      cache: 'no-store'
    });

    if (!response.ok) throw new Error('Tarixçə alınmadı');

    const data = await response.json();
    if (!data.ok) throw new Error(data.error || 'Tarixçə xətası');

    const predictions = data.predictions || [];

    if (!predictions.length) {
      box.innerHTML = '<div class="empty">Hələ qeydə alınmış proqnoz yoxdur.</div>';
      return;
    }

    box.innerHTML = predictions.map(item => {
      const homeGoals = item.actual_home_goals;
      const awayGoals = item.actual_away_goals;
      const settled = item.settled === true;

      const resultCheck = settled
        ? compareResult(item.predicted_result, homeGoals, awayGoals)
        : null;

      const overCheck = settled
        ? compareOver(item.predicted_over_25, homeGoals, awayGoals)
        : null;

      const bttsCheck = settled
        ? compareBTTS(item.predicted_btts, homeGoals, awayGoals)
        : null;

      const kickoff = item.kickoff
        ? new Date(item.kickoff).toLocaleString('az-AZ', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })
        : 'Tarix göstərilməyib';

      const predictedHome = Number(item.predicted_home_goals);
      const predictedAway = Number(item.predicted_away_goals);

      return `
        <article style="background:#18242d;border:1px solid #293944;border-radius:13px;padding:17px;margin-bottom:12px">

          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#9aaab5;font-size:12px">
            <span>${escapeHTML(kickoff)}</span>
            <span>${settled
              ? '<span style="color:#42d392">Oyun bitib</span>'
              : '<span style="color:#e5b95c">Nəticə gözlənilir</span>'}
            </span>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin:17px 0">
            <strong style="color:#fff;flex:1">${escapeHTML(item.home_team)}</strong>

            <div style="text-align:center;min-width:90px">
              <div style="color:#9aaab5;font-size:11px">Proqnoz</div>
              <strong style="color:#fff;font-size:18px">
                ${Number.isFinite(predictedHome) ? predictedHome.toFixed(1) : '—'} :
                ${Number.isFinite(predictedAway) ? predictedAway.toFixed(1) : '—'}
              </strong>

              <div style="color:#9aaab5;font-size:11px;margin-top:5px">Faktiki</div>
              <strong style="color:#42d392;font-size:18px">
                ${settled ? `${homeGoals} : ${awayGoals}` : '— : —'}
              </strong>
            </div>

            <strong style="color:#fff;flex:1;text-align:right">${escapeHTML(item.away_team)}</strong>
          </div>

          <div style="border-top:1px solid #30404b;padding-top:13px;display:grid;gap:9px;font-size:13px">

            <div style="display:flex;justify-content:space-between;gap:8px">
              <span style="color:#aab8c2">1X2: ${outcomeLabel(item.predicted_result)}</span>
              ${resultBadge(resultCheck)}
            </div>

            <div style="display:flex;justify-content:space-between;gap:8px">
              <span style="color:#aab8c2">2.5 üst/alt: ${item.predicted_over_25 ? 'Üst' : 'Alt'}</span>
              ${resultBadge(overCheck)}
            </div>

            <div style="display:flex;justify-content:space-between;gap:8px">
              <span style="color:#aab8c2">Hər iki komanda qol vuracaq: ${item.predicted_btts ? 'Bəli' : 'Xeyr'}</span>
              ${resultBadge(bttsCheck)}
            </div>

          </div>
        </article>
      `;
    }).join('');

  } catch (error) {
    console.error('BOLQOL tarixçə:', error);
    box.innerHTML = '<div class="empty">Proqnoz tarixçəsi yüklənmədi. Yenidən cəhd et.</div>';
  }
}

if (statsRefresh) {
  statsRefresh.addEventListener('click', async () => {
    await loadPredictionStats();
    await loadPredictionHistory();
  });
}

loadPredictionStats();
loadPredictionHistory();
