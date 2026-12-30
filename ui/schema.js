globalThis.createSchemaEditor = function (ui, updateControls, dirty) {
  'use strict';
  const { $, t, bridge, ask, busy, explain, text, status } = ui;
  let files = Object.create(null),
    currentFilePath = '',
    selectedType = '',
    previousType = '',
    types = [];
  let schemaRevision = 0,
    timer,
    inspecting = false,
    inspectionPending = false;

  const maxFiles = 32;
  const maxSchemaBytes = 512 * 1024;
  // 1. 导入配置、选择文件和手动编辑共用相同限制。计入路径和源码的 UTF-8 字节。
  function validateFiles(sources) {
    const entries = Object.entries(sources);
    if (!entries.length || entries.length > maxFiles) throw new Error(t.fileLimit);
    const encoder = new TextEncoder();
    let size = 0;
    for (const [path, source] of entries) {
      size += encoder.encode(path).length + encoder.encode(source).length;
      if (size > maxSchemaBytes) throw new Error(t.fileLimit);
    }
  }
  function inspectFiles(sources) {
    validateFiles(sources);
    return bridge.invoke('protobuf/schema/inspect', { files: sources });
  }
  function renderFiles(selected = currentFilePath) {
    const paths = Object.keys(files).sort();
    $('fileSelect').replaceChildren(...paths.map((name) => new Option(name, name)));
    currentFilePath = Object.hasOwn(files, selected) ? selected : paths[0] || '';
    $('currentFile').hidden = !currentFilePath;
    $('fileSelect').value = currentFilePath;
    $('fileSelect').title = currentFilePath;
    $('filePath').value = currentFilePath;
    $('schema').value = currentFilePath ? files[currentFilePath] : '';
    $('count').textContent = paths.length + ' / ' + maxFiles;
    text('fileStatus', currentFilePath ? '' : t.noFiles);
  }
  function config() {
    if (!currentFilePath) throw new Error(t.noFiles);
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
    showTypeHint();
  }
  function showTypeHint() {
    if (!types.length) return;
    const select = $('messageType');
    const count = select.options.length;
    const hints = [];
    if (!count) hints.push(t.noMatch);
    if (selectedType && $('typeSearch').value.trim()) {
      hints.push(t.currentType + ' ' + selectedType);
      if (count === 1 && !select.value)
        hints.push(t.selectWithEnter + ' ' + select.options[0].value);
    } else if (count && !selectedType) hints.push(t.choose);
    text('schemaHint', hints.join(' · '));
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
    showTypeHint();
    dirty();
  };
  function schemaStatus(message, kind, error) {
    text('schemaHint', message, kind);
    text('editorHint', message, kind);
    // 只接受本次编译返回且仍在草稿中的路径，缺失依赖本身不能作为打开目标。
    const match = error?.message?.match(/\bSCHEMA_COMPILE: (.+?\.proto):(\d+):(\d+):/);
    const canLocate = match && Object.hasOwn(files, match[1]);
    for (const button of [$('locateSchema'), $('locateEditor')]) {
      button.hidden = !canLocate;
      button.onclick = canLocate
        ? () => locateError(match[1], Number(match[2]), Number(match[3]))
        : null;
    }
  }
  function typeOptions(result, selected) {
    const all = result?.messageTypes || [];
    const builtins = new Set(result?.builtinTypes || []);
    types = all.map((name) => ({ name, builtin: builtins.has(name) }));
    // 仅首次解析允许自动选中唯一类型。原类型消失时，刷新或再次编辑也不能静默改选。

    if (selected) selectedType = all.includes(selected) ? selected : '';
    else selectedType = all.length === 1 && !builtins.size ? all[0] : '';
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
    schemaRevision++;
    inspectionPending = false;
  }
  async function inspect() {
    clearTimeout(timer);
    if (!currentFilePath) return;
    if (inspecting) {
      inspectionPending = true;
      return;
    }
    inspecting = true;
    const request = schemaRevision;
    schemaStatus(t.parsing);
    try {
      const result = await inspectFiles({ ...files });
      if (request === schemaRevision) typeOptions(result, selectedType || previousType);
    } catch (error) {
      if (request === schemaRevision) schemaStatus(explain(error), 'error', error);
    } finally {
      inspecting = false;
      if (inspectionPending) {
        inspectionPending = false;
        inspect();
      }
      updateControls();
    }
  }
  function schemaChanged(delay = 0) {
    cancelInspection();
    typeOptions(null, selectedType || previousType);
    dirty();
    if (currentFilePath) {
      schemaStatus(t.parsing);
      timer = setTimeout(inspect, delay);
    }
  }
  $('inspect').onclick = inspect;

  function loadDraft(profile, result) {
    cancelInspection();
    files = Object.assign(Object.create(null), profile?.files || {});
    renderFiles('');
    typeOptions(result, profile?.messageType);
    $('wrapper').value = profile?.wrapper || 'auto';
    $('defaults').checked = profile?.emitDefaults ?? true;
  }
  function refreshTypes(result) {
    cancelInspection();
    typeOptions(result, result.config.messageType);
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

  // 3. 编辑器直接修改草稿，不写入生效配置。
  $('fileSelect').onchange = () => renderFiles($('fileSelect').value);
  function editFile() {
    if (!$('editor').open) $('editor').showModal();
    $('schema').focus();
  }
  function locateError(path, line, column) {
    renderFiles(path);
    editFile();
    // protocompile 按 Unicode 码点计列，Tab 对齐到 8 列。文本框使用 UTF-16 下标和 LF。
    const editor = $('schema');
    const source = editor.value;
    let offset = 0;
    for (let i = 1; i < line; i++) {
      const newline = source.indexOf('\n', offset);
      if (newline < 0) return;
      offset = newline + 1;
    }
    let col = 0;
    for (const char of source.slice(offset)) {
      if (col >= column - 1 || char === '\n') break;
      col += char === '\t' ? 8 - (col % 8) : 1;
      offset += char.length;
    }
    editor.setSelectionRange(offset, offset);
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight);
    editor.scrollTop = (line - 0.5) * lineHeight - editor.clientHeight / 2;
  }
  $('edit').onclick = editFile;
  $('schema').oninput = () => {
    if (!currentFilePath) return;
    files[currentFilePath] = $('schema').value;
    schemaChanged(400);
  };
  $('filePath').onchange = () => {
    const next = $('filePath').value.trim();
    if (!next || next === currentFilePath) {
      $('filePath').value = currentFilePath;
      return;
    }
    if (Object.hasOwn(files, next)) {
      text('editorHint', t.duplicate, 'error');
      text('fileStatus', t.duplicate, 'error');
      $('filePath').value = currentFilePath;
      return;
    }
    files[next] = files[currentFilePath];
    delete files[currentFilePath];
    renderFiles(next);
    schemaChanged();
  };
  $('add').onclick = () => {
    if (Object.keys(files).length >= maxFiles) {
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
      if (
        currentFilePath &&
        (await ask(t.removePrompt + ' ' + currentFilePath, t.removeFile)) === 'confirm'
      ) {
        delete files[currentFilePath];
        renderFiles();
        schemaChanged();
      }
    }, 'fileStatus');
  for (const id of ['wrapper', 'defaults']) $(id).onchange = dirty;

  async function importFiles(list, directory) {
    const selected = Array.from(list).filter((file) => file.name.endsWith('.proto'));
    if (!selected.length) throw new Error(t.noFiles);
    const choice = Object.keys(files).length
      ? await ask(t.importPrompt, t.append, t.replace)
      : 'alternative';
    if (choice === 'cancel') return;
    const append = choice === 'confirm';
    const bundle = Object.assign(Object.create(null), append ? files : {});

    if (Object.keys(bundle).length + selected.length > maxFiles) throw new Error(t.fileLimit);
    let incomingSize = 0;
    for (const file of selected) {
      const name = directory ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name;
      if (Object.hasOwn(bundle, name)) throw new Error(t.duplicate);

      incomingSize += file.size;
      if (incomingSize > maxSchemaBytes) throw new Error(t.fileLimit);
      bundle[name] = await file.text();
    }
    validateFiles(bundle);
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

  typeOptions(null, '');
  return {
    config,
    loadDraft,
    refreshTypes,
    sameConfig,
    inspectFiles,
    get selectedType() {
      return selectedType;
    },
    get hasFiles() {
      return !!currentFilePath;
    },
    get inspecting() {
      return inspecting;
    },
  };
};
