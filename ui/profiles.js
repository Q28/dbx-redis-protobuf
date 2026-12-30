globalThis.createProfiles = function (ui, schema, decoder) {
  'use strict';
  const { $, t, bridge, busy, panel, ask, status, explain } = ui;
  let names = [],
    activeProfileName = '',
    activeSettings = {},
    editingProfileName = '',
    initialProfileName = '',
    savedConfig = null;
  let profileBaseline = null,
    latestActiveRevision = '',
    loadState = 'loading',
    stateCheck = 0;
  async function mayDiscard() {
    return !isModified() || (await ask(t.discardPrompt, t.discard)) === 'confirm';
  }

  function isModified() {
    if ($('profileName').value !== initialProfileName) return true;
    if (editingProfileName) return !schema.sameConfig(savedConfig);
    return schema.hasFiles || $('wrapper').value !== 'auto' || !$('defaults').checked;
  }

  // 1. 新建、副本和导入的名称都在当前集合中去重，给数字后缀留出空间。
  function uniqueName(base) {
    let name = base;
    for (let i = 2; names.includes(name); i++) name = [...base].slice(0, 72).join('') + ' ' + i;
    return name;
  }
  function renderProfiles() {
    const options = names.map(
      (name) => new Option(name === activeProfileName ? name + ' · ' + t.inUse : name, name),
    );
    if (!editingProfileName) options.unshift(new Option(t.newProfile, ''));
    $('profileSelect').replaceChildren(...options);
    $('profileSelect').value = editingProfileName;
    $('profileSelect').hidden = !names.length;
    $('profileName').hidden = !!editingProfileName;
  }
  function updateControls() {
    const modified = isModified();
    const inactive = !!editingProfileName && editingProfileName !== activeProfileName;
    const active = !!editingProfileName && editingProfileName === activeProfileName;
    const saving = modified || !editingProfileName;
    const conflict = !$('conflict').hidden;
    const validDraft = !!schema.selectedType && !!$('profileName').value.trim();
    const ready = validDraft && loadState === 'ready';
    $('draftState').textContent = modified ? t.dirty : '';
    const unavailable = loadState === 'failed';
    $('profileSelect').disabled = unavailable;
    $('deleteProfile').disabled = !inactive || conflict || unavailable;
    $('copyDraft').disabled = !schema.hasFiles;
    $('rename').disabled = !editingProfileName;
    $('activate').hidden = !inactive || modified || conflict || unavailable;
    $('saveOnly').hidden = !saving || !activeProfileName || active;
    $('saveOnly').disabled = !ready || conflict;
    $('save').hidden = !saving;
    $('save').disabled = !ready || conflict;
    $('save').classList.toggle('primary', $('saveOnly').hidden);

    $('save').textContent = active ? t.saving : t.save;
    const canReturnToActive = !editingProfileName && !!activeProfileName;
    $('discard').hidden = !modified && !canReturnToActive;
    $('reload').hidden = !activeProfileName || active || unavailable;
    $('duplicateProfile').disabled = !schema.hasFiles;
    $('exportProfile').disabled = !validDraft;
    $('inspect').disabled = !schema.hasFiles || schema.inspecting;

    const context = [t.trial, $('profileName').value.trim(), schema.selectedType || t.choose]
      .filter(Boolean)
      .join(' · ');
    $('context').textContent = context;
    $('context').title = context;
  }
  function setDraft(name, profile, result) {
    initialProfileName = name;
    $('profileName').value = name;

    schema.loadDraft(profile, result);
    renderProfiles();
    decoder.clearResult();
    if (!schema.selectedType) panel(true);
  }

  function showActive(result) {
    names = result.names || [];
    activeProfileName = result.activeName;
    activeSettings = {
      type: result.activeMessageType,
      files: result.activeFileCount,
      wrapper: result.activeWrapper,
      defaults: result.activeEmitDefaults,
    };
    latestActiveRevision = result.base.active;
    $('active').textContent = activeProfileName
      ? 'Redis · ' + activeProfileName + ' / ' + result.activeMessageType
      : 'Redis · ' + t.none;
    $('active').title = $('active').textContent;
    $('active').classList.toggle('online', !!activeProfileName);
  }
  function showProfile(result) {
    showActive(result);
    profileBaseline = result.base;
    $('conflict').hidden = true;
    editingProfileName = result.name;
    initialProfileName = editingProfileName || 'Default';
    savedConfig = result.config;
    // 参数未变化时保留试解码结果和 JSON 搜索位置。
    if (schema.sameConfig(result.config)) {
      $('profileName').value = editingProfileName;
      renderProfiles();
      schema.refreshTypes(result);
    } else setDraft(initialProfileName, result.config, result);
    if (result.warning) status(explain(new Error(result.warning)), 'error');
    else if (!editingProfileName) status(t.ready, 'ok');
    else status(editingProfileName === activeProfileName ? t.loaded : t.editingOnly, 'ok');
  }
  function loadFailed(error) {
    loadState = 'failed';
    $('loadError').querySelector('[role="alert"]').textContent = /\bCONFIG_READ:/.test(
      error.message,
    )
      ? t.damaged
      : t.loadFailed;
    $('loadError').hidden = false;
    $('conflict').hidden = true;
    updateControls();
  }
  async function load(name = '') {
    try {
      showProfile(await bridge.invoke('protobuf/config/get', { name }));
    } catch (error) {
      if (/\bCONFIG_READ:/.test(error.message)) loadFailed(error);
      $('profileSelect').value = editingProfileName;
      throw error;
    }
  }

  // 2. 初次读取未成功时不允许写入。重试不能将离线草稿当成已有配置的修改。
  async function initialize() {
    const preserveDraft = loadState === 'failed' && isModified();
    return busy(async () => {
      loadState = 'loading';
      try {
        const result = await bridge.invoke('protobuf/config/get', { name: '' });
        if (preserveDraft) {
          showActive(result);
          beginDraft();
          $('profileName').value = uniqueName($('profileName').value || 'Default');
          renderProfiles();
          status(t.draft);
        } else showProfile(result);
        loadState = 'ready';
        $('loadError').hidden = true;
      } catch (error) {
        if (!preserveDraft) setDraft('Default', null, null);
        loadFailed(error);
        throw error;
      }
    });
  }
  $('retryLoad').onclick = initialize;
  // 3. 窗口返回前台时只更新生效项和列表，不替换草稿，也不把旧内容标记成最新版本。
  async function checkProfile(afterConflict = false) {
    if (loadState !== 'ready' || !profileBaseline || (!afterConflict && ui.locked)) return;
    const check = ++stateCheck;
    const original = profileBaseline;
    try {
      const result = await bridge.invoke('protobuf/config/get', {
        name: editingProfileName,
        stateOnly: true,
      });
      if (check !== stateCheck || profileBaseline !== original || (ui.locked && !afterConflict))
        return;
      // 旧版单配置损坏只提示警告，仍可另存为新的配置集合。
      if (result.warning) {
        status(explain(new Error(result.warning)), 'error');
        return;
      }
      const conflict =
        result.base.active !== profileBaseline.active ||
        result.base.edited !== profileBaseline.edited;
      if (
        !conflict &&
        $('conflict').hidden &&
        JSON.stringify(result.names) === JSON.stringify(names)
      )
        return;
      showActive(result);
      const hidden = $('profileName').hidden;
      renderProfiles();
      $('profileName').hidden = hidden;
      $('conflict').hidden = !conflict;
      if (conflict) status('');
      updateControls();
    } catch (error) {
      if (profileBaseline === original && check === stateCheck) {
        if (/\bCONFIG_READ:/.test(error.message)) loadFailed(error);
        status(explain(error), 'error');
      }
    }
  }
  // 4. 焦点刷新只是提示。并发写入仍以持有写锁时的后端校验为准。
  async function changeProfile(action, params, message) {
    if (loadState !== 'ready' || !profileBaseline) throw new Error(t.loadFailed);
    if (!$('conflict').hidden) return;
    try {
      showProfile(
        await bridge.invoke('protobuf/profile/' + action, { ...params, base: profileBaseline }),
      );
      status(message, 'success');
    } catch (error) {
      if (/\bCONFIG_READ:/.test(error.message)) loadFailed(error);
      if (!/\bPROFILE_CONFLICT:/.test(error.message)) throw error;
      $('conflict').hidden = false;
      await checkProfile(true);
    }
  }

  function beginDraft() {
    editingProfileName = '';
    profileBaseline = { active: latestActiveRevision, edited: '' };
    $('conflict').hidden = true;
  }
  function profileName(raw = $('profileName').value) {
    // 写入单行输入框前先检查原文，避免浏览器静默移除换行。长度与 Go 一样按 Unicode 码点计算。
    if (
      typeof raw !== 'string' ||
      !/^[^\p{Cc}\p{Cs}]{1,80}$/u.test(raw) ||
      /^\p{White_Space}|\p{White_Space}$/u.test(raw)
    )
      throw new Error(t.invalidName);
    return raw;
  }
  // 预览只展示完整名称和配置摘要。确认前不替换草稿，也不发送写入请求。
  async function confirmProfile(name, config, action, originalName) {
    const importing = originalName !== undefined;
    const renamed = importing && name !== originalName;
    $('previewTarget').textContent = importing ? t.importTarget : t.switchTarget;
    $('previewOriginal').hidden = $('originalLabel').hidden = !renamed;
    $('previewOriginal').textContent = renamed ? originalName : '';
    const wrapper = (mode) => Array.from($('wrapper').options).find((o) => o.value === mode)?.text;
    const defaults = (on) => (on ? t.enabled : t.disabled);
    const compare = (left, right, current, target) => {
      $(left).textContent = activeProfileName ? current : '—';
      $(right).textContent = target;
      $(right).classList.toggle('changed', !!activeProfileName && current !== target);
    };
    compare('previewActive', 'previewName', activeProfileName, name);
    compare('activeType', 'previewType', activeSettings.type, config.messageType);
    compare('activeFiles', 'previewFiles', activeSettings.files, Object.keys(config.files).length);
    compare(
      'activeWrapper',
      'previewWrapper',
      wrapper(activeSettings.wrapper),
      wrapper(config.wrapper),
    );
    compare(
      'activeDefaults',
      'previewDefaults',
      defaults(activeSettings.defaults),
      defaults(config.emitDefaults),
    );
    $('profilePreview').hidden = false;
    try {
      return (await ask(importing ? t.draftImpact : t.switchImpact, action)) === 'confirm';
    } finally {
      $('profilePreview').hidden = true;
    }
  }
  async function save(activate) {
    const name = profileName();
    if (name !== editingProfileName && names.includes(name)) throw new Error(t.duplicateName);
    const config = schema.config();
    if (activate && activeProfileName && !(await confirmProfile(name, config, t.save))) return;
    const updatesRedis =
      activate || (!!editingProfileName && editingProfileName === activeProfileName);
    await changeProfile(
      'save',
      {
        name,
        originalName: editingProfileName,
        config,
        activate,
      },
      updatesRedis ? t.saved + ' ' + t.stale : t.savedOnly,
    );
  }
  $('profileName').oninput = () => {
    status('');
    updateControls();
  };
  $('rename').onclick = () => {
    $('profileName').hidden = false;
    $('profileName').select();
  };
  $('profileSelect').onchange = () =>
    busy(async () => {
      const target = $('profileSelect').value;
      $('profileSelect').value = editingProfileName;
      if (await mayDiscard()) await load(target);
    });
  $('newProfile').onclick = () =>
    busy(async () => {
      if (!(await mayDiscard())) return;
      beginDraft();
      setDraft(uniqueName(t.newProfile), null, null);
      status(t.ready);
    });
  $('duplicateProfile').onclick = $('copyDraft').onclick = () => {
    beginDraft();
    $('profileName').value = uniqueName(
      [...($('profileName').value.trim() || t.newProfile)].slice(0, 68).join('') + t.copySuffix,
    );
    renderProfiles();
    updateControls();
    status(t.draft);
    $('profileName').select();
  };
  $('reloadLatest').onclick = () =>
    busy(async () => {
      if (await mayDiscard())
        await load(names.includes(editingProfileName) ? editingProfileName : '');
    });
  $('activate').onclick = () =>
    busy(async () => {
      if (await confirmProfile(editingProfileName, savedConfig, t.activate))
        await changeProfile('activate', { name: editingProfileName }, t.stale);
    });
  $('deleteProfile').onclick = () =>
    busy(async () => {
      if (
        (await ask(t.deletePrompt + ' «' + editingProfileName + '»', t.deleteProfile)) !== 'confirm'
      )
        return;
      await changeProfile('delete', { name: editingProfileName }, t.deleted);
    });
  $('saveOnly').onclick = () => busy(() => save(false));
  $('save').onclick = () =>
    busy(() => save(!editingProfileName || editingProfileName !== activeProfileName));
  $('discard').onclick = () =>
    busy(async () => {
      if (!(await mayDiscard())) return;
      if (loadState === 'failed') setDraft('Default', null, null);
      else await load(editingProfileName);
    });
  $('reload').onclick = () =>
    busy(async () => {
      if (await mayDiscard()) await load();
    });

  async function importDraft(name, profile, types) {
    const target = uniqueName(name);
    if (!(await confirmProfile(target, profile, t.importProfile, name))) return false;
    beginDraft();
    setDraft(target, profile, types);
    updateControls();
    panel(true);
    status(t.draft);
    return true;
  }
  bindProfileTransfer(ui, schema, decoder, { mayDiscard, profileName, importDraft });
  window.addEventListener('focus', () => checkProfile());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkProfile();
  });
  return { initialize, updateControls };
};
