(async function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const en = {
    convert: 'Convert to…',
    maximize: 'Maximize JSON',
    restore: 'Restore layout (Esc)',
    fieldActions: 'Copy options for line',
    copyValue: 'Copy value',
    copyName: 'Copy field name',
    copyPath: 'Copy path',
    copyNode: 'Copy node JSON',
    copyDone: 'Copied.',
    copyCompact: 'Copied complete JSON without indentation to fit the clipboard limit.',
    copyLimit: 'Copy request exceeds 2 MiB. Copy a smaller field or node.',
    copyEmpty: 'This string is empty. Use Copy node JSON to copy "".',
    readFailed: 'Could not read the file.',
    retained: 'The previous input is still in use.',
    confirmInput: 'The last file was not loaded. Decode the previous input?',
    usePrevious: 'Decode previous input',
    tools:
      'Input encoding determines how to read the text. Convert to keeps the same bytes. Right-click a field or use the dots by the line number to copy the value, name, path or node. Press Esc to restore the layout.',
    more: 'More',
    rename: 'Rename',
    help: 'Help',
    edit: 'Edit source and path',
    done: 'Done',
    filesTitle: 'Proto files',
    toDecode: 'Back to decoder',
    typeSearch: 'Filter message types',
    result: 'JSON result',
    find: 'Search JSON',
    prev: 'Previous matching line',
    next: 'Next matching line',
    fold: 'Collapse',
    expand: 'Expand',
    noMatch: 'No matching types',
    trial: 'Testing',
    parsing: 'Inspecting schemas…',
    saving: 'Save',
    editing: 'Edit profile',
    profileName: 'Profile name',
    activate: 'Activate',
    newProfile: 'New',
    duplicateProfile: 'Duplicate',
    deleteProfile: 'Delete profile',
    saveOnly: 'Save',
    inUse: 'Active',
    copySuffix: ' (copy)',
    invalidName: 'Enter a profile name of 1–80 characters.',
    duplicateName: 'That profile name is already in use.',
    editingOnly: 'Editing a saved profile. The active profile is unchanged.',
    savedOnly: 'Profile saved. The active profile is unchanged.',
    draft: 'New draft. Save it to keep it.',
    deleted: 'Profile deleted.',
    deletePrompt: 'Delete this profile and discard its unsaved changes?',
    importProfile: 'Import profile',
    exportProfile: 'Export profile',
    readJSON: 'Read JSON file',
    profileJSON: 'Profile JSON',
    close: 'Close',
    invalidProfile: 'Invalid profile. Use a valid exported profile up to 4 MiB.',
    importHint: 'Paste JSON or select a file to create a new draft. Existing profiles are kept.',
    exportHint: 'Copy this JSON to a local file. It includes schema source but no payload.',
    cancel: 'Cancel',
    discard: 'Discard',
    discardPrompt: 'Discard unsaved changes to this profile?',
    replace: 'Replace all',
    append: 'Append',
    importPrompt:
      'Append the selected files, or replace all files and discard current schema edits?',
    removePrompt: 'Remove this file from the draft?',
    removeFile: 'Remove',
    choose: 'Choose a message type',
    custom: 'Imported schemas',
    builtin: 'Built-in dependencies',
    unknown: 'Unknown top-level fields were omitted. Check the selected message type.',
    decoded: 'Decoded.',
    binaryRead: 'Binary payload loaded.',
    scope:
      'Selecting a profile only opens it for editing. All Redis views share one active profile. Activate another profile before deleting the current one.',
    import: 'Import .proto',
    folder: 'Folder',
    add: 'New',
    remove: 'Remove',
    file: 'Current file',
    path: 'Relative path, matching import statements',
    source: 'Protobuf source',
    inspect: 'Inspect message types',
    message: 'Message type',
    wrapper: 'Payload wrapper',
    auto: 'Detect JDK byte[] automatically',
    raw: 'Raw Protobuf',
    jdk: 'Require JDK byte[]',
    defaults: 'Emit default values for ordinary fields',
    save: 'Save and activate',
    reload: 'Return to active profile',
    encoding: 'Input encoding',
    array: 'JSON byte array',
    decimal: 'Decimal byte list',
    binary: 'Binary file',
    payload: 'Payload bytes',
    decode: 'Decode',
    clear: 'Clear',
    copy: 'Copy JSON',
    limit:
      'Testing uses the current draft and never stores payloads. Limit 2 MiB. Empty input is an empty message. Ctrl + Enter decodes. Ctrl + F searches results.',
    empty: 'Decoded JSON appears here.',
    integer:
      '64-bit integers are strings; bytes are Base64; enums use names. Unknown fields follow standard Protobuf semantics and are not included in JSON.',
    footer:
      'Save a profile, then select Protobuf under Decode → Plugin in Redis value details. After a profile change, reselect the decoder to refresh existing views.',
    ready: 'Ready. Import your .proto files to begin.',
    busy: 'Working…',
    saved: 'Profile saved and active.',
    dirty: 'Unsaved changes',
    none: 'No active profile',
    loaded: 'Active profile loaded.',
    noFiles: 'Import or create a .proto file first.',
    select: 'Inspect schemas and select a message type first.',
    imported: 'Files imported.',
    copied: 'JSON copied.',
    cleared: 'Payload cleared.',
    noHost: 'Open this workbench in DBX or dbx-plugin dev.',
    duplicate: 'A file with that path already exists.',
    fileLimit: 'Schema bundle: at most 32 files and 512 KiB.',
    binaryLimit: 'Binary payload exceeds 2 MiB.',
    stale: 'The active profile changed. Reselect the decoder in existing Redis views.',
    types: 'message types',
    files: 'files',
    bytes: 'input bytes',
    wrapped: 'JDK byte[] removed',
    plain: 'raw Protobuf',
    newFile: 'new-message.proto',
  };
  const zh = {
    convert: '转换为…',
    maximize: '最大化 JSON',
    restore: '还原布局 (Esc)',
    fieldActions: '复制选项，行号',
    copyValue: '复制值',
    copyName: '复制字段名',
    copyPath: '复制路径',
    copyNode: '复制节点 JSON',
    copyDone: '已复制。',
    copyCompact: '已复制完整的紧凑 JSON，省略缩进以适应剪贴板限制。',
    copyLimit: '复制请求超过 2 MiB，请选择更小的字段或节点。',
    copyEmpty: '当前字符串为空，可用「复制节点 JSON」复制 ""。',
    readFailed: '无法读取文件。',
    retained: '已保留原输入，未载入新文件。',
    confirmInput: '上次选取的文件未载入，是否继续解码原输入？',
    usePrevious: '解码原输入',
    more: '更多',
    rename: '重命名',
    help: '使用帮助',
    edit: '编辑源码及路径',
    done: '完成',
    filesTitle: 'Proto 文件',
    toDecode: '返回试解码',
    typeSearch: '搜索消息类型',
    result: 'JSON 结果',
    find: '搜索 JSON',
    prev: '上一个匹配行',
    next: '下一个匹配行',
    fold: '折叠',
    expand: '展开',
    noMatch: '没有匹配的消息类型',
    trial: '试解码',
    parsing: '正在解析消息类型…',
    saving: '保存',
    file: '当前文件',
    remove: '移除文件',
    encoding: '输入编码',
    payload: '待解码字节',
    inspect: '重新解析',
    message: '消息类型',
    source: '编辑 Proto 源码',
    save: '保存并启用',
    copy: '复制 JSON',
    empty: '解码后将在这里显示 JSON',
    editing: '编辑配置',
    profileName: '配置名称',
    activate: '启用此配置',
    newProfile: '新建',
    duplicateProfile: '复制为新配置',
    deleteProfile: '删除配置',
    saveOnly: '保存',
    inUse: '生效中',
    copySuffix: ' 副本',
    invalidName: '请输入 1–80 个字符的配置名称。',
    duplicateName: '配置名称已存在，请使用其他名称。',
    editingOnly: '已载入待编辑配置，Redis 生效项不变。',
    savedOnly: '配置已保存，Redis 生效项不变。',
    draft: '已创建草稿，请保存配置。',
    deleted: '配置已删除。',
    deletePrompt: '确认删除此配置并丢弃其未保存的修改？',
    importProfile: '导入配置',
    exportProfile: '导出配置',
    readJSON: '读取 JSON 文件',
    profileJSON: '配置 JSON',
    close: '关闭',
    invalidProfile: '配置无效，请使用不超过 4 MiB 的有效配置 JSON。',
    importHint: '粘贴 JSON 或选择文件，导入后将创建新草稿，保留已有配置。',
    exportHint: '可以复制 JSON 并保存为本地文件。内容包含 Schema 源码，不含载荷。',
    cancel: '取消',
    discard: '放弃修改',
    discardPrompt: '放弃当前配置中尚未保存的修改？',
    replace: '替换全部',
    append: '追加文件',
    importPrompt: '追加所选文件，还是替换全部文件并丢弃当前 Schema 编辑内容？',
    removePrompt: '从草稿中移除此文件？',
    removeFile: '移除',
    choose: '请选择消息类型',
    custom: '导入的消息',
    builtin: '内置依赖',
    unknown: '存在未显示的顶层未知字段，请核对所选消息类型。',
    decoded: '解码成功。',
    binaryRead: '已载入二进制数据。',
    ready: '已就绪，请导入自己的 .proto 文件。',
    busy: '处理中…',
    saved: '配置已保存并启用。',
    dirty: '有未保存的修改',
    none: '尚未配置',
    loaded: '已载入生效配置。',
    noFiles: '请先导入或新增 .proto 文件。',
    select: '请先解析 Schema 并选择消息类型。',
    imported: '文件已导入。',
    copied: 'JSON 已复制。',
    cleared: '载荷已清空。',
    noHost: '请在 DBX 或 dbx-plugin dev 中打开工作台。',
    duplicate: '同名路径已存在。',
    fileLimit: '最多 32 个文件，总计 512 KiB。',
    binaryLimit: '二进制载荷超过 2 MiB。',
    stale: '请在已有 Redis 详情中重新选择解码器，使用新配置。',
    types: '个消息类型',
    files: '个文件',
    bytes: '字节输入',
    wrapped: '已剥离 JDK byte[]',
    plain: '原始 Protobuf',
    newFile: 'new-message.proto',
  };
  let t, bridge, showJson;
  let files = Object.create(null),
    current = '',
    names = [],
    activeName = '',
    editing = '';
  let savedConfig = null,
    initialName = '',
    locked = false,
    retainedInput = false,
    output = '',
    previousType = '',
    selectedType = '',
    types = [];
  let revision = 0,
    timer,
    inspecting = false,
    pending = false;
  const compact = matchMedia('(max-width: 740px)');
  const text = (id, message, kind = 'ok') => {
    $(id).textContent = message;
    $(id).dataset.kind = kind;
  };
  const status = (message, kind) => text('status', message, kind);
  function explain(error) {
    if (error instanceof AggregateError && error.message === 'Upload cancellation failed') {
      const cleanup =
        t === zh
          ? '未能取消传输，暂存数据将在 30 秒内清理。'
          : 'Could not cancel upload. Temporary data expires within 30 seconds.';
      return explain(error.errors[0]) + ' ' + cleanup;
    }
    const detail = error.message || String(error);
    if (t !== zh) return detail;
    if (error instanceof SyntaxError) return 'JSON 格式错误，请检查字节数组。';
    const messages = {
      HEX: 'Hex 格式错误，每个字节需要两位十六进制数字。',
      BASE64: 'Base64 格式错误，请检查字符和末尾填充。',
      DECIMAL: '请输入由逗号或空格分隔的十进制字节。',
      BYTE_ARRAY: '请使用 -128 到 255 的整数数组。',
      INPUT_LIMIT: '输入文本过长。',
      PAYLOAD_LIMIT: t.binaryLimit,
      OUTPUT_LIMIT: '解码结果超过 2 MiB。',
      PROTOBUF_DECODE: '解码失败，请核对消息类型、包装方式和输入字节。',
      PROTOBUF_JSON: '无法生成 JSON，请核对消息类型和嵌套消息。',
      JDK_HEADER: '没有检测到 JDK byte[] 包装。',
      JDK_FORMAT: '仅支持独立序列化的 JDK byte[]。',
      JDK_LENGTH: 'JDK byte[] 长度错误或数据不完整。',
      SCHEMA_PATH: '请使用以 .proto 结尾的相对路径，不允许上级目录。',
      SCHEMA_LIMIT: t.fileLimit,
      SCHEMA_FILES: t.fileLimit,
      SCHEMA_EMPTY: '文件中没有消息定义。',
      SCHEMA_COMPILE: '编译失败，请检查文件路径、依赖和语法。',
      PROFILE_EXISTS: t.duplicateName,
      PROFILE_NAME: t.invalidName,
      PROFILE_ACTIVE: '请先启用另一套配置。',
      PROFILE_MISSING: '配置不存在，请重新载入。',
      PROFILE_LIMIT: '配置集合超过 32 MiB。',
      CONFIG_WRITE: '保存失败，请检查数据目录权限。',
      CONFIG_READ: '无法读取配置，请检查配置文件。',
      MESSAGE_TYPE: t.select,
      BUSY: '解码器正忙，请稍后重试。',
      UPLOAD: '输入分块不完整或已过期，请重新试解码。',
    };
    const code = detail.match(/\b([A-Z_]+):/)?.[1];
    return messages[code]
      ? messages[code] +
          ' ' +
          (code === 'SCHEMA_COMPILE'
            ? detail.split('SCHEMA_COMPILE:').pop().trim()
            : '(' + code + ')')
      : detail;
  }
  function panel(open) {
    $('layout').classList.toggle('collapsed', !open);
    $('panel').hidden = !open;
    $('togglePanel').setAttribute('aria-expanded', String(open));
  }
  $('togglePanel').onclick = () => panel($('panel').hidden);
  $('toDecode').onclick = () => panel(false);
  compact.addEventListener('change', () => panel(!compact.matches || !selectedType));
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
  $('help').onclick = () => $('guidance').showModal();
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
  async function mayDiscard() {
    return !isModified() || (await ask(t.discardPrompt, t.discard)) === 'confirm';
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
    } finally {
      locked = false;
      $('workspace').inert = false;
      $('workspace').removeAttribute('aria-busy');
      updateControls();
      if (restoreInput) $('payload').focus({ preventScroll: true });
    }
  }
  function clearResult() {
    if (output) showJson('');
    output = '';
    $('copy').disabled = true;
    text('decodeStatus', retainedInput ? t.retained : '', retainedInput ? 'warning' : 'ok');
  }
  function isModified() {
    if ($('profileName').value.trim() !== initialName) return true;
    if (editing) return !sameConfig(savedConfig);
    return !!current || $('wrapper').value !== 'auto' || !$('defaults').checked;
  }
  function dirty() {
    clearResult();
    status('');
    updateControls();
  }
  function renderFiles(selected = current) {
    const paths = Object.keys(files).sort();
    $('fileSelect').replaceChildren(...paths.map((name) => new Option(name, name)));
    current = Object.hasOwn(files, selected) ? selected : paths[0] || '';
    $('currentFile').hidden = !current;
    $('fileSelect').value = current;
    $('fileSelect').title = current;
    $('filePath').value = current;
    $('schema').value = current ? files[current] : '';
    $('count').textContent = paths.length + ' / 32';
    text('fileStatus', current ? '' : t.noFiles);
  }
  function config() {
    if (!current) throw new Error(t.noFiles);
    if (!selectedType) throw new Error(t.select);
    return {
      version: 1,
      files: { ...files },
      messageType: selectedType,
      wrapper: $('wrapper').value,
      emitDefaults: $('defaults').checked,
    };
  }

  // 1. 过滤只改变可见选项，不改变草稿中已经明确选择的类型。
  function filterTypes() {
    const select = $('messageType');
    const term = $('typeSearch').value.trim().toLowerCase();
    const groups = [t.custom, t.builtin].map((label) =>
      Object.assign(document.createElement('optgroup'), { label }),
    );
    let count = 0;
    for (const { name, builtin } of types) {
      if (!name.toLowerCase().includes(term)) continue;
      const option = new Option(name, name);
      option.title = name;
      groups[builtin ? 1 : 0].append(option);
      count++;
    }
    select.replaceChildren(...groups.filter((group) => group.childElementCount));
    select.value = selectedType;
    select.disabled = !count;
    $('typeCount').textContent = term ? count + ' / ' + types.length : String(count);
    if (types.length) text('schemaHint', !count ? t.noMatch : !selectedType ? t.choose : '');
  }
  $('typeSearch').oninput = filterTypes;
  $('typeSearch').onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const select = $('messageType');
      if (select.options.length === 1) {
        select.selectedIndex = 0;
        select.dispatchEvent(new Event('change'));
      } else select.focus();
    }
  };
  $('messageType').onchange = () => {
    if (!$('messageType').value || $('messageType').value === selectedType) return;
    selectedType = $('messageType').value;
    text('schemaHint', '');
    dirty();
  };
  function schemaStatus(message, kind) {
    text('schemaHint', message, kind);
    text('editorHint', message, kind);
  }
  function typeOptions(result, selected) {
    const all = result?.messageTypes || [];
    const builtins = new Set(result?.builtinTypes || []);
    types = all.map((name) => ({ name, builtin: builtins.has(name) }));
    // 仅首次解析允许自动选中唯一类型。原类型消失时，刷新或再次编辑也不能静默改选。
    selectedType = selected
      ? all.includes(selected)
        ? selected
        : ''
      : all.length === 1 && !builtins.size
        ? all[0]
        : '';
    previousType = selectedType || selected || '';
    $('typeSearch').value = '';
    $('typeSearch').disabled = !types.length;
    schemaStatus('');
    filterTypes();
    if (types.length) text('editorHint', types.length + ' ' + t.types, 'success');
  }

  // 2. 编辑后延迟编译，串行合并请求。旧响应不能写回已切换或已修改的草稿。
  function cancelInspection() {
    clearTimeout(timer);
    revision++;
    pending = false;
  }
  async function inspect() {
    clearTimeout(timer);
    if (!current) return;
    if (inspecting) {
      pending = true;
      return;
    }
    inspecting = true;
    const request = revision;
    schemaStatus(t.parsing);
    try {
      const result = await bridge.invoke('protobuf/schema/inspect', { files: { ...files } });
      if (request === revision) typeOptions(result, selectedType || previousType);
    } catch (error) {
      if (request === revision) schemaStatus(explain(error), 'error');
    } finally {
      inspecting = false;
      if (pending) {
        pending = false;
        inspect();
      }
      updateControls();
    }
  }
  function schemaChanged(delay = 0) {
    cancelInspection();
    typeOptions(null, selectedType || previousType);
    dirty();
    if (current) {
      schemaStatus(t.parsing);
      timer = setTimeout(inspect, delay);
    }
  }
  $('inspect').onclick = inspect;
  // 3. 保存和启用根据目标状态切换。试解码参数没有变化时保留结果及搜索位置。
  function uniqueName(base) {
    let name = base;
    for (let i = 2; names.includes(name); i++) name = base.slice(0, 72) + ' ' + i;
    return name;
  }
  function renderProfiles() {
    const options = names.map(
      (name) => new Option(name === activeName ? name + ' · ' + t.inUse : name, name),
    );
    if (!editing) options.unshift(new Option(t.newProfile, ''));
    $('profileSelect').replaceChildren(...options);
    $('profileSelect').value = editing;
    $('profileSelect').hidden = !names.length;
    $('profileName').hidden = !!editing;
  }
  function updateControls() {
    const modified = isModified();
    const inactive = !!editing && editing !== activeName;
    const active = !!editing && editing === activeName;
    const saving = modified || !editing;
    const ready = !!selectedType && !!$('profileName').value.trim();
    $('draftState').textContent = modified ? t.dirty : '';
    $('deleteProfile').disabled = !inactive;
    $('rename').disabled = !editing;
    $('activate').hidden = !inactive || modified;
    $('saveOnly').hidden = !saving || !activeName || active;
    $('saveOnly').disabled = !ready;
    $('save').hidden = !saving;
    $('save').disabled = !ready;
    $('save').classList.toggle('primary', $('saveOnly').hidden);
    $('save').textContent = active ? t.saving : t.save;
    $('discard').hidden = !modified && (!!editing || !activeName);
    $('reload').hidden = !activeName || active;
    $('duplicateProfile').disabled = !current;
    $('exportProfile').disabled = !ready;
    $('inspect').disabled = !current || inspecting;
    $('copy').disabled = !output;
    const context = [t.trial, $('profileName').value.trim(), selectedType || t.choose]
      .filter(Boolean)
      .join(' · ');
    $('context').textContent = context;
    $('context').title = context;
  }
  function setDraft(name, profile, result) {
    cancelInspection();
    initialName = name;
    $('profileName').value = name;
    files = Object.assign(Object.create(null), profile?.files || {});
    renderFiles('');
    typeOptions(result, profile?.messageType);
    $('wrapper').value = profile?.wrapper || 'auto';
    $('defaults').checked = profile?.emitDefaults ?? true;
    renderProfiles();
    clearResult();
    if (!selectedType) panel(true);
  }
  function sameConfig(profile) {
    return (
      profile &&
      selectedType === profile.messageType &&
      $('wrapper').value === profile.wrapper &&
      $('defaults').checked === profile.emitDefaults &&
      Object.keys(files).length === Object.keys(profile.files).length &&
      Object.keys(files).every((path) => files[path] === profile.files[path])
    );
  }
  function showProfile(result) {
    names = result.names || [];
    activeName = result.activeName;
    editing = result.name;
    initialName = editing || 'Default';
    savedConfig = result.config;
    $('active').textContent = activeName
      ? 'Redis · ' + activeName + ' / ' + result.activeMessageType
      : 'Redis · ' + t.none;
    $('active').title = $('active').textContent;
    $('active').classList.toggle('online', !!activeName);
    if (sameConfig(result.config)) {
      cancelInspection();
      $('profileName').value = editing;
      renderProfiles();
      typeOptions(result, result.config.messageType);
    } else setDraft(initialName, result.config, result);
    status(
      result.warning
        ? explain(new Error(result.warning))
        : !editing
          ? t.ready
          : editing === activeName
            ? t.loaded
            : t.editingOnly,
      result.warning ? 'error' : 'ok',
    );
  }
  async function load(name = '') {
    showProfile(await bridge.invoke('protobuf/config/get', { name }));
  }
  function profileName() {
    const name = $('profileName').value.trim();
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f-\u009f]/.test(name))
      throw new Error(t.invalidName);
    return name;
  }
  async function save(activate) {
    const name = profileName();
    if (name !== editing && names.includes(name)) throw new Error(t.duplicateName);
    const result = await bridge.invoke('protobuf/profile/save', {
      name,
      originalName: editing,
      config: config(),
      activate,
    });
    showProfile(result);
    status(activate ? t.saved + ' ' + t.stale : t.savedOnly, 'success');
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
      $('profileSelect').value = editing;
      if (await mayDiscard()) await load(target);
    });
  $('newProfile').onclick = () =>
    busy(async () => {
      if (!(await mayDiscard())) return;
      editing = '';
      setDraft(uniqueName(t.newProfile), null, null);
      status(t.ready);
    });
  $('duplicateProfile').onclick = () => {
    editing = '';
    $('profileName').value = uniqueName(
      ($('profileName').value.trim() || t.newProfile).slice(0, 68) + t.copySuffix,
    );
    renderProfiles();
    updateControls();
    status(t.draft);
    $('profileName').select();
  };
  $('activate').onclick = () =>
    busy(async () => {
      showProfile(await bridge.invoke('protobuf/profile/activate', { name: editing }));
      status(t.stale, 'success');
    });
  $('deleteProfile').onclick = () =>
    busy(async () => {
      if ((await ask(t.deletePrompt + ' «' + editing + '»', t.deleteProfile)) !== 'confirm') return;
      showProfile(await bridge.invoke('protobuf/profile/delete', { name: editing }));
      status(t.deleted);
    });
  $('saveOnly').onclick = () => busy(() => save(false));
  $('save').onclick = () => busy(() => save(true));
  $('discard').onclick = () =>
    busy(async () => {
      if (await mayDiscard()) await load(editing);
    });
  $('reload').onclick = () =>
    busy(async () => {
      if (await mayDiscard()) await load();
    });

  // 4. 使用沙箱支持的文件输入和宿主剪贴板，只交换一套配置。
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
    $('transferAction').textContent = exporting ? t.copy : t.importProfile;
    $('transferError').textContent = '';
    transfer.showModal();
  }
  $('exportProfile').addEventListener('click', () =>
    busy(async () => {
      const profile = config();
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
    $('profileJSON').value = '';
    $('transferError').textContent = '';
    lockTransfer(true);
    try {
      if (file.size > transferLimit) throw new Error(t.invalidProfile);
      $('profileJSON').value = await file.text();
    } catch (error) {
      $('transferError').textContent = error.message;
    } finally {
      lockTransfer(false);
    }
  });
  async function importProfile(text) {
    if (new TextEncoder().encode(text).length > transferLimit) throw new Error(t.invalidProfile);
    let profile;
    try {
      profile = JSON.parse(text);
    } catch {
      throw new Error(t.invalidProfile);
    }
    if (
      profile?.version !== 1 ||
      typeof profile.files !== 'object' ||
      !profile.files ||
      Array.isArray(profile.files) ||
      typeof profile.messageType !== 'string' ||
      typeof profile.emitDefaults !== 'boolean' ||
      !['auto', 'protobuf', 'jdk-byte-array'].includes(profile.wrapper) ||
      Object.values(profile.files).some((value) => typeof value !== 'string') ||
      (profile.name !== undefined && (typeof profile.name !== 'string' || profile.name.length > 80))
    )
      throw new Error(t.invalidProfile);
    const types = await bridge.invoke('protobuf/schema/inspect', { files: profile.files });
    if (!types.messageTypes.includes(profile.messageType)) throw new Error(t.invalidProfile);
    editing = '';
    setDraft(uniqueName(profile.name?.trim() || t.newProfile), profile, types);
    dirty();
    panel(true);
    status(t.draft);
  }
  $('transferAction').addEventListener('click', async () => {
    lockTransfer(true);
    $('transferError').textContent = '';
    try {
      if ($('profileJSON').readOnly) {
        const compact = await copyPayload($('profileJSON').value, true);
        status(compact ? t.copyCompact : t.copied);
      } else {
        await importProfile($('profileJSON').value);
      }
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

  // 5. 编辑器直接修改草稿，不写入生效配置。
  $('fileSelect').onchange = () => renderFiles($('fileSelect').value);
  function editFile() {
    $('editor').showModal();
    $('schema').focus();
  }
  $('edit').onclick = editFile;
  $('schema').oninput = () => {
    if (!current) return;
    files[current] = $('schema').value;
    schemaChanged(400);
  };
  $('filePath').onchange = () => {
    const next = $('filePath').value.trim();
    if (!next || next === current) {
      $('filePath').value = current;
      return;
    }
    if (Object.hasOwn(files, next)) {
      text('editorHint', t.duplicate, 'error');
      text('fileStatus', t.duplicate, 'error');
      $('filePath').value = current;
      return;
    }
    files[next] = files[current];
    delete files[current];
    renderFiles(next);
    schemaChanged();
  };
  $('add').onclick = () => {
    if (Object.keys(files).length >= 32) {
      text('fileStatus', t.fileLimit, 'error');
      return;
    }
    let name = t.newFile,
      n = 1;
    while (Object.hasOwn(files, name)) name = 'message-' + n++ + '.proto';
    // 连续新增时上一个文件可能还未完成编译，直接从草稿避开已用标识符。
    const used = new Set(
      Object.values(files).flatMap((source) => source.match(/\bExample\d*\b/g) || []),
    );
    let type = 'Example';
    for (let i = 2; used.has(type); i++) type = 'Example' + i;
    files[name] = 'syntax = "proto3";\n\nmessage ' + type + ' {\n  string value = 1;\n}\n';
    renderFiles(name);
    schemaChanged();
    editFile();
  };
  $('remove').onclick = () =>
    busy(async () => {
      if (current && (await ask(t.removePrompt + ' ' + current, t.removeFile)) === 'confirm') {
        delete files[current];
        renderFiles();
        schemaChanged();
      }
    }, 'fileStatus');
  for (const id of ['wrapper', 'defaults']) $(id).onchange = dirty;
  $('payload').oninput = () => {
    retainedInput = false;
    clearResult();
  };
  $('encoding').oninput = clearResult;
  // 先按当前编码校验，转换成功后才同步更新文本和编码，字节未变时保留解码结果。
  $('convert').onchange = () => {
    const target = $('convert').value;
    $('convert').value = '';
    try {
      const value = ProtoInput.convert($('payload').value, $('encoding').value, target);
      $('payload').value = value;
      $('encoding').value = target;
      if (!output && !retainedInput) text('decodeStatus', '');
    } catch (error) {
      text('decodeStatus', explain(error), 'error');
    }
  };
  async function importFiles(list, directory) {
    const selected = Array.from(list).filter((file) => file.name.endsWith('.proto'));
    if (!selected.length) throw new Error(t.noFiles);
    const choice = Object.keys(files).length
      ? await ask(t.importPrompt, t.append, t.replace)
      : 'alternative';
    if (choice === 'cancel') return;
    const append = choice === 'confirm';
    const bundle = Object.assign(Object.create(null), append ? files : {});
    const encoder = new TextEncoder();
    let size = Object.entries(bundle).reduce(
      (total, [name, text]) => total + encoder.encode(name + text).length,
      0,
    );
    if (Object.keys(bundle).length + selected.length > 32) throw new Error(t.fileLimit);
    for (const file of selected) {
      const name = directory ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name;
      if (Object.hasOwn(bundle, name)) throw new Error(t.duplicate);
      if (file.size > 512 * 1024) throw new Error(t.fileLimit);
      const text = await file.text();
      size += encoder.encode(name + text).length;
      if (size > 512 * 1024) throw new Error(t.fileLimit);
      bundle[name] = text;
    }
    // 所有文件通过检查后再替换草稿，取消或失败时保留原内容。
    files = bundle;
    renderFiles();
    schemaChanged();
    status(t.imported);
  }
  for (const [id, directory] of [
    ['protoFiles', false],
    ['protoFolder', true],
  ])
    $(id).addEventListener('change', () =>
      busy(async () => {
        try {
          await importFiles($(id).files, directory);
        } finally {
          $(id).value = '';
        }
      }, 'fileStatus'),
    );
  const bridgeLimit = 2 * 1024 * 1024;
  const requestSize = (params) => new TextEncoder().encode(JSON.stringify(params)).byteLength;
  async function decodeBytes(config, bytes) {
    // 1. DBX 限制整条请求的 UTF-8 字节数，计入 Schema 和 Base64 膨胀，并给宿主参数留余量。
    const method = 'protobuf/decode';
    const metadata = { method, params: { config, rawBase64: '' } };
    const requestBytes = requestSize(metadata) + 4 * Math.ceil(bytes.length / 3);
    if (requestBytes <= bridgeLimit - 256 || !bytes.length) {
      return bridge.invoke(method, { config, rawBase64: ProtoInput.toBase64(bytes) });
    }
    // 2. 每块独立编码，最后只发送配置和一次性 ID，避免大 Schema 与数据叠加超限。
    const chunkBytes = 1024 * 1024;
    let uploadId;
    try {
      for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
        const rawBase64 = ProtoInput.toBase64(bytes.subarray(offset, offset + chunkBytes));
        const result = await bridge.invoke('protobuf/decode/chunk', {
          uploadId,
          offset,
          total: bytes.length,
          rawBase64,
        });
        uploadId = result.uploadId;
      }
      return await bridge.invoke(method, { config, uploadId });
    } catch (error) {
      // 3. 优先报告原始错误。宿主断开导致取消失败时，后端仍会超时清理。
      if (uploadId) {
        try {
          await bridge.invoke('protobuf/decode/cancel', { uploadId });
        } catch (cleanup) {
          throw new AggregateError([error, cleanup], 'Upload cancellation failed');
        }
      }
      throw error;
    }
  }
  // 6. 将解码提示放在操作区域。输入变化立即清除上一轮输出和错误。
  function decode() {
    if (compact.matches) panel(false);
    return busy(async () => {
      if (retainedInput) {
        if ((await ask(t.confirmInput, t.usePrevious)) !== 'confirm') return;
        retainedInput = false;
      }
      clearResult();
      const next = config();
      text('decodeStatus', t.busy);
      const bytes = ProtoInput.parse($('payload').value, $('encoding').value);
      const result = await decodeBytes(next, bytes);
      output = JSON.stringify(result.value, null, 2);
      showJson(output, result.value);
      const summary =
        result.inputBytes + ' ' + t.bytes + ' · ' + (result.wrapped ? t.wrapped : t.plain);
      if (result.hasUnknownFields) text('decodeStatus', t.unknown, 'warning');
      else text('decodeStatus', t.decoded + ' ' + summary, 'success');
    }, 'decodeStatus');
  }
  $('decode').onclick = decode;
  $('binary').onchange = () =>
    busy(async () => {
      const file = $('binary').files[0];
      if (!file) return;
      $('binary').value = '';
      clearResult();
      // 读取成功后再同时替换编码和文本。读取失败时，按钮和快捷键都需确认旧输入。
      let encoded;
      try {
        if (file.size > ProtoInput.MAX_BYTES) throw new Error(t.binaryLimit);
        encoded = ProtoInput.toBase64(new Uint8Array(await file.arrayBuffer()));
      } catch (error) {
        retainedInput = true;
        const reason = file.size > ProtoInput.MAX_BYTES ? t.binaryLimit : t.readFailed;
        throw new Error(reason + ' ' + t.retained, { cause: error });
      }
      retainedInput = false;
      $('encoding').value = 'base64';
      $('payload').value = encoded;
      text('decodeStatus', t.binaryRead);
    }, 'decodeStatus');
  $('clear').onclick = () => {
    retainedInput = false;
    $('payload').value = '';
    clearResult();
    $('payload').focus();
  };
  let copyTimer;
  async function copyPayload(value, json) {
    if (value === '') throw new Error(t.copyEmpty);
    // 宿主按 {text} 序列化后的 UTF-8 大小限流，保留原始字符串，绝不截断。
    let compact = false;
    if (requestSize({ text: value }) > bridgeLimit) {
      if (!json) throw new Error(t.copyLimit);
      value = JSON.stringify(JSON.parse(value));
      if (requestSize({ text: value }) > bridgeLimit) throw new Error(t.copyLimit);
      compact = true;
    }
    await bridge.copy(value);
    return compact;
  }
  function copyText(value, json = false) {
    return busy(async () => {
      clearTimeout(copyTimer);
      try {
        const compact = await copyPayload(value, json);
        text('copyStatus', compact ? t.copyCompact : t.copyDone, 'success');
      } finally {
        copyTimer = setTimeout(() => text('copyStatus', ''), 2400);
      }
    }, 'copyStatus');
  }
  $('copy').onclick = () => copyText(output, true);
  function maximize(open) {
    $('workspace').classList.toggle('maximized', open);
    const button = $('maximize');
    button.setAttribute('aria-pressed', String(open));
    button.title = open ? t.restore : t.maximize;
    button.setAttribute('aria-label', button.title);
    button.focus({ preventScroll: true });
  }
  $('maximize').onclick = () => maximize(!$('workspace').classList.contains('maximized'));
  document.addEventListener('keydown', (event) => {
    if (locked || event.isComposing || document.querySelector('dialog[open]')) return;
    const expanded = $('workspace').classList.contains('maximized');
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      maximize(false);
      return;
    }
    if (event.key === 'Escape' && !$('options').hidden) {
      menu(false);
      $('more').focus();
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key === 'Enter' && !expanded) {
      event.preventDefault();
      menu(false);
      decode();
    } else if (event.key.toLowerCase() === 'f' && output) {
      event.preventDefault();
      if (compact.matches) panel(false);
      $('find').focus();
      $('find').select();
    }
  });
  try {
    $('workspace').inert = true;
    bridge = window.dbxPlugin;
    if (!bridge) throw new Error(zh.noHost);
    await bridge.ready;
    t = (bridge.locale || 'en').toLowerCase().startsWith('zh') ? zh : en;
    document.documentElement.lang = t === zh ? 'zh-CN' : 'en';
    if (t === en)
      document.querySelectorAll('[data-t]').forEach((el) => {
        el.textContent = t[el.dataset.t];
      });
    document.querySelectorAll('[data-label],[data-placeholder]').forEach((el) => {
      const label = t[el.dataset.label || el.dataset.placeholder];
      el.setAttribute('aria-label', label);
      if (el.dataset.placeholder) el.placeholder = label;
      else el.title = label;
    });
    for (const option of $('encoding').options)
      $('convert').add(new Option(option.text, option.value));
    showJson = createJsonViewer(t, copyText);
    showJson('');
    typeOptions(null, '');
    await busy(load);
    panel(!compact.matches || !selectedType);
  } catch (error) {
    status(error.message || String(error), 'error');
  }
})();
