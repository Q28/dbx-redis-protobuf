globalThis.bindProfileTransfer = function (ui, schema, decoder, profiles) {
  'use strict';
  const { mayDiscard, profileName, importDraft } = profiles;
  const { $, t, busy, status, explain } = ui;
  // 使用沙箱支持的文件输入和宿主剪贴板，只交换一套配置。
  const transfer = $('transfer');
  const transferLimit = 4 * 1024 * 1024;
  function lockTransfer(locked) {
    transfer.querySelectorAll('input,button,textarea').forEach((control) => {
      control.disabled = locked;
    });
  }
  transfer.addEventListener('cancel', (event) => {
    if ($('transferAction').disabled) event.preventDefault();
  });
  function showTransfer(exported) {
    const exporting = !!exported;
    $('transferTitle').textContent = exporting ? t.exportProfile : t.importProfile;
    $('transferHint').textContent = exporting ? t.exportHint : t.importHint;
    $('profileJSON').readOnly = exporting;
    $('profileJSON').value = exported || '';
    $('chooseProfile').hidden = exporting;
    $('transferAction').textContent = exporting ? t.copy : t.previewImport;
    $('transferError').textContent = '';
    transfer.showModal();
  }
  $('exportProfile').addEventListener('click', () =>
    busy(async () => {
      const profile = schema.config();
      showTransfer(JSON.stringify({ name: profileName(), ...profile }, null, 2));
    }),
  );
  $('importProfile').addEventListener('click', () =>
    busy(async () => {
      if (await mayDiscard()) showTransfer();
    }),
  );
  $('profileFile').addEventListener('change', async () => {
    const file = $('profileFile').files[0];
    if (!file) return;
    $('profileFile').value = '';
    $('transferError').textContent = '';
    lockTransfer(true);
    try {
      if (file.size > transferLimit) throw new Error(t.importTooLarge);
      $('profileJSON').value = await file.text();
    } catch (error) {
      $('transferError').textContent = error.message;
    } finally {
      lockTransfer(false);
    }
  });
  async function importProfile(text) {
    if (new TextEncoder().encode(text).length > transferLimit) throw new Error(t.importTooLarge);
    let profile;
    try {
      profile = JSON.parse(text);
    } catch {
      throw new Error(t.importSyntax);
    }
    // 1. 先区分格式、缺失字段及版本错误，校验全部通过后再替换草稿。
    if (!profile || typeof profile !== 'object' || Array.isArray(profile))
      throw new Error(t.invalidProfile);
    const invalid = (field) => new Error(t.importField + ' · ' + field);
    const required = ['version', 'files', 'messageType', 'emitDefaults', 'wrapper'];
    const missing = required.filter((field) => !Object.hasOwn(profile, field));
    if (missing.length) throw invalid(missing.join(', '));
    if (profile.version !== 1) throw new Error(t.importVersion);
    const sources = profile.files;
    if (
      !sources ||
      typeof sources !== 'object' ||
      Array.isArray(sources) ||
      !Object.keys(sources).length ||
      Object.values(sources).some((value) => typeof value !== 'string')
    )
      throw invalid('files');
    if (typeof profile.messageType !== 'string' || !profile.messageType.trim())
      throw invalid('messageType');
    if (typeof profile.emitDefaults !== 'boolean') throw invalid('emitDefaults (true / false)');
    if (!['auto', 'protobuf', 'jdk-byte-array'].includes(profile.wrapper))
      throw invalid('wrapper (auto / protobuf / jdk-byte-array)');
    const name = profile.name === undefined ? t.newProfile : profileName(profile.name);
    const types = await schema.inspectFiles(profile.files);
    if (!types.messageTypes.includes(profile.messageType)) throw new Error(t.importType);

    return importDraft(name, profile, types);
  }
  $('transferAction').addEventListener('click', async () => {
    lockTransfer(true);
    $('transferError').textContent = '';
    try {
      if ($('profileJSON').readOnly) {
        const compact = await decoder.copyPayload($('profileJSON').value, true);
        status(compact ? t.copyCompact : t.copied);
      } else if (!(await importProfile($('profileJSON').value))) return;
      transfer.close();
    } catch (error) {
      $('transferError').textContent = explain(error);
    } finally {
      lockTransfer(false);
    }
  });
  transfer.addEventListener('close', () => {
    $('profileJSON').value = '';
  });
};
