/* =========================================================================
   Módulo: Vertice.Bento (js/bento.js)
   - Agrupamento visual da carteira em "Ações" e "Fundos Imobiliários (FIIs)"
   - Renderização modular em Bento Grid (Carteira e Compras do Aporte)
   - Aplicação estrita da classe .mono exclusivamente sobre valores numéricos
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});
  const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const ok = isFiniteNum;

  function rulerDomain(ratios) {
    const r = ratios.filter(ok);
    let lo = Math.min(0.8, ...r), hi = Math.max(1.2, ...r);
    lo = Math.max(0.15, lo);
    hi = Math.min(2.2, hi);
    const pad = (hi - lo) * 0.07;
    return [Math.max(0, lo - pad), hi + pad];
  }

  const xPos = (v, [lo, hi]) => ((v - lo) / (hi - lo)) * 100;

  const PICK_SVG = '<span class="bc-pick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

  /** Renderiza o cabeçalho resumo da carteira com cards KPI em Bento Grid. */
  function renderHero(ctx) {
    const { stocks, fiis, calcStock, calcFii, fmt } = ctx;
    const { esc, pct } = fmt;

    const sRows = stocks.map((a) => ({ a, kind: 'acoes', c: calcStock(a) }));
    const fRows = fiis.map((a) => ({ a, kind: 'fiis', c: calcFii(a) }));
    const allRows = [...sRows, ...fRows];

    const sBuy = sRows.filter((r) => ok(r.c.margem) && r.c.margem >= 0);
    const fBuy = fRows.filter((r) => ok(r.c.margem) && r.c.margem >= 0);
    const total = allRows.length;
    const totalBuy = sBuy.length + fBuy.length;

    if (total === 0) {
      return `
        <div class="bento-hero">
          <div class="bento-hero-top">
            <h1>Sua carteira ainda está vazia</h1>
            <p>Adicione suas primeiras Ações ou Fundos Imobiliários abaixo, ou importe da planilha pelo menu superior.</p>
          </div>
        </div>`;
    }

    let headline;
    if (totalBuy === 0) headline = 'Nenhum ativo da carteira está abaixo do preço-teto';
    else if (totalBuy === total) headline = `Todos os ${total} ativos estão abaixo do preço-teto`;
    else headline = `${totalBuy} de ${total} ativos estão em zona de compra`;

    const validAll = allRows.filter((r) => ok(r.c.margem)).sort((x, y) => y.c.margem - x.c.margem);
    const validS = sRows.filter((r) => ok(r.c.margem)).sort((x, y) => y.c.margem - x.c.margem);
    const validF = fRows.filter((r) => ok(r.c.margem)).sort((x, y) => y.c.margem - x.c.margem);

    const topS = validS[0]
      ? `<b>${esc(validS[0].a.ticker)}</b> · <span class="mono">${pct(validS[0].c.margem, 1, true)}</span>`
      : 'Sem margem calculada';
    const topF = validF[0]
      ? `<b>${esc(validF[0].a.ticker)}</b> · <span class="mono">${pct(validF[0].c.margem, 1, true)}</span>`
      : 'Sem margem calculada';

    const best = validAll[0];
    const bestNum = best ? pct(best.c.margem, 1, true) : '—';
    const bestSub = best
      ? `<b>${esc(best.a.ticker)}</b> · ${best.kind === 'fiis' ? 'FII' : 'Ação'}`
      : 'Preencha os dados dos ativos';

    return `
      <div class="bento-hero">
        <div class="bento-hero-top">
          <h1>${esc(headline)}</h1>
          <p>Visão modular separada entre <strong>Ações</strong> e <strong>Fundos Imobiliários (FIIs)</strong>. Selecione qualquer card para editar seus fundamentos.</p>
        </div>
        <div class="bento-kpis">
          <div class="bento-kpi">
            <span class="kpi-head"><span class="cdot" style="--c:var(--c-acoes)"></span>Ações · Compra</span>
            <span class="kpi-num">${sBuy.length}<span style="opacity:.45">/${sRows.length}</span></span>
            <span class="kpi-sub">${topS}</span>
          </div>
          <div class="bento-kpi">
            <span class="kpi-head"><span class="cdot" style="--c:var(--c-fiis)"></span>FIIs · Compra</span>
            <span class="kpi-num">${fBuy.length}<span style="opacity:.45">/${fRows.length}</span></span>
            <span class="kpi-sub">${topF}</span>
          </div>
          <div class="bento-kpi">
            <span class="kpi-head">Maior Margem Atual</span>
            <span class="kpi-num ${best ? (best.c.margem >= 0 ? 'gain' : 'loss') : ''}">${bestNum}</span>
            <span class="kpi-sub">${bestSub}</span>
          </div>
        </div>
      </div>`;
  }

  /** Calcula os textos e métricas do bloco central reativo (reutilizado no render e na atualização cirúrgica). */
  function getValuationData(a, c, kind, fmt) {
    const { esc, brl, pct, pctSmart, num } = fmt;
    const fii = kind === 'fiis';
    const tese = c.tese || (fii ? 'tijolo' : 'dividendos');
    const valOrNa = (v, formatter) => (isFiniteNum(v) ? esc(formatter(v)) : '<span class="bc-na">N/A</span>');

    let heroLabel = 'Preço-teto';
    let heroValueHtml = valOrNa(c.teto, brl);
    let heroMetaHtml = '';
    let isAlert = false;
    let secItems = [];

    if (!fii) {
      if (tese === 'dividendos') {
        heroLabel = 'Bazin · Preço-teto';
        heroValueHtml = valOrNa(c.bazin, brl);
        secItems = [
          { lbl: 'Graham', val: valOrNa(c.graham, brl) },
          { lbl: 'Gordon', val: valOrNa(c.gordon, brl) }
        ];
      } else if (tese === 'valor') {
        heroLabel = 'Graham · Valor Justo';
        heroValueHtml = valOrNa(c.graham, brl);
        if (!isFiniteNum(a.vpa)) {
          heroMetaHtml = '<span class="bc-hero-note">Informe VPA</span>';
        }
        secItems = [
          { lbl: 'Bazin', val: valOrNa(c.bazin, brl) },
          { lbl: 'Gordon', val: valOrNa(c.gordon, brl) }
        ];
      } else {
        // crescimento: Gordon/PEG assume destaque; Bazin e Graham ocultos
        if (isFiniteNum(c.gordon)) {
          heroLabel = 'Gordon · Preço Justo';
          heroValueHtml = esc(brl(c.gordon));
          if (isFiniteNum(c.peg)) {
            heroMetaHtml = `<span class="bc-peg-chip bc-peg-chip--${c.pegStatus}">PEG <span class="mono">${esc(num(c.peg, 2))}</span> · ${esc(c.pegLabel)}</span>`;
          }
        } else {
          heroLabel = 'PEG Ratio';
          heroValueHtml = isFiniteNum(c.peg) ? `${esc(num(c.peg, 2))}x` : '<span class="bc-na">N/A</span>';
          heroMetaHtml = isFiniteNum(c.peg)
            ? `<span class="bc-peg-chip bc-peg-chip--${c.pegStatus}">${esc(c.pegLabel)}</span>`
            : '<span class="bc-hero-note">LPA &amp; CAGR &gt; 0</span>';
        }
        secItems = [
          { lbl: 'P/L', val: isFiniteNum(c.pl) ? `${esc(num(c.pl, 1))}x` : '<span class="bc-na">N/A</span>' },
          { lbl: 'CAGR', val: isFiniteNum(a.cagr) ? esc(pctSmart(a.cagr)) : '<span class="bc-na">N/A</span>' }
        ];
      }
    } else if (tese === 'papel') {
      const capTxt = isFiniteNum(c.pvpCap) ? `${esc(num(c.pvpCap, 2))}x` : '—';
      const iconFn = Vertice.Valuation && Vertice.Valuation.renderIcon;
      const alertIco = iconFn ? iconFn('alert-triangle', 13) : '';
      const checkIco = iconFn ? iconFn('check', 13) : '';
      heroLabel = `P/VP Alvo ≤ ${capTxt}`;
      heroValueHtml = isFiniteNum(a.pvp) && a.pvp > 0 ? `${esc(num(a.pvp, 2))}x` : '<span class="bc-na">N/A</span>';
      if (c.pvpAlert) {
        isAlert = true;
        heroMetaHtml = `<span class="bc-pvp-alert" role="status">${alertIco}<span>Acima de ${capTxt}</span></span>`;
      } else if (isFiniteNum(a.pvp) && a.pvp > 0) {
        heroMetaHtml = `<span class="bc-pvp-ok">${checkIco}<span>Teto ${esc(brl(c.pvpTeto))}</span></span>`;
      } else {
        heroMetaHtml = '<span class="bc-hero-note">Informe P/VP</span>';
      }
      secItems = [
        { lbl: 'Teto NTN-B', val: valOrNa(c.teto, brl) },
        { lbl: 'DY 12M', val: valOrNa(c.dy, (v) => pct(v, 1)) }
      ];
    } else if (tese === 'fof') {
      heroLabel = 'Teto NTN-B · FOF';
      heroValueHtml = valOrNa(c.teto, brl);
      if (isFiniteNum(a.pvp) && a.pvp > 0) {
        const disc = a.pvp < 1 ? 'gain' : (isFiniteNum(c.pvpCap) && a.pvp > c.pvpCap ? 'loss' : '');
        heroMetaHtml = `<span class="bc-hero-delta ${disc}">P/VP ${esc(num(a.pvp, 2))}x</span>`;
      }
      secItems = [
        { lbl: 'VP/Cota', val: valOrNa(c.vp, brl) },
        { lbl: 'DY 12M', val: valOrNa(c.dy, (v) => pct(v, 1)) }
      ];
    } else {
      // tijolo
      heroLabel = 'Teto NTN-B · Tijolo';
      heroValueHtml = valOrNa(c.teto, brl);
      secItems = [
        { lbl: 'P/VP', val: isFiniteNum(a.pvp) && a.pvp > 0 ? `${esc(num(a.pvp, 2))}x` : '<span class="bc-na">N/A</span>' },
        { lbl: 'VP/Cota', val: valOrNa(c.vp, brl) }
      ];
    }

    return { tese, heroLabel, heroValueHtml, heroMetaHtml, isAlert, secItems };
  }

  /** Monta o bloco central reativo com alinhamento rigoroso por Grid (Preço-teto e Cotação sempre na mesma linha). */
  function renderValuationBlock(a, c, kind, fmt) {
    const { esc, brl } = fmt;
    const vd = getValuationData(a, c, kind, fmt);
    const heroClass = `bc-hero--${vd.tese}${vd.isAlert ? ' is-alert' : ''}`;

    const secItems = vd.secItems.length
      ? vd.secItems
      : [{ lbl: '—', val: '<span class="bc-na">N/A</span>' }, { lbl: '—', val: '<span class="bc-na">N/A</span>' }];

    const secHtml = `<div class="bc-sec-metrics" aria-label="Métricas secundárias">
      ${secItems.map((it) => `
        <span class="bc-sec-item">
          <span class="bc-sec-lbl">${esc(it.lbl)}</span>
          <span class="bc-sec-val mono">${it.val}</span>
        </span>`).join('')}
    </div>`;

    return `
      <div class="bc-valuation ${heroClass}">
        <div class="bc-hero-row">
          <div class="bc-hero-main">
            <span class="bc-hero-lbl">${esc(vd.heroLabel)}</span>
            <span class="bc-hero-val mono">${vd.heroValueHtml}</span>
          </div>
          <div class="bc-quote-col">
            <span class="bc-lbl">Cotação</span>
            <span class="bc-val">${esc(brl(a.price))}</span>
          </div>
        </div>
        <div class="bc-hero-meta-slot">${vd.heroMetaHtml || ''}</div>
        ${secHtml}
      </div>`;
  }

  /** Monta o subtítulo abaixo do ticker com métricas complementares (sem repetir o bloco central). */
  function renderCardSub(a, c, kind, tese, qtyTag, fmt) {
    const { esc, brl, pct, pctSmart, num } = fmt;
    if (kind === 'fiis') {
      if (tese === 'papel') {
        return `VP <span class="mono">${esc(brl(c.vp))}</span> · Taxa <span class="mono">${esc(pctSmart(c.taxa))}</span>${qtyTag}`;
      }
      if (tese === 'fof') {
        return `Taxa <span class="mono">${esc(pctSmart(c.taxa))}</span> · Prêmio <span class="mono">${esc(pctSmart(a.premio))}</span>${qtyTag}`;
      }
      return `DY <span class="mono">${esc(pct(c.dy, 1))}</span> · Taxa <span class="mono">${esc(pctSmart(c.taxa))}</span>${qtyTag}`;
    }
    if (tese === 'valor') {
      const plTxt = ok(c.pl) ? `${esc(num(c.pl, 1))}x` : '—';
      return `DY <span class="mono">${esc(pct(c.dyHoje, 1))}</span> · P/L <span class="mono">${plTxt}</span>${qtyTag}`;
    }
    if (tese === 'crescimento') {
      return `DY <span class="mono">${esc(pct(c.dyHoje, 1))}</span> · Payout <span class="mono">${esc(pctSmart(a.payout))}</span>${qtyTag}`;
    }
    return `DY <span class="mono">${esc(pct(c.dyHoje, 1))}</span> · CAGR <span class="mono">${esc(pctSmart(a.cagr))}</span>${qtyTag}`;
  }

  /** Renderiza um único card modular Bento de ativo (Ação ou FII). */
  function renderAssetCard(item, kind, dom, opts) {
    const { a, c } = item;
    const { picking, picked, isSelected, fmt } = opts;
    const { esc, brl, pct, tone } = fmt;
    const fii = kind === 'fiis';
    const tese = c.tese || (Vertice.Valuation ? Vertice.Valuation.normalizeThesis(kind, a) : (fii ? 'tijolo' : 'dividendos'));

    // Avaliação do card coerente com a Tese escolhida
    const evalCard = c.card || { teto: c.teto, margem: c.margem, ratio: c.ratio, basisLabel: fii ? 'NTN-B' : 'Bazin' };
    const hasValidMargem = isFiniteNum(evalCard.margem);
    const hasValidRuler = hasValidMargem && isFiniteNum(evalCard.ratio);
    const t = tone(evalCard.margem);
    const tX = xPos(1, dom);

    let ruler = '';
    let ratioLabel = tese === 'valor' && !isFiniteNum(a.vpa) ? 'Informe o VPA' : 'Sem preço-teto';
    if (hasValidRuler) {
      const raw = xPos(evalCard.ratio, dom);
      const p = Math.max(0, Math.min(100, raw));
      const clip = raw !== p;
      const l = Math.min(p, tX), w = Math.abs(tX - p);
      if (isFiniteNum(l) && isFiniteNum(w) && isFiniteNum(p) && isFiniteNum(tX)) {
        ruler = `<span class="r-gap ${t}" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%"></span>
                 <span class="r-teto" style="left:${tX.toFixed(2)}%"></span>
                 <span class="r-dot ${t} ${clip ? 'clip' : ''}" style="left:${p.toFixed(2)}%"></span>`;
        ratioLabel = `${esc(evalCard.basisLabel)} · <span class="mono">${Math.round(evalCard.ratio * 100)}%</span> do teto`;
      }
    } else if (hasValidMargem && isFiniteNum(tX)) {
      ruler = `<span class="r-teto" style="left:${tX.toFixed(2)}%"></span>`;
    }

    const qtyTag = ok(a.qty) && a.qty > 0
      ? ` <span class="bc-qty-tag">${Math.floor(a.qty)} ${fii ? (Math.floor(a.qty) === 1 ? 'cota' : 'cotas') : 'un.'}</span>`
      : '';

    const subHtml = renderCardSub(a, c, kind, tese, qtyTag, fmt);
    const stInfo = Vertice.Status.classify(evalCard.margem);
    const thesisBadge = Vertice.Valuation ? Vertice.Valuation.renderThesisBadge(kind, tese) : '';
    const pvpAlertCls = c.pvpAlert ? ' is-pvp-alert' : '';
    const ariaLabel = `${a.ticker} (${fii ? 'FII' : 'Ação'}, tese ${tese}): ${stInfo.label}, cotação ${brl(a.price)}, preço teto ${evalCard.basisLabel} ${brl(evalCard.teto)}, margem ${pct(evalCard.margem, 1, true)}`;

    return `
      <article class="bento-card${pvpAlertCls}"
        ${picking
          ? `role="checkbox" aria-checked="${picked.has(a.id)}"`
          : `role="button" aria-current="${isSelected}"`}
        tabindex="0"
        data-id="${esc(a.id)}"
        data-kind="${kind}"
        data-tese="${esc(tese)}"
        data-dom-lo="${dom[0]}"
        data-dom-hi="${dom[1]}"
        aria-label="${esc(ariaLabel)}">
        <div class="bc-top">
          <div class="bc-id">
            <b class="bc-ticker">${esc(a.ticker || 'Sem nome')}</b>
            <small class="bc-sub">${subHtml}</small>
          </div>
          ${picking ? PICK_SVG : thesisBadge}
        </div>

        ${renderValuationBlock(a, c, kind, fmt)}

        <div class="bc-foot">
          <div class="bc-margin-row">
            <span class="bc-ratio">${ratioLabel}</span>
            <span class="bc-foot-right">
              ${Vertice.Status.renderBadge(evalCard.margem)}
              <span class="bc-margin ${hasValidMargem ? t : 'is-empty'}">${hasValidMargem ? esc(pct(evalCard.margem, 1, true)) : 'sem dados'}</span>
            </span>
          </div>
          <div class="bc-ruler${hasValidMargem ? '' : ' is-empty-ruler'}" aria-hidden="true">
            <div class="bc-ruler-track">${ruler}</div>
          </div>
        </div>
      </article>`;
  }

  /** Renderiza uma seção de categoria ("Ações" ou "Fundos Imobiliários (FIIs)"). */
  function renderCategorySection(kind, ctx) {
    const { totalCount, visibleItems, ipcaPlus, pvpPaperCap, onlyBelow, picking, picked, activeKind, selId, fmt } = ctx;
    const { esc, pctSmart, num } = fmt;
    const fii = kind === 'fiis';

    const title = fii ? 'Fundos Imobiliários (FIIs)' : 'Ações';
    const colorVar = fii ? 'var(--c-fiis)' : 'var(--c-acoes)';
    const addLabel = fii ? '+ Adicionar FII' : '+ Adicionar ação';
    const countTxt = `${totalCount} ${totalCount === 1 ? 'ativo' : 'ativos'}`;
    const capTxt = isFiniteNum(pvpPaperCap) ? `${esc(num(pvpPaperCap, 2))}x` : '—';
    const metaHtml = fii
      ? `Taxa base NTN-B: <span class="mono">${esc(pctSmart(ipcaPlus))}</span> · P/VP Papel ≤ <span class="mono">${capTxt}</span>`
      : 'Bazin · Graham · Gordon &amp; PEG dinâmicos por tese';

    let bodyHtml;
    if (totalCount === 0) {
      bodyHtml = `
        <div class="bento-empty">
          <p>${fii ? 'Nenhum Fundo Imobiliário cadastrado.' : 'Nenhuma Ação cadastrada.'}</p>
          <div>
            <button class="link-btn" data-act="add" data-kind="${kind}">${addLabel}</button>
            &nbsp;·&nbsp;
            <button class="link-btn quiet" data-act="import">Importar planilha</button>
          </div>
        </div>`;
    } else if (visibleItems.length === 0 && onlyBelow) {
      bodyHtml = `
        <div class="bento-empty">
          <p>${fii ? 'Nenhum FII está abaixo do preço-teto agora' : 'Nenhuma ação está abaixo do preço-teto agora'} (<span class="mono">${totalCount}</span> ${totalCount === 1 ? 'oculto' : 'ocultos'} pelo filtro).</p>
          <button class="link-btn" data-act="filter-clear">Mostrar todos</button>
        </div>`;
    } else {
      const dom = rulerDomain(visibleItems.map((i) => (i.c.card ? i.c.card.ratio : i.c.ratio)));
      const cards = visibleItems.map((item) => renderAssetCard(item, kind, dom, {
        picking,
        picked,
        isSelected: !picking && activeKind === kind && item.a.id === selId,
        fmt
      })).join('');
      bodyHtml = `<div class="bento-grid">${cards}</div>`;
    }

    return `
      <section class="cat-section" style="--cat-color:${colorVar}" aria-labelledby="cat-title-${kind}">
        <header class="cat-header">
          <div class="cat-heading">
            <div class="cat-title-row">
              <span class="cat-pill-dot" aria-hidden="true"></span>
              <h2 class="cat-title" id="cat-title-${kind}">${title}</h2>
              <span class="cat-count">${countTxt}</span>
            </div>
            <span class="cat-meta">${metaHtml}</span>
          </div>
          <div class="cat-actions">
            <button type="button" class="btn-add-card" data-act="add" data-kind="${kind}">${addLabel}</button>
          </div>
        </header>
        ${bodyHtml}
      </section>`;
  }

  /** Renderiza o painel completo da carteira com barra de filtros + 2 categorias em Bento Grid. */
  function renderBoard(ctx) {
    const {
      catFilter, onlyBelow, sort, picking, picked,
      stocksTotal, fiisTotal, stocksVis, fiisVis,
      ipcaPlus, pvpPaperCap, activeKind, selId, fmt
    } = ctx;

    const totalVisible = stocksVis.length + fiisVis.length;
    const totalAll = stocksTotal + fiisTotal;
    const hiddenN = Math.max(0, (catFilter === 'acoes' ? stocksTotal : catFilter === 'fiis' ? fiisTotal : totalAll) - totalVisible);

    const toolbar = `
      <div class="bento-toolbar">
        <div class="bento-filters" role="group" aria-label="Filtrar categorias e oportunidades">
          <button type="button" class="chip" data-act="cat-filter" data-cat="all" aria-pressed="${catFilter === 'all'}">Todas <span class="mono">${totalAll}</span></button>
          <button type="button" class="chip" data-act="cat-filter" data-cat="acoes" aria-pressed="${catFilter === 'acoes'}">Ações <span class="mono">${stocksTotal}</span></button>
          <button type="button" class="chip" data-act="cat-filter" data-cat="fiis" aria-pressed="${catFilter === 'fiis'}">FIIs <span class="mono">${fiisTotal}</span></button>
          <button type="button" class="chip" data-act="filter-below" aria-pressed="${onlyBelow}">Só abaixo do teto${hiddenN ? `<span class="sr-only">, ${hiddenN} ocultos</span>` : ''}</button>
        </div>
        <div class="bento-tools-right">
          ${totalVisible || picking ? `<button type="button" class="btn-tool" data-act="pick-start" aria-pressed="${picking}">${picking ? 'Sair da seleção' : 'Selecionar'}</button>` : ''}
          ${totalVisible ? `<button type="button" class="btn-tool" data-act="sort">${sort === 'margem' ? 'Ordem da planilha' : 'Maior margem'}</button>` : ''}
        </div>
      </div>`;

    const sections = [];
    if (catFilter === 'all' || catFilter === 'acoes') {
      sections.push(renderCategorySection('acoes', {
        totalCount: stocksTotal,
        visibleItems: stocksVis,
        ipcaPlus,
        onlyBelow,
        picking,
        picked,
        activeKind,
        selId,
        fmt
      }));
    }
    if (catFilter === 'all' || catFilter === 'fiis') {
      sections.push(renderCategorySection('fiis', {
        totalCount: fiisTotal,
        visibleItems: fiisVis,
        ipcaPlus,
        pvpPaperCap,
        onlyBelow,
        picking,
        picked,
        activeKind,
        selId,
        fmt
      }));
    }

    return toolbar + sections.join('');
  }

  /** Renderiza as sugestões de compras do Aporte em cards modulares Bento Grid (com renda extra e aplicar às posições). */
  function renderAllocCards(res, mode, key, helpers) {
    const { esc, brl, pct, unitName } = helpers;
    const max = Math.max(...res.rows.map((r) => r.value));
    const leftOut = res.pool.filter((x) => x.qty === 0).map((x) => esc(x.a.ticker));
    const showRank = mode === 'margem';
    const extraMonthly = ok(res.extraMonthly) ? res.extraMonthly : 0;

    return `
      <div class="alloc">
        <div class="bento-alloc-grid">
          ${res.rows.map((r, i) => `
            <article class="bento-alloc-card">
              <div class="bac-head">
                <div class="bac-id">
                  <div class="bac-title-row">
                    ${showRank ? `<span class="bac-rank">#${i + 1}</span>` : ''}
                    <b>${esc(r.a.ticker)}</b>
                  </div>
                  <small>${r.kind === 'fiis' ? 'FII' : 'Ação'} · teto <span class="mono">${esc(brl(r.c.teto))}</span></small>
                </div>
                <span class="status-badge status-badge--buy"><span class="mono">${esc(pct(r.c.margem, 1, true))}</span></span>
              </div>
              <div class="bac-bar" aria-hidden="true"><span style="width:${(r.value / max * 100).toFixed(1)}%"></span></div>
              <div class="bac-foot">
                <span class="bac-qty"><span class="mono">${r.qty}</span> ${unitName(r)} × <span class="mono">${esc(brl(r.a.price))}</span></span>
                <span class="bac-val mono">${esc(brl(r.value))}</span>
              </div>
              ${ok(r.extraMonthly) && r.extraMonthly > 0
                ? `<div class="bac-extra-inc">
                     <span>Renda extra estimada</span>
                     <b class="mono">+${esc(brl(r.extraMonthly))}/mês</b>
                   </div>`
                : ''}
            </article>`).join('')}
        </div>
        <div class="al-total">
          <div class="al-metrics">
            <div>Investido<b>${esc(brl(res.spent))}</b></div>
            <div>Sobra<b>${esc(brl(res.left))}</b></div>
            ${extraMonthly > 0 ? `<div>Renda extra<b class="gain">+${esc(brl(extraMonthly))}/mês</b></div>` : ''}
            <div>Ativos<b>${res.rows.length}</b></div>
          </div>
          <div class="al-actions">
            <button type="button" class="btn-ghost" data-act="copy-buys" data-key="${esc(key)}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
              Copiar compras
            </button>
            <button type="button" class="btn-apply-pos" data-act="apply-buys" data-key="${esc(key)}">
              Aplicar às posições
            </button>
          </div>
        </div>
      </div>
      <p class="note">Só entram ativos com margem de segurança positiva. ${mode === 'margem' ? 'Quanto maior a margem, maior a fatia.' : 'Cada ativo recebe a mesma fatia.'} A sobra compra unidades extras de quem ficou mais longe da sua fatia.${leftOut.length ? ` Sem compra, porque a fatia não alcança uma unidade: ${leftOut.join(', ')}.` : ''}</p>`;
  }

  /** Navegação acessível por setas e Enter/Espaço entre os cards do Bento Grid. */
  function handleGridKeydown(e, container, onActivate) {
    const card = e.target.closest('.bento-card');
    if (!card) return;

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onActivate(card.dataset.id, card.dataset.kind);
      return;
    }

    if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const cards = [...container.querySelectorAll('.bento-card')];
      const idx = cards.indexOf(card);
      if (idx < 0) return;
      const delta = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
      const next = cards[idx + delta];
      if (next) next.focus();
    }
  }

  Vertice.Bento = {
    renderHero,
    renderBoard,
    renderAllocCards,
    handleGridKeydown,
    getValuationData,
    renderCardSub
  };
})(window);
