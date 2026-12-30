(function () {
  'use strict';
  function createViewer(t, copyText) {
    const $ = (id) => document.getElementById(id);
    const output = $('output'),
      find = $('find'),
      fold = $('fold');
    const container = document.createElement('div');
    container.className = 'lines';
    const height = 22;
    let rows = [],
      ends,
      visible = [],
      folded = new Set(),
      matchCount = 0,
      hitRow = -1,
      hitOffset = -1,
      lineCount = 0,
      position = -1;
    const matches = [];
    const blockSize = 4096;
    let largeResult = false,
      searchTimer;
    let lastStart = -1,
      lastEnd = -1;
    const menu = $('fieldMenu');
    let root, field, anchor;
    // 按需定位节点，跳过无关子树。索引使用完整结果的行号，不受折叠及虚拟滚动影响。
    function fieldAt(target) {
      let value = root,
        path = '',
        key;
      for (let i = 1; i <= target; i++) {
        let index = 0;
        while (i < target && ends[i] < target) {
          i = (ends[i] || i) + 1;
          index++;
        }
        if (Array.isArray(value)) {
          key = undefined;
          path += '[' + index + ']';
          value = value[index];
        } else {
          const row = rows[i];
          key = JSON.parse(row.slice(0, valueStart(row) - 2));
          path += /^[A-Za-z_$][\w$]*$/.test(key)
            ? (path ? '.' : '') + key
            : '[' + JSON.stringify(key) + ']';
          value = value[key];
        }
      }
      return { value, path, key };
    }
    function closeMenu() {
      anchor?.closest('.line')?.classList.remove('selected');
      menu.hidden = true;
      field = anchor = null;
    }
    function openMenu(button, x) {
      anchor = button;
      const line = button.closest('.line');
      line.classList.add('selected');
      field = fieldAt(Number(button.dataset.field));
      menu.querySelector('[data-t=copyName]').disabled = field.key === undefined;
      menu.hidden = false;
      const rect = line.getBoundingClientRect();
      const y =
        rect.bottom + menu.offsetHeight + 8 <= innerHeight
          ? rect.bottom + 2
          : rect.top - menu.offsetHeight - 2;
      menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 6)) + 'px';
      menu.style.top = Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 6)) + 'px';
      menu.querySelector('button').focus({ preventScroll: true });
    }
    menu.addEventListener('click', (event) => {
      const action = event.target.closest('button')?.dataset.t;
      if (!action || !field) return;
      const { value, key, path } = field;
      closeMenu();
      if (action === 'copyName') copyText(key);
      else if (action === 'copyPath') copyText(path);
      else if (action === 'copyNode') copyText(JSON.stringify(value, null, 2), true);
      else copyText(typeof value === 'string' ? value : JSON.stringify(value));
    });
    document.addEventListener('pointerdown', (event) => {
      if (field && !menu.contains(event.target)) closeMenu();
    });
    document.addEventListener('focusin', (event) => {
      if (field && !menu.contains(event.target)) closeMenu();
    });
    document.addEventListener(
      'keydown',
      (event) => {
        if (field && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          const button = anchor;
          closeMenu();
          button.focus({ preventScroll: true });
        }
      },
      true,
    );
    window.addEventListener('resize', closeMenu);
    document.addEventListener(
      'scroll',
      (event) => {
        if (field && event.target !== menu) closeMenu();
      },
      true,
    );
    container.addEventListener('contextmenu', (event) => {
      const button = event.target.closest('.line')?.querySelector('[data-field]');
      if (!button) return;
      event.preventDefault();
      openMenu(button, event.clientX);
    });
    function rebuild() {
      visible = [];
      for (let i = 0; i < rows.length; i++) {
        visible.push(i);
        if (folded.has(i)) i = ends[i];
      }
      fold.textContent = folded.size ? t.expand : t.fold;
      container.style.height = visible.length * height + 'px';
      paint(true);
    }
    function token(parent, text, style, offset, hit) {
      if (!text) return;
      const span = document.createElement('span');
      span.className = style;
      const start = Math.max(0, hit - offset),
        end = Math.min(text.length, hit - offset + find.value.length);
      if (hit >= 0 && start < end) {
        const mark = document.createElement('mark');
        mark.textContent = text.slice(start, end);
        span.append(text.slice(0, start), mark, text.slice(end));
      } else span.textContent = text;
      parent.append(span);
    }
    // 跳过键名中已转义的引号，区分字符串值和对象键。
    function valueStart(row) {
      const start = row.search(/\S/);
      if (row[start] === '"') {
        for (let j = start + 1; j < row.length; j++) {
          if (row[j] === '\\') j++;
          else if (row[j] === '"') return row[j + 1] === ':' ? j + 3 : start;
        }
      }
      return start;
    }
    function line(i) {
      const div = document.createElement('div');
      div.className = 'line';
      div.dataset.number = i + 1;
      if (i && !/^\s*[\]}]/.test(rows[i])) {
        const actions = document.createElement('button');
        actions.className = 'fieldActions';
        actions.dataset.field = i;
        actions.title = t.fieldActions + ' ' + (i + 1);
        actions.setAttribute('aria-label', actions.title);
        div.append(actions);
      }
      const gutter = document.createElement(ends[i] ? 'button' : 'span');
      gutter.className = 'gutter';
      if (ends[i]) {
        gutter.dataset.row = i;
        gutter.setAttribute('aria-expanded', String(!folded.has(i)));
        gutter.setAttribute('aria-label', (folded.has(i) ? t.expand : t.fold) + ' ' + (i + 1));
      }
      div.append(gutter);
      const row = rows[i],
        hit = hitRow === i ? hitOffset : -1;
      const valueAt = valueStart(row);
      token(div, row.slice(0, valueAt), 'key', 0, hit);
      const value = row.slice(valueAt);
      const style =
        value[0] === '"'
          ? 'string'
          : /^[\d-]/.test(value)
            ? 'numeric'
            : /^[tfn]/.test(value)
              ? 'literal'
              : '';
      token(div, value, style, valueAt, hit);
      if (folded.has(i)) div.append(' … ' + rows[ends[i]].trim());
      div.append('\n');
      return div;
    }
    // 1. 仅挂载可见行及少量相邻行，避免大数组产生过多节点。
    function paint(force = false) {
      if (!rows.length) return;
      const first = Math.floor(output.scrollTop / height);
      const start = Math.max(0, first - 8),
        end = Math.min(visible.length, first + Math.ceil(output.clientHeight / height) + 8);
      if (!force && start === lastStart && end === lastEnd) return;
      lastStart = start;
      lastEnd = end;
      const fragment = document.createDocumentFragment();
      for (let i = start; i < end; i++) fragment.append(line(visible[i]));
      container.style.paddingTop = start * height + 'px';
      container.replaceChildren(fragment);
    }
    output.addEventListener('scroll', () => paint());
    new ResizeObserver(() => paint()).observe(output);
    container.addEventListener('click', (event) => {
      const actions = event.target.closest('[data-field]');
      if (actions) {
        openMenu(actions, actions.getBoundingClientRect().right);
        return;
      }
      const button = event.target.closest('[data-row]');
      if (!button) return;
      const i = Number(button.dataset.row);
      if (!folded.delete(i)) folded.add(i);
      rebuild();
      container.querySelector('[data-row="' + i + '"]')?.focus({ preventScroll: true });
    });
    fold.addEventListener('click', () => {
      if (folded.size) folded.clear();
      else for (let i = 0; i < ends.length; i++) if (ends[i]) folded.add(i);
      output.scrollTo(0, 0);
      rebuild();
    });

    // 2. 每次只高亮当前命中，展开目标行的祖先，保留其他分支的折叠状态。
    function jump(delta) {
      if (searchTimer) {
        search(delta);
        return;
      }
      if (!matchCount) return;
      position = (position + delta + matchCount) % matchCount;
      const block = matches[Math.floor(position / blockSize)];
      const index = (position % blockSize) * 2;
      hitRow = block[index];
      hitOffset = block[index + 1];
      const target = hitRow,
        before = folded.size;
      for (const i of folded) if (i < target && ends[i] >= target) folded.delete(i);
      $('hits').textContent = t.hits(position + 1, matchCount, lineCount);
      if (folded.size !== before) rebuild();
      const row = folded.size ? visible.indexOf(target) : target;
      output.scrollTop = row * height - output.clientHeight / 2;
      paint(true);
      container.querySelector('mark')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function resetSearch() {
      clearTimeout(searchTimer);
      searchTimer = undefined;
      matches.length = 0;
      matchCount = lineCount = 0;
      position = hitRow = hitOffset = -1;
      $('hits').textContent = '';
      $('prev').disabled = $('next').disabled = true;
    }
    function search(direction = 1) {
      resetSearch();
      const term = find.value;
      if (term) {
        const pattern = new RegExp(term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), 'gi');
        rows.forEach((row, i) => {
          // 按需分块，每处命中固定占两个 32 位整数，避免长字符串触发大数组反复扩容。
          const first = matchCount;
          while (pattern.test(row)) {
            const index = (matchCount % blockSize) * 2;
            if (!index) matches.push(new Uint32Array(blockSize * 2));
            const block = matches[matches.length - 1];
            block[index] = i;
            block[index + 1] = pattern.lastIndex - term.length;
            matchCount++;
          }
          if (matchCount > first) lineCount++;
        });
      }
      $('hits').textContent = term ? t.hits(0, 0, 0) : '';
      $('prev').disabled = $('next').disabled = !matchCount;
      if (matchCount) {
        if (direction < 0) position = 0;
        jump(direction);
      } else paint(true);
    }
    find.addEventListener('input', () => {
      if (!largeResult || !find.value) return search();
      const hadHit = hitRow >= 0;
      resetSearch();
      if (hadHit) paint(true);
      $('hits').textContent = '…';
      searchTimer = setTimeout(search, 150);
    });
    find.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        jump(event.shiftKey ? -1 : 1);
      }
    });
    $('prev').addEventListener('click', () => jump(-1));
    $('next').addEventListener('click', () => jump(1));

    return function show(text, value) {
      closeMenu();
      root = value;
      $('maximize').disabled = !text;
      $('copyStatus').textContent = '';
      // 3. 按 JSON.stringify 的缩进行配对括号，字符串中的换行已被转义。
      rows = text ? text.split('\n') : [];
      folded.clear();
      largeResult = text.length >= 256 * 1024;
      resetSearch();
      find.value = '';
      find.disabled = !text;
      output.scrollTo(0, 0);
      output.classList.toggle('empty', !text);
      container.replaceChildren();
      const stack = [];
      ends = new Uint32Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.endsWith('{') || row.endsWith('[')) stack.push(i);
        else if (/^\s*[\]}]/.test(row)) ends[stack.pop()] = i;
      }
      fold.disabled = !ends.some(Boolean);
      if (text) output.replaceChildren(container);
      else output.textContent = t.empty;
      rebuild();
    };
  }
  globalThis.createJsonViewer = createViewer;
})();
