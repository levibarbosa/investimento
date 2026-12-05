/* =========================================================================
   Módulo: Vertice.Masks (js/masks.js)
   - Máscara monetária BRL estrita (milhar em tempo real, máx. 2 decimais,
     bloqueio de tipagem inválida e preservação exata do cursor)
   - Sanitização de campos decimais/inteiros auxiliares
   - Mascaramento de exceções (NaN -> "N/A") na exibição de Benjamin Graham
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});
  const NF_BRL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

  /** Formata um número finito no padrão numérico BRL estrito ("1.234,56" ou "-1,47"). */
  function formatBRLValue(v) {
    if (!isFiniteNum(v)) return '';
    const abs = Math.round(Math.abs(v) * 100 + 1e-7) / 100;
    const formatted = NF_BRL.format(abs);
    return v < 0 && abs > 0 ? '-' + formatted : formatted;
  }

  /** Converte texto de um input com máscara BRL estrita (onde "." é sempre milhar e "," é decimal). */
  function parseBRL(raw) {
    if (raw == null) return NaN;
    let s = String(raw).replace(/R\$|\s|\u00A0/gi, '').replace('−', '-').trim();
    s = s.replace(/[.,]$/, '');
    if (s === '' || s === '-') return NaN;
    s = s.replace(/\./g, '').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  /** Adiciona separadores de milhar ("1234567" -> "1.234.567"). */
  function addThousands(intDigits) {
    return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /**
   * Sanitiza o valor digitado em um campo BRL (ou decimal) e calcula a nova posição do cursor.
   * Em campos BRL, "." já existente no valor é separador de milhar e "," é o único separador decimal.
   */
  function sanitizeLive(raw, cursor, opts) {
    const { mode, allowNegative } = opts;
    const sliceBefore = raw.slice(0, Math.max(0, Math.min(raw.length, cursor)));

    if (mode === 'int') {
      const clean = raw.replace(/\D/g, '');
      const digitsBefore = sliceBefore.replace(/\D/g, '').length;
      return { value: clean, cursor: Math.min(clean.length, digitsBefore) };
    }

    const normalizedRaw = raw.replace(/−/g, '-');
    const normalizedBefore = sliceBefore.replace(/−/g, '-');

    const hasNeg = allowNegative && /^\s*-/.test(normalizedRaw);
    const negBefore = hasNeg && /^\s*-/.test(normalizedBefore) ? 1 : 0;

    // Extrai parte inteira e parte decimal com base na primeira vírgula
    const commaIdx = normalizedRaw.indexOf(',');
    const hasComma = commaIdx !== -1;
    const commaBefore = hasComma && normalizedBefore.includes(',') ? 1 : 0;

    const rawIntPart = (hasComma ? normalizedRaw.slice(0, commaIdx) : normalizedRaw).replace(/\D/g, '');
    const rawDecPart = hasComma ? normalizedRaw.slice(commaIdx + 1).replace(/\D/g, '').slice(0, 2) : '';

    const rawIntBefore = (commaBefore
      ? normalizedBefore.slice(0, normalizedBefore.indexOf(','))
      : normalizedBefore
    ).replace(/\D/g, '');
    const rawDecBefore = commaBefore
      ? normalizedBefore.slice(normalizedBefore.indexOf(',') + 1).replace(/\D/g, '').slice(0, 2)
      : '';

    // Se digitou apenas "-" em campo que aceita negativo
    if (!rawIntPart && !hasComma) {
      return hasNeg ? { value: '-', cursor: negBefore ? 1 : 0 } : { value: '', cursor: 0 };
    }

    // Remove zeros à esquerda excedentes ("007" -> "7", mas mantém "0" e ",5" -> "0,5")
    let cleanInt = rawIntPart.replace(/^0+(?=\d)/, '');
    const strippedLeadingZeros = rawIntPart.length - cleanInt.length;
    let addedZero = 0;
    if (cleanInt === '' && hasComma) {
      cleanInt = '0';
      addedZero = 1;
    }

    const intBeforeCount = Math.max(0, rawIntBefore.length - Math.min(strippedLeadingZeros, rawIntBefore.length)) + addedZero;
    const targetTokens = negBefore + intBeforeCount + commaBefore + rawDecBefore.length;

    const formattedInt = mode === 'brl' ? addThousands(cleanInt) : cleanInt;
    const finalValue = (hasNeg ? '-' : '') + formattedInt + (hasComma ? ',' + rawDecPart : '');

    // Reconstrói a posição exata do cursor contando tokens significativos ("-", dígitos, ",")
    let seen = 0;
    let nextCursor = 0;
    while (nextCursor < finalValue.length && seen < targetTokens) {
      const ch = finalValue[nextCursor];
      if (ch !== '.') seen++;
      nextCursor++;
    }

    return { value: finalValue, cursor: nextCursor };
  }

  /** Normaliza texto colado da área de transferência ("R$ 1.234,56" ou "14.02" -> formato pt-BR). */
  function normalizePastedText(text, allowNegative) {
    let s = String(text || '').replace(/R\$|\s|\u00A0|%/gi, '').replace(/−/g, '-').trim();
    const neg = allowNegative && s.startsWith('-') ? '-' : '';
    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return neg;

    if (s.includes(',')) {
      const lastComma = s.lastIndexOf(',');
      const intPart = s.slice(0, lastComma).replace(/[.,]/g, '');
      const decPart = s.slice(lastComma + 1).replace(/[.,]/g, '').slice(0, 2);
      return neg + intPart + ',' + decPart;
    }

    // Ponto único seguido de 1 ou 2 dígitos (ex: "14.02") é tratado como decimal em colagem;
    // "1.000" (3 dígitos) é tratado como milhar brasileiro.
    if (/^\d+\.\d{1,2}$/.test(s)) {
      return neg + s.replace('.', ',');
    }
    return neg + s.replace(/\./g, '');
  }

  function insertAtSelection(input, text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const nextVal = input.value.slice(0, start) + text + input.value.slice(end);
    const nextPos = start + text.length;
    input.value = nextVal;
    try { input.setSelectionRange(nextPos, nextPos); } catch (e) {}
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function getMaskOpts(el) {
    if (!el || el.tagName !== 'INPUT') return null;
    const mode = el.dataset.mask;
    if (!mode || !['brl', 'decimal', 'int'].includes(mode)) return null;
    return {
      mode,
      allowNegative: el.dataset.allowNegative === 'true'
    };
  }

  /** Registra listeners globais em fase de captura para interceptar antes dos handlers de estado. */
  let bound = false;
  function bindGlobalMasks() {
    if (bound) return;
    bound = true;

    document.addEventListener('keydown', (e) => {
      const opts = getMaskOpts(e.target);
      if (!opts || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (!k || k.length !== 1) return;

      const input = e.target;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      const unselected = input.value.slice(0, start) + input.value.slice(end);

      // Dígitos numéricos sempre passam para o sanitizador de casas decimais no evento input
      if (/^\d$/.test(k)) return;

      // Em campos inteiros, nada além de dígitos é permitido
      if (opts.mode === 'int') {
        e.preventDefault();
        return;
      }

      // Ponto do teclado numérico / ABNT vira vírgula decimal caso ainda não haja vírgula
      if (k === '.' || k === ',') {
        e.preventDefault();
        if (!unselected.includes(',')) {
          insertAtSelection(input, ',');
        }
        return;
      }

      // Sinal negativo apenas no início de campos que aceitam valores negativos (ex: LPA)
      if (k === '-') {
        e.preventDefault();
        if (opts.allowNegative && start === 0 && !unselected.trim().startsWith('-')) {
          insertAtSelection(input, '-');
        }
        return;
      }

      // Bloqueia letras, símbolos e quaisquer outros caracteres inválidos
      e.preventDefault();
    }, true);

    document.addEventListener('paste', (e) => {
      const opts = getMaskOpts(e.target);
      if (!opts) return;
      e.preventDefault();
      const raw = (e.clipboardData || global.clipboardData)?.getData('text') || '';
      const cleaned = opts.mode === 'int'
        ? raw.replace(/\D/g, '')
        : normalizePastedText(raw, opts.allowNegative);
      if (cleaned) insertAtSelection(e.target, cleaned);
    }, true);

    document.addEventListener('input', (e) => {
      const opts = getMaskOpts(e.target);
      if (!opts) return;
      const input = e.target;
      const cursor = input.selectionStart ?? input.value.length;
      const res = sanitizeLive(input.value, cursor, opts);
      if (input.value !== res.value) {
        input.value = res.value;
        try { input.setSelectionRange(res.cursor, res.cursor); } catch (err) {}
      }
    }, true);
  }

  /**
   * Formata os resultados de Benjamin Graham sem alterar calcStock(s).
   * Qualquer retorno NaN (como em empresas com prejuízo / LPA <= 0 ou sem VPA) é mascarado como "N/A".
   */
  function formatGraham(calcResult, asset, fmt) {
    const naHtml = '<span class="na-pill" title="Não aplicável para os dados atuais">N/A</span>';
    const hasGraham = calcResult && isFiniteNum(calcResult.graham);
    const hasMargem = calcResult && isFiniteNum(calcResult.grahamMargem);
    const lpa = asset ? asset.lpa : NaN;
    const vpa = asset ? asset.vpa : NaN;
    const negOrZeroLpa = isFiniteNum(lpa) && lpa <= 0;

    if (hasGraham) {
      return {
        isNA: false,
        fairValueHtml: fmt.brl(calcResult.graham),
        marginHtml: hasMargem ? fmt.pct(calcResult.grahamMargem, 1, true) : naHtml,
        marginTone: hasMargem ? fmt.tone(calcResult.grahamMargem) : '',
        previewHtml: fmt.brl(calcResult.graham),
        note: 'Usa √(22,5 × LPA × VPA) com o LPA atual, sem projeção de crescimento.'
      };
    }

    let note = 'Informe o VPA acima para calcular o valor justo de Graham, √(22,5 × LPA × VPA).';
    if (negOrZeroLpa) {
      note = 'LPA zero ou negativo: a raiz quadrada de Graham não se aplica (exibido como N/A).';
    } else if (!isFiniteNum(lpa)) {
      note = 'Informe o LPA atual positivo e o VPA para calcular o valor justo de Graham.';
    }

    return {
      isNA: true,
      fairValueHtml: naHtml,
      marginHtml: naHtml,
      marginTone: '',
      previewHtml: negOrZeroLpa || (isFiniteNum(vpa) && vpa > 0) ? naHtml : '',
      note
    };
  }

  Vertice.Masks = {
    formatBRLValue,
    parseBRL,
    sanitizeLive,
    bindGlobalMasks,
    formatGraham
  };
})(window);
