/* =========================================================================
   Módulo: Vertice.Backup (js/backup.js)
   Exportação e importação segura da carteira em JSON a partir do localStorage,
   com validação estrita de esquema e suporte a desfazer (Undo).
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});

  const PORTFOLIO_KEY = 'vertice_v3';
  const SIM_KEY = 'simulainvest_state';
  const THEME_KEY = 'vertice_theme';

  const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const toNum = (v, fallback) => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
    return fallback;
  };
  const makeId = () => 'a' + Math.random().toString(36).slice(2, 10);

  /** Sanitiza um objeto de carteira antes de persistir no localStorage. */
  function sanitizePortfolioPayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Formato JSON inválido.');
    }

    // Aceita envelope { localStorage: { vertice_v3 } }, { data: { ... } } ou o objeto direto de vertice_v3
    const src = (raw.localStorage && typeof raw.localStorage === 'object' && raw.localStorage[PORTFOLIO_KEY])
      || (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : null)
      || raw;

    const hasStocks = Array.isArray(src.stocks);
    const hasFiis = Array.isArray(src.fiis);
    if (!hasStocks && !hasFiis) {
      throw new Error('O arquivo JSON não contém dados válidos de carteira (stocks/fiis).');
    }

    const usedIds = new Set();
    const safeId = (id) => {
      const clean = typeof id === 'string' && id.trim() ? id.trim().slice(0, 24) : makeId();
      if (usedIds.has(clean)) return makeId();
      usedIds.add(clean);
      return clean;
    };

    const VALID_STOCK_THESES = new Set(['dividendos', 'valor', 'crescimento']);
    const VALID_FII_THESES = new Set(['papel', 'tijolo', 'fof']);

    const stocks = (hasStocks ? src.stocks : []).filter((s) => s && typeof s === 'object').map((s) => {
      const item = {
        id: safeId(s.id),
        ticker: String(s.ticker || '').toUpperCase().replace(/\s+/g, '').slice(0, 10),
        price: toNum(s.price, null),
        lpa: toNum(s.lpa, null),
        payout: toNum(s.payout, 100),
        cagr: toNum(s.cagr, 0),
        dy: toNum(s.dy, 8),
        years: Math.max(0, Math.min(40, Math.round(toNum(s.years, 5))))
      };
      const tese = typeof s.tese === 'string' ? s.tese.trim().toLowerCase() : '';
      if (VALID_STOCK_THESES.has(tese)) item.tese = tese;
      const vpa = toNum(s.vpa, null);
      if (isFiniteNum(vpa) && vpa > 0) item.vpa = vpa;
      const gordonKe = toNum(s.gordonKe, null);
      if (isFiniteNum(gordonKe) && gordonKe > 0 && gordonKe < 100) item.gordonKe = gordonKe;
      const gordonG = toNum(s.gordonG, null);
      if (isFiniteNum(gordonG) && gordonG >= 0 && gordonG < 50) item.gordonG = gordonG;
      const plHist = toNum(s.plHist, null);
      if (isFiniteNum(plHist) && plHist > 0 && plHist < 500) item.plHist = plHist;
      const qty = Math.max(0, Math.round(toNum(s.qty, 0)));
      if (qty > 0) item.qty = qty;
      return item;
    }).filter((s) => s.ticker);

    const fiis = (hasFiis ? src.fiis : []).filter((f) => f && typeof f === 'object').map((f) => {
      const item = {
        id: safeId(f.id),
        ticker: String(f.ticker || '').toUpperCase().replace(/\s+/g, '').slice(0, 10),
        price: toNum(f.price, null),
        div12m: toNum(f.div12m, null),
        ipca: toNum(f.ipca, 0),
        premio: toNum(f.premio, 0)
      };
      const tese = typeof f.tese === 'string' ? f.tese.trim().toLowerCase() : '';
      if (VALID_FII_THESES.has(tese)) item.tese = tese;
      const pvp = toNum(f.pvp, null);
      if (isFiniteNum(pvp) && pvp > 0) item.pvp = pvp;
      const qty = Math.max(0, Math.round(toNum(f.qty, 0)));
      if (qty > 0) item.qty = qty;
      return item;
    }).filter((f) => f.ticker);

    const clean = {
      stocks,
      fiis,
      ipcaPlus: toNum(src.ipcaPlus, 7),
      sort: src.sort === 'planilha' ? 'planilha' : 'margem',
      onlyBelow: src.onlyBelow === true
    };

    if (src.aporte && typeof src.aporte === 'object') {
      clean.aporte = {
        amount: toNum(src.aporte.amount, 3000),
        mode: src.aporte.mode === 'igual' ? 'igual' : 'margem',
        stocks: src.aporte.stocks !== false,
        fiis: src.aporte.fiis !== false,
        view: src.aporte.view === 'ativos' ? 'ativos' : 'carteira'
      };
    }

    if (Array.isArray(src.carteira) && src.carteira.length) {
      clean.carteira = src.carteira.filter((c) => c && typeof c === 'object').map((c, i) => ({
        id: String(c.id || makeId()).slice(0, 24),
        name: String(c.name || 'Classe ' + (i + 1)).slice(0, 28),
        cur: toNum(c.cur, null),
        target: Math.max(0, Math.min(100, toNum(c.target, 0))),
        ...(c.manualCur === true ? { manualCur: true } : {}),
        ...(isFiniteNum(c.color) ? { color: c.color } : {})
      }));
    }

    const simState = raw.localStorage && typeof raw.localStorage === 'object' && raw.localStorage[SIM_KEY] && typeof raw.localStorage[SIM_KEY] === 'object'
      ? raw.localStorage[SIM_KEY]
      : null;

    const theme = raw.localStorage && (raw.localStorage[THEME_KEY] === 'dark' || raw.localStorage[THEME_KEY] === 'light')
      ? raw.localStorage[THEME_KEY]
      : null;

    return { portfolio: clean, simState, theme };
  }

  /** Exporta os dados atuais do localStorage em um arquivo .json formatado. */
  function exportPortfolio(hooks = {}) {
    if (typeof hooks.flushSave === 'function') hooks.flushSave();

    let portfolioData = null;
    let simData = null;
    let themeData = null;

    try {
      const rawP = localStorage.getItem(PORTFOLIO_KEY);
      portfolioData = rawP ? JSON.parse(rawP) : null;
      const rawS = localStorage.getItem(SIM_KEY);
      simData = rawS ? JSON.parse(rawS) : null;
      themeData = localStorage.getItem(THEME_KEY);
    } catch (e) {
      if (hooks.getSnapshot) portfolioData = hooks.getSnapshot();
    }

    if (!portfolioData && hooks.getSnapshot) {
      portfolioData = hooks.getSnapshot();
    }

    const payload = {
      app: 'vertice',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      localStorage: {
        [PORTFOLIO_KEY]: portfolioData,
        ...(simData ? { [SIM_KEY]: simData } : {}),
        ...(themeData ? { [THEME_KEY]: themeData } : {})
      }
    };

    const json = JSON.stringify(payload, null, 2);
    const dateTag = new Date().toISOString().slice(0, 10);
    const fileName = `vertice-carteira-${dateTag}.json`;

    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    if (typeof hooks.toast === 'function') {
      hooks.toast(`Backup exportado (${fileName})`);
    }
  }

  /** Importa um arquivo .json validado para o localStorage, com opção de Desfazer. */
  function importPortfolioFile(file, hooks = {}) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      if (hooks.toast) hooks.toast('Arquivo muito grande (limite de 5 MB).');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      if (hooks.toast) hooks.toast('Não foi possível ler o arquivo selecionado.');
    };
    reader.onload = () => {
      try {
        if (typeof hooks.flushSave === 'function') hooks.flushSave();

        const parsed = JSON.parse(String(reader.result || '').replace(/^\uFEFF/, ''));
        const { portfolio, simState, theme } = sanitizePortfolioPayload(parsed);

        // Snapshot anterior do localStorage para permitir Desfazer
        let prevPortfolio = null, prevSim = null, prevTheme = null;
        try {
          prevPortfolio = localStorage.getItem(PORTFOLIO_KEY);
          prevSim = localStorage.getItem(SIM_KEY);
          prevTheme = localStorage.getItem(THEME_KEY);
        } catch (e) {}

        localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(portfolio));
        if (simState) localStorage.setItem(SIM_KEY, JSON.stringify(simState));
        if (theme) localStorage.setItem(THEME_KEY, theme);

        if (typeof hooks.onImported === 'function') {
          hooks.onImported({ portfolio, simState, theme });
        }

        if (typeof hooks.toast === 'function') {
          const nS = portfolio.stocks.length;
          const nF = portfolio.fiis.length;
          hooks.toast(
            `Carteira importada: ${nS} ${nS === 1 ? 'ação' : 'ações'} e ${nF} ${nF === 1 ? 'FII' : 'FIIs'}`,
            'Desfazer',
            () => {
              try {
                if (prevPortfolio != null) localStorage.setItem(PORTFOLIO_KEY, prevPortfolio);
                else localStorage.removeItem(PORTFOLIO_KEY);
                if (prevSim != null) localStorage.setItem(SIM_KEY, prevSim);
                if (prevTheme != null) localStorage.setItem(THEME_KEY, prevTheme);
              } catch (e) {}
              if (typeof hooks.onImported === 'function') {
                hooks.onImported({ restored: true, theme: prevTheme });
              }
            },
            7000
          );
        }
      } catch (err) {
        if (typeof hooks.toast === 'function') {
          hooks.toast('Erro ao importar JSON: ' + (err && err.message ? err.message : 'arquivo inválido.'));
        }
      }
    };
    reader.readAsText(file, 'UTF-8');
  }

  Vertice.Backup = {
    exportPortfolio,
    importPortfolioFile,
    sanitizePortfolioPayload
  };
})(window);
