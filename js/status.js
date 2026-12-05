/* =========================================================================
   Módulo: Vertice.Status (js/status.js)
   Classificação e renderização de tags/badges de status dos ativos
   com base na Margem de Segurança (Comprar vs. Aguardar).
   ========================================================================= */
(function (global) {
  'use strict';

  const Vertice = (global.Vertice = global.Vertice || {});
  const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

  /**
   * Classifica o status do ativo pela Margem de Segurança:
   * - margem >= 0% : "Comprar" (verde vibrante — cotação abaixo ou igual ao preço-teto)
   * - margem <  0% : "Aguardar" (vermelho vibrante — cotação acima do preço-teto)
   * - indisponível : "Sem teto" (neutro — dados insuficientes ou LPA <= 0)
   */
  function classify(margem) {
    if (!isFiniteNum(margem)) {
      return {
        key: 'na',
        label: 'Sem teto',
        cls: 'status-badge--na',
        hint: 'Sem preço-teto calculável para os dados atuais'
      };
    }
    if (margem >= 0) {
      return {
        key: 'buy',
        label: 'Comprar',
        cls: 'status-badge--buy',
        hint: 'Abaixo ou no preço-teto (margem de segurança positiva)'
      };
    }
    return {
      key: 'wait',
      label: 'Aguardar',
      cls: 'status-badge--wait',
      hint: 'Acima do preço-teto (sem margem de segurança)'
    };
  }

  /** Renderiza o badge HTML leve (sem backdrop-filter extra). */
  function renderBadge(margem) {
    const st = classify(margem);
    return `<span class="status-badge ${st.cls}" title="${st.hint}">${st.label}</span>`;
  }

  Vertice.Status = {
    classify,
    renderBadge
  };
})(window);
