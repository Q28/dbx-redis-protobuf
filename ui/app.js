(async function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const bridge = window.dbxPlugin;
  let explain;
  let locked = false;
  let profiles;
  const compact = matchMedia('(max-width: 740px)');
  const text = (id, message, kind = 'ok') => {
    $(id).textContent = message;
    $(id).dataset.kind = kind;
  };
  const status = (message, kind) => text('status', message, kind);

  function panel(open) {
    $('layout').classList.toggle('collapsed', !open);
    $('panel').hidden = !open;
    $('togglePanel').setAttribute('aria-expanded', String(open));
  }
  $('togglePanel').onclick = () => panel($('panel').hidden);
  $('toDecode').onclick = () => panel(false);

  function menu(open) {
    $('options').hidden = !open;
    $('more').setAttribute('aria-expanded', String(open));
  }
  $('more').onclick = () => menu($('options').hidden);
  document.addEventListener('click', (event) => {
    if (!event.target.closest('#more')) menu(false);
  });
  document.addEventListener('focusin', (event) => {
    if (!event.target.closest('.more')) menu(false);
  });
  const guidance = $('guidance');
  for (const item of guidance.querySelectorAll('details')) {
    item.addEventListener('toggle', () => {
      if (item.open) item.scrollIntoView({ block: 'nearest' });
    });
  }
  $('help').onclick = () => {
    for (const item of guidance.querySelectorAll('details[open]')) item.open = false;
    guidance.showModal();
    $('helpBody').scrollTop = 0;
  };
  for (const [button, input] of Object.entries({
    importFiles: 'protoFiles',
    importFolder: 'protoFolder',
    readBinary: 'binary',
    chooseProfile: 'profileFile',
  })) {
    $(button).onclick = () => $(input).click();
  }
  // DBX 沙箱不允许表单提交，包括 method="dialog"。按钮直接关闭对话框。
  document.querySelectorAll('dialog button[value]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close(button.value));
  });
  function ask(message, confirm, alternative) {
    // 沙箱不开放浏览器原生确认框，使用页内对话框，Esc 等同取消。
    const dialog = $('question');
    $('questionText').textContent = message;
    $('confirm').textContent = confirm;
    $('alternative').hidden = !alternative;
    $('alternative').textContent = alternative || '';
    dialog.returnValue = 'cancel';
    dialog.showModal();
    return new Promise((resolve) =>
      dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }),
    );
  }

  async function busy(action, region = 'status') {
    if (locked) return;
    const restoreInput = document.activeElement === $('payload');
    locked = true;
    $('workspace').inert = true;
    $('workspace').setAttribute('aria-busy', 'true');
    try {
      await action();
    } catch (error) {
      text(region, explain(error), 'error');
      if (region === 'decodeStatus' && compact.matches) $('work').scrollTop = 0;
    } finally {
      locked = false;
      $('workspace').inert = false;
      $('workspace').removeAttribute('aria-busy');
      profiles.updateControls();
      if (restoreInput) $('payload').focus({ preventScroll: true });
    }
  }

  try {
    $('workspace').inert = true;
    if (!bridge) throw new Error(createWorkbenchLocale('zh').t.noHost);
    await bridge.ready;
    const locale = createWorkbenchLocale(bridge.locale);
    const { t } = locale;
    explain = locale.explain;
    locale.applyLabels();
    const ui = {
      $,
      t,
      bridge,
      compact,
      text,
      status,
      explain,
      ask,
      busy,
      panel,
      menu,
      get locked() {
        return locked;
      },
    };
    // 编辑器变更先清空旧结果，再按当前草稿刷新配置操作。
    const schema = createSchemaEditor(
      ui,
      () => profiles.updateControls(),
      () => {
        decoder.clearResult();
        status('');
        profiles.updateControls();
      },
    );
    const decoder = createDecoder(ui, schema);
    profiles = createProfiles(ui, schema, decoder);
    const fitPanel = () => panel(!compact.matches || !schema.selectedType);
    compact.addEventListener('change', fitPanel);
    await profiles.initialize();
    fitPanel();
  } catch (error) {
    status(error.message || String(error), 'error');
  }
})();
