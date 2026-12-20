
const statsBox = document.getElementById('prediction-stats-content');
const statsRefresh = document.getElementById('refresh-prediction-stats');

function statCard(title, value, subtitle) {
  return `
    <div style="
      background:#18242d;
      border:1px solid #293944;
      border-radius:12px;
      padding:18px;
      min-width:0;
    ">
      <div style="color:#aab8c2;font-size:13px;margin-bottom:10px">
        ${title}
      </div>
      <div style="font-size:28px;font-weight:800;color:#fff">
        ${value}
      </div>
      <div style="color:#9aaab5;font-size:12px;margin-top:7px">
        ${subtitle}
      </div>
    </div>
  `;
}

function accuracyCard(title, data, total) {
  const correct = Number(data?.correct || 0);
  const accuracy = Number(data?.accuracy || 0);
  const wrong = Math.max(0, total - correct);

  return `
    <div style="
      background:#18242d;
      border:1px solid #293944;
      border-radius:12px;
      padding:18px;
    ">
      <div style="font-size:15px;color:#dce5eb;font-weight:700">
        ${title}
      </div>

      <div style="font-size:30px;font-weight:800;color:#42d392;margin:12px 0">
        ${accuracy.toFixed(1)}%
      </div>

      <div style="height:7px;background:#30404b;border-radius:10px;overflow:hidden">
        <div style="
          width:${Math.max(0, Math.min(100, accuracy))}%;
          height:100%;
          background:#42d392;
          border-radius:10px;
        "></div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px;color:#aab8c2;font-size:12px">
        <span>Düzgün: ${correct}</span>
        <span>Səhv: ${wrong}</span>
      </div>
    </div>
  `;
}

async function loadPredictionStats() {
  if (!statsBox) return;

  statsBox.innerHTML = '<div class="empty">Statistika yüklənir…</div>';

  try {
    const response = await fetch('/api/predictions/stats', {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error('Statistika serverdən alınmadı');
    }

    const data = await response.json();

    if (!data.ok) {
      throw new Error(data.error || 'Statistika xətası');
    }

    const total = Number(data.total || 0);
    const pending = Number(data.pending || 0);
    const allPredictions = total + pending;

    statsBox.innerHTML = `
      <div style="
        display:grid;
        grid-template-columns:repeat(auto-fit,minmax(145px,1fr));
        gap:12px;
        margin:22px 0;
      ">
        ${statCard('Ümumi proqnoz', allPredictions, 'Bütün qeydə alınmış oyunlar')}
        ${statCard('Hesablanmış', total, 'Nəticəsi yoxlanılmış oyunlar')}
        ${statCard('Gözləyən', pending, 'Hələ bitməmiş oyunlar')}
      </div>

      <div style="
        display:grid;
        grid-template-columns:repeat(auto-fit,minmax(210px,1fr));
        gap:12px;
        margin:12px 0 22px;
      ">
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

    statsBox.innerHTML = `
      <div class="empty">
        Statistika yüklənmədi. İnternet bağlantısını yoxlayıb yenidən cəhd et.
      </div>
    `;
  }
}

if (statsRefresh) {
  statsRefresh.addEventListener('click', loadPredictionStats);
}

loadPredictionStats();
