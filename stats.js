
const statsBox = document.getElementById('prediction-stats-content');
const statsRefresh = document.getElementById('refresh-prediction-stats');
const historyBox = document.getElementById('prediction-history-content');

let refreshInProgress = false;
let refreshTimer = null;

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
      <div style="font-size:30px;font-weight:800;color:#42d392;margin:12px 0">${accuracy.toFixed(1)}%</div>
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

function outcomeLabel(predicted, actual) {
  if (actual === null || actual === undefined) return 'Gözləyir';
  return predicted === actual ? 'Düzgün' : 'Səhv';
}

function resultLabel(result) {
  return result === '1' ? 'Ev sahibi qalib' :
         result === 'X' ? 'Heç-heçə' :
         result === '2' ? 'Qonaq qalib' : 'Naməlum';
}

function loadHistoryCard(item) {
  const hasScore = item.actual_home_goals !== null &&
                   item.actual_home_goals !== undefined &&
                   item.actual_away_goals !== null &&
                   item.actual_away_goals !== undefined;

  const actualResult = hasScore
    ? item.actual_home_goals > item.actual_away_goals ? '1'
      : item.actual_home_goals < item.actual_away_goals ? '2' : 'X'
    : null;

  const actualOver = hasScore
    ? item.actual_home_goals + item.actual_away_goals > 2
    : null;

  const actualBTTS = hasScore
    ? item.actual_home_goals > 0 && item.actual_away_goals > 0
    : null;

  const resultStatus = outcomeLabel(item.predicted_result, actualResult);
  const overStatus = outcomeLabel(item.predicted_over_25, actualOver);
  const bttsStatus = outcomeLabel(item.predicted_btts, actualBTTS);

  const date = new Date(item.kickoff).toLocaleString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const statusColor = status =>
    status === 'Düzgün' ? '#42d392' :
    status === 'Səhv' ? '#ff6b6b' : '#e8b85b';

  return `
    <div style="background:#18242d;border:1px solid #293944;border-radius:12px;padding:16px;margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#9aaab5;font-size:12px">
        <span>${escapeHTML(date)}</span>
        <span>${hasScore ? 'Matç bitib' : 'Nəticə gözlənilir'}</span>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin:14px 0">
        <strong style="color:#fff">${escapeHTML(item.home_team)}</strong>
        <strong style="font-size:20px;color:#fff">
          ${hasScore
            ? `${item.actual_home_goals} : ${item.actual_away_goals}`
            : `${Number(item.predicted_home_goals).toFixed(1)} : ${Number(item.predicted_away_goals).toFixed(1)}`
          }
        </strong>
        <strong style="color:#fff;text-align:right">${escapeHTML(item.away_team)}</strong>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px">
        <div style="background:#101820;padding:10px;border-radius:8px">
          <div style="font-size:12px;color:#aab8c2">1X2 proqnozu</div>
          <strong style="color:#fff">${resultLabel(item.predicted_result)}</strong>
          <div style="color:${statusColor(resultStatus)};font-size:12px;margin-top:5px">${resultStatus}</div>
        </div>

        <div style="background:#101820;padding:10px;border-radius:8px">
          <div style="font-size:12px;color:#aab8c2">2.5 qol</div>
          <strong style="color:#fff">${item.predicted_over_25 ? 'Üst' : 'Alt'}</strong>
          <div style="color:${statusColor(overStatus)};font-size:12px;margin-top:5px">${overStatus}</div>
        </div>

        <div style="background:#101820;padding:10px;border-radius:8px">
          <div style="font-size:12px;color:#aab8c2">Hər iki komanda qol</div>
          <strong style="color:#fff">${item.predicted_btts ? 'Bəli' : 'Xeyr'}</strong>
          <div style="color:${statusColor(bttsStatus)};font-size:12px;margin-top:5px">${bttsStatus}</div>
        </div>
      </div>
    </div>
  `;
}

async function loadPredictionStats() {
  if (!statsBox) return;

  try {
    const response = await fetch('/api/predictions/stats', {
      cache: 'no-store'
    });

    if (!response.ok) throw new Error('Statistika alınmadı');

    const data = await response.json();
    if (!data.ok) throw new Error(data.error || 'Statistika xətası');

    const total = Number(data.total || 0);
    const pending = Number(data.pending || 0);

    statsBox.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:22px 0">
        ${statCard('Ümumi proqnoz', total + pending, 'Bütün qeydə alınmış oyunlar')}
        ${statCard('Hesablanmış', total, 'Nəticəsi yoxlanılmış oyunlar')}
        ${statCard('Gözləyən', pending, 'Hələ bitməmiş oyunlar')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:12px 0 22px">
        ${accuracyCard('1X2 dəqiqliyi', data.result, total)}
        ${accuracyCard('2.5 üst/alt dəqiqliyi', data.over25, total)}
        ${accuracyCard('Hər iki komanda qol vuracaq', data.btts, total)}
      </div>

      <p style="color:#9aaab5;font-size:12px">
        Dəqiqlik yalnız nəticəsi müəyyənləşdirilmiş oyunlar əsasında hesablanır.
      </p>
    `;
  } catch (error) {
    console.error('Statistika xətası:', error);
    statsBox.innerHTML = '<div class="empty">Statistika yüklənmədi. Yenidən cəhd et.</div>';
  }
}

async function loadPredictionHistory() {
  if (!historyBox) return;

  try {
    const response = await fetch('/api/predictions/history', {
      cache: 'no-store'
    });

    if (!response.ok) throw new Error('Tarixçə alınmadı');

    const data = await response.json();
    if (!data.ok) throw new Error(data.error || 'Tarixçə xətası');

    const predictions = data.predictions || [];

    if (!predictions.length) {
      historyBox.innerHTML = '<div class="empty">Hələ proqnoz qeydə alınmayıb.</div>';
      return;
    }

    historyBox.innerHTML = predictions.map(loadHistoryCard).join('');
  } catch (error) {
    console.error('Tarixçə xətası:', error);
    historyBox.innerHTML = '<div class="empty">Proqnoz tarixçəsi yüklənmədi.</div>';
  }
}

async function refreshPredictionData() {
  if (refreshInProgress) return;

  refreshInProgress = true;

  if (statsRefresh) {
    statsRefresh.disabled = true;
    statsRefresh.style.opacity = '0.6';
  }

  try {
    await loadPredictionStats();
    await loadPredictionHistory();
  } finally {
    refreshInProgress = false;

    if (statsRefresh) {
      statsRefresh.disabled = false;
      statsRefresh.style.opacity = '1';
    }
  }
}

function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);

  refreshTimer = setInterval(() => {
    if (!document.hidden) {
      refreshPredictionData();
    }
  }, 60000);
}

if (statsRefresh) {
  statsRefresh.addEventListener('click', refreshPredictionData);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    refreshPredictionData();
  }
});

refreshPredictionData();
startAutoRefresh();
