const SENSITIVE_FIELD = /(?:cpf|rg|renavam|chassi|placa|matricula|matr[ií]cula|telefone|celular|email|e-mail|senha|password|cep|processo|boletim|ait|c[oó]digo|token|serial)/i;

export function isStructuredField(element) {
  if (!element || element.disabled || element.readOnly) return true;
  const type = String(element.type || '').toLowerCase();
  if (['password', 'email', 'number', 'tel', 'url', 'date', 'datetime-local', 'month', 'time', 'week', 'color', 'file', 'hidden'].includes(type)) return true;
  const descriptor = [element.id, element.name, element.getAttribute?.('placeholder'), element.getAttribute?.('autocomplete'), element.getAttribute?.('inputmode')].filter(Boolean).join(' ');
  return SENSITIVE_FIELD.test(descriptor) || ['numeric', 'decimal', 'tel', 'email', 'url'].includes(String(element.inputMode || '').toLowerCase());
}

export function configureTextInput(element) {
  if (!element || !/^(INPUT|TEXTAREA)$/.test(element.tagName || '')) return false;
  if (element.type === 'hidden' || element.type === 'password' || element.hasAttribute('data-no-autocorrect')) return false;
  if (isStructuredField(element)) {
    element.setAttribute('autocorrect', 'off');
    element.setAttribute('spellcheck', 'false');
    if (!element.hasAttribute('autocomplete')) element.setAttribute('autocomplete', 'off');
    return false;
  }
  element.setAttribute('autocorrect', 'on');
  element.setAttribute('spellcheck', 'true');
  element.spellcheck = true;
  if (!element.hasAttribute('autocomplete')) element.setAttribute('autocomplete', 'on');
  if (!element.hasAttribute('autocapitalize')) {
    const descriptor = [element.id, element.name, element.getAttribute('placeholder')].filter(Boolean).join(' ');
    element.setAttribute('autocapitalize', /nome|name|bairro|cidade|rua|logradouro/i.test(descriptor) ? 'words' : 'sentences');
  }
  return true;
}

export function installAndroidTextInputSupport({ documentRef = globalThis.document, MutationObserverRef = globalThis.MutationObserver } = {}) {
  if (!documentRef) return () => {};
  const apply = (root) => {
    if (root?.nodeType === 1) configureTextInput(root);
    root?.querySelectorAll?.('input, textarea').forEach(configureTextInput);
  };
  apply(documentRef);
  const observer = MutationObserverRef ? new MutationObserverRef((records) => {
    for (const record of records) for (const node of record.addedNodes || []) apply(node);
  }) : null;
  observer?.observe(documentRef.documentElement || documentRef, { childList: true, subtree: true });
  return () => observer?.disconnect();
}
