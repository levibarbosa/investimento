/* =========================================================================
   Módulo: Vertice.Cockpit (js/cockpit.js)
   - Renda Passiva Estimada (projeção mensal/anual via DY × quantidade de papéis)
   - Patrimônio real calculado por classe (Ações e FIIs) para integração com Aporte/Projeção
   - Editor rápido de quantidades em carteira
   Consome diretamente os resultados de calcStock e calcFii sem alterá-los.
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  const safeQty = (v) => (ok(v) && v > 0 ? Math.floor(v) : 0);

  /** Calcula a renda passiva estimada de um único ativo usando o DY e a quantidade. */
  function assetIncome(a, kind, c) {
    const qty = safeQty(a.qty);
    const price = ok(a.price) && a.price > 0 ? a.price : 0;
    const pos = qty * price;
    const dyRaw = kind === 'fiis' ? c.dy : c.dyHoje;
    const dy = ok(dyRaw) && dyRaw > 0 ? dyRaw : 0;
    const annual = pos * (dy / 100);
    return { qty, pos, dy, annual, monthly: annual / 12 };
  }

  /** Calcula a renda passiva extra estimada para um valor alocado em um ativo. */
  function extraIncomeForValue(value, kind, c) {
    if (!(ok(value) && value > 0)) return { annual: 0, monthly: 0, dy: 0 };
    const dyRaw = kind === 'fiis' ? c.dy : c.dyHoje;
    const dy = ok(dyRaw) && dyRaw > 0 ? dyRaw : 0;
    const annual = value * (dy / 100);
    return { annual, monthly: annual / 12, dy };
  }

  /** Agrega a projeção de renda passiva mensal/anual e patrimônio real da carteira. */
  function calcPassiveIncome({ stocks, fiis, calcStock, calcFii }) {
    let stocksAnnual = 0, fiisAnnual = 0;
    let stocksPos = 0, fiisPos = 0;
    let totalUnits = 0, activeAssets = 0;

    stocks.forEach((s) => {
      const inc = assetIncome(s, 'acoes', calcStock(s));
      stocksAnnual += inc.annual;
      stocksPos += inc.pos;
      totalUnits += inc.qty;
      if (inc.qty > 0) activeAssets++;
    });

    fiis.forEach((f) => {
      const inc = assetIncome(f, 'fiis', calcFii(f));
      fiisAnnual += inc.annual;
      fiisPos += inc.pos;
      totalUnits += inc.qty;
      if (inc.qty > 0) activeAssets++;
    });

    const totalAnnual = stocksAnnual + fiisAnnual;
    const totalInvested = stocksPos + fiisPos;
    const weightedDY = totalInvested > 0 ? (totalAnnual / totalInvested) * 100 : 0;

    return {
      totalAnnual,
      totalMonthly: totalAnnual / 12,
      totalInvested,
      weightedDY,
      stocksAnnual,
      stocksMonthly: stocksAnnual / 12,
      fiisAnnual,
      fiisMonthly: fiisAnnual / 12,
      stocksPos,
      fiisPos,
      totalUnits,
      activeAssets
    };
  }

  /** Renderiza o bloco dinâmico de números da Renda Passiva Estimada (#incomeStats). */
  function renderIncomeStatsHtml(ctx) {
    const inc = calcPassiveIncome(ctx);
    const { brl, pct } = ctx.fmt;
    const hasPos = inc.totalUnits > 0;
    const sShare = inc.totalAnnual > 0 ? (inc.stocksAnnual / inc.totalAnnual) * 100 : 0;
    const fShare = inc.totalAnnual > 0 ? (inc.fiisAnnual / inc.totalAnnual) * 100 : 0;

    const splitHtml = inc.totalAnnual > 0
      ? `<div class="inc-split-wrap">
           <div class="inc-split-bar" aria-hidden="true">
             <i class="s-acoes" style="flex:0 0 ${sShare.toFixed(2)}%"></i>
             <i class="s-fiis" style="flex:1 1 ${fShare.toFixed(2)}%"></i>
           </div>
           <div class="inc-split-legend">
             <span><span class="cdot" style="--c:var(--c-acoes)"></span>Ações: <b class="mono">${brl(inc.stocksMonthly)}/mês</b> (${pct(sShare, 0)})</span>
             <span><span class="cdot" style="--c:var(--c-fiis)"></span>FIIs: <b class="mono">${brl(inc.fiisMonthly)}/mês</b> (${pct(fShare, 0)})</span>
           </div>
           ${inc.stocksPos > 0 ? '<p class="inc-method-note">Estimativa baseada no DY de 12M dos FIIs e no DY implícito (LPA × Payout) das Ações.</p>' : ''}
         </div>`
      : `<div class="inc-empty-hint">
           <span>Informe a quantidade de ações e cotas que você possui para projetar sua renda passiva e sincronizar seu patrimônio na aba Aporte.</span>
           ${!ctx.posOpen ? '<button type="button" class="link-btn" data-act="pos-toggle">Informar quantidades</button>' : ''}
         </div>`;

    return `
      <div class="inc-main">
        <div class="inc-hero-val">
          <span class="inc-hero-lbl">Projeção mensal estimada</span>
          <div class="inc-monthly">
            <strong>${brl(inc.totalMonthly)}</strong>
            <span>/mês</span>
          </div>
        </div>
        <div class="inc-stats">
          <div class="inc-stat">
            <small>Projeção anual</small>
            <b>${brl(inc.totalAnnual)}</b>
          </div>
          <div class="inc-stat">
            <small>DY médio</small>
            <b class="${hasPos && inc.weightedDY > 0 ? 'gain' : ''}">${hasPos ? pct(inc.weightedDY, 2) : '—'}</b>
          </div>
          <div class="inc-stat">
            <small>Patrimônio (${inc.activeAssets} ${inc.activeAssets === 1 ? 'ativo' : 'ativos'})</small>
            <b>${brl(inc.totalInvested)}</b>
          </div>
        </div>
      </div>
      ${splitHtml}`;
  }

  /** Renderiza o editor rápido de quantidades em carteira (#posDrawer). */
  function renderPosDrawerHtml(ctx) {
    const { stocks, fiis, fmt } = ctx;
    const { esc } = fmt;

    const groupHtml = (title, colorVar, list, kind) => {
      if (!list.length) return '';
      return `
        <div class="pos-group">
          <span class="pos-group-title"><span class="cdot" style="--c:${colorVar}"></span>${title}</span>
          <div class="pos-grid">
            ${list.map((a) => `
              <label class="pos-item">
                <span class="pos-item-tk">${esc(a.ticker || 'Ativo')}</span>
                <input type="text"
                  data-pos-id="${esc(a.id)}"
                  data-pos-kind="${kind}"
                  data-mask="int"
                  inputmode="numeric"
                  autocomplete="off"
                  placeholder="0"
                  aria-label="Quantidade de ${esc(a.ticker)}"
                  value="${safeQty(a.qty) ? safeQty(a.qty) : ''}" />
              </label>`).join('')}
          </div>
        </div>`;
    };

    return `
      <p class="pos-drawer-note">Digite a quantidade atual de cada papel. Os valores são salvos automaticamente e sincronizados com a aba Aporte.</p>
      ${groupHtml('Ações (quantidade de papéis)', 'var(--c-acoes)', stocks, 'acoes')}
      ${groupHtml('Fundos Imobiliários (quantidade de cotas)', 'var(--c-fiis)', fiis, 'fiis')}`;
  }

  /** Renderiza o Cockpit Financeiro da Carteira (Renda Passiva & Patrimônio + atalho para Aporte). */
  function renderCockpitShell(ctx) {
    const { posOpen } = ctx;

    const html = `
      <div class="cockpit-stack">
        <article class="cockpit-card cockpit-card--income" aria-labelledby="cpIncomeTitle">
          <header class="cp-head">
            <div class="cp-title-group">
              <span class="cp-eyebrow"><span class="cp-dot" aria-hidden="true"></span>Patrimônio &amp; Proventos</span>
              <h2 class="cp-title" id="cpIncomeTitle">Renda Passiva Estimada</h2>
            </div>
            <div class="cp-actions">
              <button type="button" class="btn-tool" data-act="pos-toggle" aria-expanded="${posOpen}" aria-pressed="${posOpen}">
                ${posOpen ? 'Fechar posições' : 'Editar posições'}
              </button>
              <button type="button" class="btn-tool btn-tool--accent" data-act="go-aporte">
                Planejar aporte
                <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7h9M7.5 3l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>
          </header>
          <div class="inc-body" id="incomeStats">${renderIncomeStatsHtml(ctx)}</div>
          <div class="pos-drawer" id="posDrawer"${posOpen ? '' : ' hidden'}>
            ${posOpen ? renderPosDrawerHtml(ctx) : ''}
          </div>
        </article>
      </div>`;

    return { html };
  }

  Vertice.Cockpit = {
    assetIncome,
    extraIncomeForValue,
    calcPassiveIncome,
    renderIncomeStatsHtml,
    renderPosDrawerHtml,
    renderCockpitShell
  };
})(window);
