/* =========================================================================
   Módulo: Vertice.Valuation (js/valuation.js)
   - Catálogo de Teses / Classificação de Ativos (Ações e FIIs)
   - Motor complementar de Valuation:
       * Modelo de Gordon (DDM) com parâmetros conservadores (ke=10%, g=4%)
       * Múltiplos Históricos & PEG Ratio (P/L frente ao crescimento)
       * P/VP Alvo para FIIs de Papel (teto dinâmico recebido via parâmetro)
   - Tratamento estrito contra NaN, divisão por zero e números negativos
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);

  const DEFAULT_GORDON_KE = 10; // Taxa de desconto conservadora (% a.a.)
  const DEFAULT_GORDON_G = 4;   // Taxa de crescimento perpétuo conservadora (% a.a.)

  /**
   * Ícones vetoriais oficiais da biblioteca Lucide (stroke-width 2, 24x24).
   * Substituem integralmente emojis e símbolos de texto para consistência visual.
   */
  const LUCIDE_PATHS = {
    building:
      '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/>' +
      '<path d="M9 22v-4h6v4"/>' +
      '<path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/>' +
      '<path d="M12 10h.01"/><path d="M12 14h.01"/>' +
      '<path d="M16 10h.01"/><path d="M16 14h.01"/>' +
      '<path d="M8 10h.01"/><path d="M8 14h.01"/>',
    'file-text':
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/>' +
      '<path d="M14 2v4a2 2 0 0 0 2 2h4"/>' +
      '<path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    'pie-chart':
      '<path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/>' +
      '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/>',
    briefcase:
      '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>' +
      '<rect width="20" height="14" x="2" y="6" rx="2"/>',
    scale:
      '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/>' +
      '<path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/>' +
      '<path d="M7 21h10"/><path d="M12 3v18"/>' +
      '<path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
    'trending-up':
      '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/>' +
      '<polyline points="16 7 22 7 22 13"/>',
    'alert-triangle':
      '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/>' +
      '<path d="M12 9v4"/><path d="M12 17h.01"/>',
    check:
      '<path d="M20 6 9 17l-5-5"/>'
  };

  /** Renderiza um ícone Lucide padronizado como SVG inline. */
  function renderIcon(name, size = 16, extraClass = '') {
    const body = LUCIDE_PATHS[name] || LUCIDE_PATHS.briefcase;
    const cls = extraClass ? `lucide lucide-${name} ${extraClass}` : `lucide lucide-${name}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true">${body}</svg>`;
  }

  /** Definições oficiais de Teses para Ações e FIIs. */
  const THESES = {
    acoes: [
      {
        key: 'dividendos',
        label: 'Dividendos',
        icon: 'briefcase',
        shortDesc: 'Foco em Renda · Bancos, Saneamento',
        heroHint: 'Destaca Bazin'
      },
      {
        key: 'valor',
        label: 'Valor',
        icon: 'scale',
        shortDesc: 'Cíclicas e Commodities · Vale, Klabin',
        heroHint: 'Destaca Graham'
      },
      {
        key: 'crescimento',
        label: 'Crescimento',
        icon: 'trending-up',
        shortDesc: 'Tech / Varejo · Weg, Big Techs',
        heroHint: 'Destaca Gordon & PEG'
      }
    ],
    fiis: [
      {
        key: 'papel',
        label: 'Papel',
        icon: 'file-text',
        shortDesc: 'Fundo de Recebíveis / CRI · P/VP Alvo dinâmico',
        heroHint: 'Destaca P/VP'
      },
      {
        key: 'tijolo',
        label: 'Tijolo',
        icon: 'building',
        shortDesc: 'Galpões, Shoppings, Lajes',
        heroHint: 'Destaca Preço-teto'
      },
      {
        key: 'fof',
        label: 'FOF',
        icon: 'pie-chart',
        shortDesc: 'Fundo de Fundos · Duplo desconto',
        heroHint: 'Destaca Teto & P/VP'
      }
    ]
  };

  const VALID_KEYS = {
    acoes: new Set(THESES.acoes.map((t) => t.key)),
    fiis: new Set(THESES.fiis.map((t) => t.key))
  };

  /** Retorna a lista de teses disponíveis para uma categoria ('acoes' | 'fiis'). */
  function listTheses(kind) {
    return kind === 'fiis' ? THESES.fiis : THESES.acoes;
  }

  /** Normaliza a tese de um ativo com fallback retrocompatível para dados antigos. */
  function normalizeThesis(kind, asset) {
    const k = kind === 'fiis' ? 'fiis' : 'acoes';
    const raw = asset && typeof asset.tese === 'string' ? asset.tese.trim().toLowerCase() : '';
    if (VALID_KEYS[k].has(raw)) return raw;
    if (k === 'fiis') {
      return asset && ok(asset.ipca) && asset.ipca > 0 ? 'papel' : 'tijolo';
    }
    return 'dividendos';
  }

  /** Retorna os metadados da tese de um ativo. */
  function getThesisMeta(kind, keyOrAsset) {
    const k = kind === 'fiis' ? 'fiis' : 'acoes';
    const key = typeof keyOrAsset === 'string'
      ? (VALID_KEYS[k].has(keyOrAsset) ? keyOrAsset : normalizeThesis(k, null))
      : normalizeThesis(k, keyOrAsset);
    return listTheses(k).find((t) => t.key === key) || listTheses(k)[0];
  }

  /**
   * Modelo de Gordon (Dividend Discount Model):
   *   Preço Justo = (D0 × (1 + g)) / (ke - g)
   *
   * Proteções:
   * - Rejeita D0 <= 0, NaN ou infinito
   * - Rejeita ke <= 0 ou g < 0
   * - Evita divisão por zero ou denominador negativo exigindo ke > g
   */
  function calcGordon(lastDividend, discountRatePct = DEFAULT_GORDON_KE, growthRatePct = DEFAULT_GORDON_G) {
    if (!ok(lastDividend) || lastDividend <= 0) return NaN;
    if (!ok(discountRatePct) || !ok(growthRatePct)) return NaN;

    const ke = discountRatePct / 100;
    const g = growthRatePct / 100;
    if (ke <= 0 || g < 0) return NaN;

    const denom = ke - g;
    if (denom <= 1e-6) return NaN; // divisão por zero ou taxa de desconto <= crescimento

    const fairPrice = (lastDividend * (1 + g)) / denom;
    return ok(fairPrice) && fairPrice > 0 ? fairPrice : NaN;
  }

  /**
   * Múltiplos Históricos & PEG Ratio (Ações):
   *   P/L = Cotação / LPA
   *   PEG = (P/L) / CAGR (%)
   *
   * Proteções:
   * - Rejeita cotação <= 0, LPA <= 0 (prejuízo) ou CAGR <= 0 (divisão por zero / contração)
   * - Prepara avaliação frente ao P/L histórico opcional (historicalPl)
   */
  function calcPegAndMultiples(price, lpa, growthPct, historicalPl) {
    const pl = ok(price) && price > 0 && ok(lpa) && lpa > 0 ? price / lpa : NaN;
    const peg = ok(pl) && pl > 0 && ok(growthPct) && growthPct > 0 ? pl / growthPct : NaN;

    let pegStatus = 'na';
    let pegLabel = 'N/A';
    let pegTone = '';
    if (ok(peg)) {
      if (peg <= 1.0) {
        pegStatus = 'undervalued';
        pegLabel = 'Descontado';
        pegTone = 'gain';
      } else if (peg <= 1.5) {
        pegStatus = 'fair';
        pegLabel = 'Justo';
        pegTone = 'warn';
      } else {
        pegStatus = 'expensive';
        pegLabel = 'Esticado';
        pegTone = 'loss';
      }
    }

    // Preço justo implícito em PEG = 1,0 (onde P/L justo = taxa de crescimento %)
    const pegFairPrice = ok(lpa) && lpa > 0 && ok(growthPct) && growthPct > 0
      ? lpa * growthPct
      : NaN;
    const pegMargem = ok(pegFairPrice) && ok(price) && price > 0
      ? ((pegFairPrice - price) / price) * 100
      : NaN;

    // Base pronta para Múltiplos Históricos (quando P/L histórico médio for informado)
    const hasHistPl = ok(historicalPl) && historicalPl > 0;
    const histFairPrice = hasHistPl && ok(lpa) && lpa > 0 ? lpa * historicalPl : NaN;
    const plDiscount = hasHistPl && ok(pl) && pl > 0 ? ((historicalPl - pl) / historicalPl) * 100 : NaN;

    return {
      pl,
      peg,
      pegStatus,
      pegLabel,
      pegTone,
      pegFairPrice,
      pegMargem,
      histFairPrice,
      plDiscount
    };
  }

  /**
   * P/VP Alvo para FIIs de Papel:
   *   Teto dinâmico recebido via parâmetro `pvpCap` (ex.: state.pvpPaperCap)
   *   VP = Cotação / P/VP
   *   Preço-teto P/VP = VP × pvpCap
   */
  function calcPaperPvp(price, pvp, pvpCap = 1.05) {
    const validCap = ok(pvpCap) && pvpCap > 0;
    const cap = validCap ? pvpCap : NaN;
    const validPvp = ok(pvp) && pvp > 0;
    const validPrice = ok(price) && price > 0;
    const vp = validPrice && validPvp ? price / pvp : NaN;
    const pvpTeto = ok(vp) && validCap ? vp * cap : NaN;
    const pvpMargem = validPvp && validCap ? ((cap - pvp) / pvp) * 100 : NaN;
    const overCap = validPvp && validCap && pvp > cap;
    return { cap, vp, pvpTeto, pvpMargem, overCap };
  }

  /**
   * Enriquece o resultado de calcStock(s) com Tese, Gordon e PEG/Múltiplos
   * sem alterar os campos originais (teto, margem, ratio, graham, etc.).
   */
  function enrichStock(s, base) {
    const tese = normalizeThesis('acoes', s);
    const teseMeta = getThesisMeta('acoes', tese);

    // Último dividendo por ação (D0): usa LPA × Payout% se ambos positivos
    const d0 = ok(s.lpa) && s.lpa > 0 && ok(s.payout) && s.payout > 0
      ? s.lpa * (s.payout / 100)
      : NaN;

    const gordonKe = ok(s.gordonKe) && s.gordonKe > 0 ? s.gordonKe : DEFAULT_GORDON_KE;
    const gordonG = ok(s.gordonG) && s.gordonG >= 0 ? s.gordonG : DEFAULT_GORDON_G;
    const gordon = calcGordon(d0, gordonKe, gordonG);
    const gordonMargem = ok(gordon) && ok(s.price) && s.price > 0
      ? ((gordon - s.price) / s.price) * 100
      : NaN;

    const mult = calcPegAndMultiples(s.price, s.lpa, s.cagr, s.plHist);
    const ratioOf = (fair) => (ok(fair) && fair > 0 && ok(s.price) && s.price > 0 ? s.price / fair : NaN);

    let card = { teto: base.teto, margem: base.margem, ratio: base.ratio, basisLabel: 'Bazin' };
    if (tese === 'valor') {
      card = {
        teto: base.graham,
        margem: base.grahamMargem,
        ratio: ratioOf(base.graham),
        basisLabel: 'Graham'
      };
    } else if (tese === 'crescimento') {
      if (ok(gordon)) {
        card = {
          teto: gordon,
          margem: gordonMargem,
          ratio: ratioOf(gordon),
          basisLabel: 'Gordon'
        };
      } else {
        card = {
          teto: mult.pegFairPrice,
          margem: mult.pegMargem,
          ratio: ratioOf(mult.pegFairPrice),
          basisLabel: 'PEG 1,0'
        };
      }
    }

    return {
      ...base,
      tese,
      teseMeta,
      d0,
      gordonKe,
      gordonG,
      gordon,
      gordonMargem,
      bazin: base.teto,
      bazinMargem: base.margem,
      card,
      ...mult
    };
  }

  /**
   * Enriquece o resultado de calcFii(f) com Tese e P/VP Alvo dinâmico para Papel
   * sem alterar os campos originais (taxa, teto, margem, dy, vp, ratio).
   */
  function enrichFii(f, base, pvpCap = 1.05) {
    const tese = normalizeThesis('fiis', f);
    const teseMeta = getThesisMeta('fiis', tese);
    const pvpInfo = calcPaperPvp(f.price, f.pvp, pvpCap);
    const pvpAlert = tese === 'papel' && pvpInfo.overCap;
    const ratioOf = (fair) => (ok(fair) && fair > 0 && ok(f.price) && f.price > 0 ? f.price / fair : NaN);

    let card = { teto: base.teto, margem: base.margem, ratio: base.ratio, basisLabel: 'NTN-B' };
    if (tese === 'papel') {
      // Para FII de Papel, respeita o teto mais conservador entre NTN-B e o limite dinâmico de P/VP
      let effTeto = base.teto;
      let basisLabel = 'NTN-B';
      if (ok(pvpInfo.pvpTeto) && (!ok(base.teto) || pvpInfo.pvpTeto < base.teto)) {
        effTeto = pvpInfo.pvpTeto;
        const capTxt = ok(pvpInfo.cap) ? pvpInfo.cap.toFixed(2).replace('.', ',') : '—';
        basisLabel = `P/VP ${capTxt}x`;
      }
      const effMargem = ok(effTeto) && ok(f.price) && f.price > 0
        ? ((effTeto - f.price) / f.price) * 100
        : NaN;
      card = { teto: effTeto, margem: effMargem, ratio: ratioOf(effTeto), basisLabel };
    }

    return {
      ...base,
      tese,
      teseMeta,
      pvpCap: pvpInfo.cap,
      pvpTeto: pvpInfo.pvpTeto,
      pvpMargem: pvpInfo.pvpMargem,
      pvpOverCap: pvpInfo.overCap,
      pvpAlert,
      card
    };
  }

  /** Renderiza a badge glassmórfica translúcida da Tese para o canto superior direito do card. */
  function renderThesisBadge(kind, teseOrAsset) {
    const meta = getThesisMeta(kind, teseOrAsset);
    return `<span class="thesis-badge thesis-badge--${meta.key}" title="${meta.shortDesc} · ${meta.heroHint}"><span class="tb-ico" aria-hidden="true">${renderIcon(meta.icon, 16)}</span><span class="tb-txt">${meta.label}</span></span>`;
  }

  Vertice.Valuation = {
    DEFAULT_GORDON_KE,
    DEFAULT_GORDON_G,
    THESES,
    renderIcon,
    listTheses,
    normalizeThesis,
    getThesisMeta,
    calcGordon,
    calcPegAndMultiples,
    calcPaperPvp,
    enrichStock,
    enrichFii,
    renderThesisBadge
  };
})(window);
