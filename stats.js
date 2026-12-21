
(function () {
  'use strict';

  const statsBox = document.getElementById('prediction-stats-content');
  const statsRefresh = document.getElementById('refresh-prediction-stats');
  const historyBox = document.getElementById('prediction-history-content');

  if (!statsBox || !historyBox) {
    console.error('BOLQOL: Statistika bölmələri tapılmadı.');
    return;
  }

  let statsRefreshTimer = null;
  let analyticsPeriod = 7;
  let refreshInProgress = false;

  function statCard(title, value, subtitle) {
    return `
      <div style="
        background:#ffffff;
        border:1px solid #e3eaf2;
        border-radius:12px;
        padding:18px;
        min-width:0;
      ">
        <div style="color:#718096;font-size:13px">${title}</div>
        <div style="font-size:27px;font-weight:700;color:#172333;margin:8px 0">
          ${value}
        </div>
        <div style="color:#718096;font-size:12px">${subtitle}</div>
      </div>
    `;
  }

  function accuracyCard(title, data) {
    data = data || {};
    return statCard(
      title,
      (Number(data.accuracy) || 0) + '%',
      `${Number(data.correct) || 0} düzgün proqnoz`
    );
  }

  async function getJSON(url) {
    const response = await fetch(url, { cache: 'no-store' });

    if (!response.ok) {
      throw new Error(`Server xətası: ${response.status}`);
    }

    const data = await response.json();

    if (data.ok === false) {
      throw new Error(data.error || 'Məlumat alınmadı');
    }

    return data;
  }

  async function loadAnalytics() {
    const data = await getJSON(
      `/api/predictions/analytics?days=${analyticsPeriod}`
    );

    const daily = Array.isArray(data.daily) ? data.daily : [];

    const bars = daily.map(item => {
      const accuracy = Number(item.accuracy) || 0;
      const date = String(item.date || '').slice(5);

      return `
        <div style="flex:1;min-width:0;text-align:center">
          <div style="
            height:120px;
            display:flex;
            align-items:flex-end;
            justify-content:center;
          ">
            <div style="
              width:70%;
              height:${Math.max(accuracy, 2)}%;
              background:#1769e0;
              border-radius:5px 5px 0 0;
              min-height:3px;
            "></div>
          </div>
          <div style="font-size:10px;color:#718096;margin-top:6px">
            ${date}
          </div>
          <div style="font-size:10px;color:#172333">${accuracy}%</div>
        </div>
      `;
    }).join('');

    const bestType = data.bestType || 'Hələ müəyyən edilməyib';

    return `
      <div style="margin-top:24px">
        <div style="
          display:flex;
          justify-content:space-between;
          align-items:center;
          gap:10px;
          flex-wrap:wrap;
        ">
          <h3 style="color:#172333;margin:0">Dəqiqlik qrafiki</h3>
          <div style="display:flex;gap:7px">
            <button type="button" data-period="7"
              style="padding:8px 13px;border-radius:7px;border:1px solid #d8e1ec;
              background:${analyticsPeriod === 7 ? '#1769e0' : '#ffffff'};
              color:${analyticsPeriod === 7 ? '#ffffff' : '#172333'}">7 gün</button>
            <button type="button" data-period="30"
              style="padding:8px 13px;border-radius:7px;border:1px solid #d8e1ec;
              background:${analyticsPeriod === 30 ? '#1769e0' : '#ffffff'};
              color:${analyticsPeriod === 30 ? '#ffffff' : '#172333'}">30 gün</button>
          </div>
        </div>

        <div style="
          background:#ffffff;
          border:1px solid #e3eaf2;
          border-radius:12px;
          padding:15px;
          margin-top:14px;
        ">
          <div style="color:#718096;font-size:13px;margin-bottom:12px">
            Günlər üzrə nəticə dəqiqliyi
          </div>
          <div style="display:flex;gap:5px;align-items:flex-end">
            ${bars || '<div style="color:#718096">Hələ məlumat yoxdur.</div>'}
          </div>
        </div>

        <div style="
          margin-top:14px;
          background:#ffffff;
          border:1px solid #e3eaf2;
          border-radius:12px;
          padding:15px;
          color:#34465c;
        ">
          <div style="font-size:12px;color:#718096">Ən uğurlu proqnoz növü</div>
          <div style="font-size:17px;font-weight:700;margin-top:7px">
            ${bestType}
          </div>
          <div style="font-size:12px;color:#718096;margin-top:5px">
            Seçilmiş dövr: ${analyticsPeriod} gün
          </div>
        </div>
      </div>
    `;
  }

  async function loadPredictionStats() {
    statsBox.innerHTML = '<div class="empty">Statistika yüklənir...</div>';

    try {
      const data = await getJSON('/api/predictions/stats');

      statsBox.innerHTML = `
        <div style="
          display:grid;
          grid-template-columns:repeat(auto-fit,minmax(135px,1fr));
          gap:12px;
        ">
          ${statCard('Ümumi proqnoz', data.total || 0, 'Yoxlanılmış proqnozlar')}
          ${statCard('Gözləyən', data.pending || 0, 'Nəticəsi gözlənilənlər')}
          ${accuracyCard('1X2 dəqiqliyi', data.result)}
          ${accuracyCard('Over 2.5 dəqiqliyi', data.over25)}
          ${accuracyCard('BTTS dəqiqliyi', data.btts)}
        </div>
      `;

      try {
        const analyticsHTML = await loadAnalytics();
        statsBox.insertAdjacentHTML('beforeend', analyticsHTML);
      } catch (error) {
        statsBox.insertAdjacentHTML(
          'beforeend',
          `<div style="color:#c43b49;margin-top:15px">
            Analitika yüklənmədi: ${error.message}
          </div>`
        );
      }

    } catch (error) {
      statsBox.innerHTML = `
        <div style="color:#c43b49;padding:15px">
          Statistika xətası: ${error.message}
        </div>
      `;
    }
  }

  async function loadPredictionHistory() {
    historyBox.innerHTML = '<div class="empty">Tarixçə yüklənir...</div>';

    try {
      const data = await getJSON('/api/predictions/history');
      const predictions = Array.isArray(data.predictions)
        ? data.predictions
        : [];

      if (!predictions.length) {
        historyBox.innerHTML =
          '<div class="empty">Hələ proqnoz tarixçəsi yoxdur.</div>';
        return;
      }

      historyBox.innerHTML = predictions.map(item => {
        const date = item.kickoff
          ? new Date(item.kickoff).toLocaleString('az-AZ',{timeZone:'Asia/Baku',hourCycle:'h23'})
          : '';

        const result = item.settled
          ? `${item.actual_home_goals} : ${item.actual_away_goals}`
          : 'Gözlənilir';

        const statusColor = item.settled ? '#1769e0' : '#a66b08';

        return `
          <div style="
            background:#ffffff;
            border:1px solid #e3eaf2;
            border-radius:12px;
            padding:15px;
            margin-bottom:10px;
          ">
            <div style="
              display:flex;
              justify-content:space-between;
              gap:10px;
              flex-wrap:wrap;
            ">
              <strong style="color:#172333">
                ${item.home_team || ''} – ${item.away_team || ''}
              </strong>
              <span style="color:${statusColor};font-size:12px">
                ${item.settled ? 'Yoxlanılıb' : 'Gözləyir'}
              </span>
            </div>

            <div style="color:#718096;font-size:12px;margin-top:8px">
              ${date}
            </div>

            <div style="
              display:flex;
              justify-content:space-between;
              gap:10px;
              flex-wrap:wrap;
              margin-top:12px;
              color:#34465c;
              font-size:13px;
            ">
              <span>Proqnoz: ${item.predicted_home_goals} – ${item.predicted_away_goals}</span>
              <span>Nəticə: ${result}</span>
            </div>

            <div style="color:#718096;font-size:12px;margin-top:8px">
              1X2: ${item.predicted_result || '-'} |
              Over 2.5: ${item.predicted_over_25 ? 'Bəli' : 'Xeyr'} |
              BTTS: ${item.predicted_btts ? 'Bəli' : 'Xeyr'}
            </div>
          </div>
        `;
      }).join('');

    } catch (error) {
      historyBox.innerHTML = `
        <div style="color:#c43b49;padding:15px">
          Tarixçə xətası: ${error.message}
        </div>
      `;
    }
  }

  async function refreshPredictionData() {
    if (refreshInProgress) return;

    refreshInProgress = true;

    try {
      await Promise.all([
        loadPredictionStats(),
        loadPredictionHistory()
      ]);
    } finally {
      refreshInProgress = false;
    }
  }

  statsBox.addEventListener('click', function (event) {
    const button = event.target.closest('[data-period]');

    if (!button) return;

    const period = Number(button.dataset.period);

    if (period !== 7 && period !== 30) return;

    analyticsPeriod = period;
    loadPredictionStats();
  });

  if (statsRefresh) {
    statsRefresh.addEventListener('click', refreshPredictionData);
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      refreshPredictionData();
    }
  });

  refreshPredictionData();

  statsRefreshTimer = setInterval(function () {
    if (!document.hidden) {
      refreshPredictionData();
    }
  }, 60000);

})();
