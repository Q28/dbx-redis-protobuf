globalThis.createDecoder = function (ui, schema) {
  'use strict';
  const { $, t, bridge, text, compact, panel, menu, busy, explain, ask } = ui;
  if (navigator.platform.startsWith('Mac')) {
    for (const key of document.querySelectorAll('#decode kbd, #guidance kbd')) {
      key.textContent = key.textContent.replace('Ctrl', '⌘');
    }
  }
  let output = '',
    retainedInput = false;
  function clearResult() {
    if (output) showJson('');
    output = '';
    $('copy').disabled = true;
    text('decodeStatus', retainedInput ? t.retained : '', retainedInput ? 'warning' : 'ok');
  }

  $('payload').oninput = () => {
    retainedInput = false;
    clearResult();
  };
  function setEncoding(encoding) {
    $('encoding').value = encoding;
    $('payload').placeholder = $('encoding').selectedOptions[0].dataset.example;
  }
  $('encoding').oninput = () => {
    setEncoding($('encoding').value);
    clearResult();
  };
  // 先按当前编码校验，转换成功后才同步更新文本和编码，字节未变时保留解码结果。
  $('convert').onchange = () => {
    const target = $('convert').value;
    $('convert').value = '';
    try {
      const value = ProtoInput.convert($('payload').value, $('encoding').value, target);
      $('payload').value = value;
      setEncoding(target);
      if (!output && !retainedInput) text('decodeStatus', '');
    } catch (error) {
      text('decodeStatus', explain(error), 'error');
    }
  };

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
  // 将解码提示放在操作区域。输入变化立即清除上一轮输出和错误。
  function decode() {
    if (compact.matches) panel(false);
    return busy(async () => {
      if (retainedInput) {
        if ((await ask(t.confirmInput, t.usePrevious)) !== 'confirm') return;
        retainedInput = false;
      }
      clearResult();
      const next = schema.config();
      text('decodeStatus', t.busy);
      const bytes = ProtoInput.parse($('payload').value, $('encoding').value);
      const result = await decodeBytes(next, bytes);
      output = JSON.stringify(result.value, null, 2);
      showJson(output, result.value);
      $('copy').disabled = false;
      const summary =
        result.inputBytes + ' ' + t.bytes + ' · ' + (result.wrapped ? t.wrapped : t.plain);
      if (result.hasNestedUnknownFields && result.hasTopLevelUnknownFields)
        text('decodeStatus', t.mixedUnknown, 'warning');
      else if (result.hasNestedUnknownFields) text('decodeStatus', t.nestedUnknown, 'warning');
      else if (result.hasUnknownFields) text('decodeStatus', t.unknown, 'warning');
      else text('decodeStatus', t.decoded + ' ' + summary, 'success');
      // 窄窗只在正文被遮住时滚动工作区，保留输入区焦点和 JSON 内部位置。
      const work = $('work');
      const body = $('output').getBoundingClientRect();
      const bottom = work.getBoundingClientRect().bottom;
      if (compact.matches && body.top + 44 > bottom) {
        work.scrollTop += body.bottom - bottom;
      }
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
      setEncoding('base64');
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
    if (ui.locked || event.isComposing || document.querySelector('dialog[open]')) return;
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

  for (const option of $('encoding').options)
    $('convert').add(new Option(option.text, option.value));
  setEncoding($('encoding').value);
  const showJson = createJsonViewer(t, copyText);
  showJson('');

  return { clearResult, copyPayload };
};
