/* ==========================================================================================================
   Atlas — documentation page and doc components script
   ----------------------------------------------------------------------------------------------------------
   Loaded with `defer` by layout/theme.liquid right after assets/atlas.js, whose `window.atlas` registry it uses:
   every module is an `atlas.on(selector, setup)` initialiser, so it runs once per element and again inside a section
   the theme editor re-renders, and returns its cleanup.

   The visible strings and two switches come from this file's own <script> tag (translated in the layout):
     data-atlas-highlight-src   assets/highlight.min.js, loaded only when a page holds a code block
     data-atlas-diagrams        present when the theme setting render_diagrams is on
     data-label-*               copy, copied, copy-code, code-copied, tabs, files, terminal, added, removed, anchor,
                                link-copied, zoom, zoom-hint, close, diagram

   MODULES
     .atlas-prose               the components drawn over the `markdown` filter's markup: details, cards,
                                figures + zoom, code blocks (header, copy, highlighted lines, diff, tree, tabs synced
                                page-wide and remembered, shell prompts, a single command), Mermaid diagrams,
                                tables read as records on a phone and keyboard-scrollable when wide, heading
                                anchors with the copy toast
     [data-atlas-doc]           the contents scroll-spy (top-third band)
     [data-atlas-copy-page]     the Copy page menu
     [data-atlas-feedback]      the feedback vote through the storefront form API

   CODE FENCE META (after the language on the opening fence; the filter keeps it as `data-meta`):
     title="src/app.js"   the header label        {1,3-5}        highlighted lines
     tab="Node"           adjacent tab fences merge into one tabbed block
     ins={2} del={4}      added / removed marks    lang="json"    a diff fence's highlighting language

   Everything here is an enhancement: without scripts the filter's markup reads as plain prose.
   ========================================================================================================== */
(function () {
  'use strict';

  var atlas = window.atlas;
  if (!atlas || !atlas.on || window.atlasDoc) {
    return;
  }
  window.atlasDoc = { version: '1.0.0' };

  var script = document.currentScript;
  var config = script ? script.dataset : {};
  var COPY_FEEDBACK_MS = 1600;
  var TAB_STORAGE_KEY = 'atlas-code-tab';
  var MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs';
  var SHELL_LANGUAGES = ['sh', 'shell', 'bash', 'zsh', 'console', 'terminal'];
  var LANGUAGE_NAMES = {
    js: 'JavaScript', javascript: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX',
    ts: 'TypeScript', typescript: 'TypeScript', tsx: 'TSX', json: 'JSON', jsonc: 'JSON', html: 'HTML', xml: 'XML',
    svg: 'SVG', css: 'CSS', scss: 'SCSS', less: 'Less', py: 'Python', python: 'Python', rb: 'Ruby', ruby: 'Ruby',
    php: 'PHP', go: 'Go', rs: 'Rust', rust: 'Rust', java: 'Java', kt: 'Kotlin', kotlin: 'Kotlin', swift: 'Swift',
    c: 'C', cpp: 'C++', cs: 'C#', csharp: 'C#', sql: 'SQL', yaml: 'YAML', yml: 'YAML', toml: 'TOML', ini: 'INI',
    md: 'Markdown', markdown: 'Markdown', graphql: 'GraphQL', liquid: 'Liquid', diff: 'Diff', mermaid: 'Mermaid',
    dockerfile: 'Dockerfile', makefile: 'Makefile', lua: 'Lua', r: 'R', perl: 'Perl'
  };
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function label(name) {
    return config['label' + name] || '';
  }

  /* ------------------------------------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------------------------------------ */
  function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function element(tag, className, attributes) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    Object.keys(attributes || {}).forEach(function (name) {
      node.setAttribute(name, attributes[name]);
    });
    return node;
  }

  /* A small stroke icon, the same drawing language as snippets/icon.liquid; decorative. */
  function icon(path, className) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'atlas-icon' + (className ? ' ' + className : ''));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var drawing = document.createElementNS(SVG_NS, 'path');
    drawing.setAttribute('d', path);
    svg.appendChild(drawing);
    return svg;
  }

  var ICON_CHEVRON_DOWN = 'm6.5 9.25 5.5 5.5 5.5-5.5';
  var ICON_ARROW_RIGHT = 'M4.75 12h14.5M13.5 6.25 19.25 12l-5.75 5.75';
  var ICON_COPY = 'M8.75 8.75h11.5v11.5H8.75zM15.25 8.75v-2a2 2 0 0 0-2-2h-6.5a2 2 0 0 0-2 2v6.5a2 2 0 0 0 2 2h2';

  /* Clipboard write: the async API, else a hidden textarea and execCommand (older or insecure contexts). */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = element('textarea', '', { readonly: '', 'aria-hidden': 'true' });
      area.value = text;
      area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
      document.body.appendChild(area);
      area.select();
      var done = false;
      try {
        done = document.execCommand('copy');
      } catch (error) {
        done = false;
      }
      area.remove();
      if (done) {
        resolve();
      } else {
        reject(new Error('copy'));
      }
    });
  }

  /* Line ranges: "{1,3-5}" or "3" → Set of 1-based numbers (capped, so a typo cannot build a huge set). */
  function parseRanges(text) {
    var lines = new Set();
    String(text || '').replace(/[{}\s]/g, '').split(',').forEach(function (part) {
      var match = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!match) {
        return;
      }
      var from = parseInt(match[1], 10);
      var to = match[2] ? parseInt(match[2], 10) : from;
      for (var line = from; line <= to && line - from < 2000; line += 1) {
        lines.add(line);
      }
    });
    return lines;
  }

  /* The fence meta: key="value" pairs, key={ranges}, and a bare {ranges} for highlighted lines. */
  function parseMeta(text) {
    var meta = { highlight: new Set(), ins: new Set(), del: new Set() };
    var rest = String(text || '').replace(/([a-z]+)=(?:"([^"]*)"|'([^']*)'|\{([^}]*)\}|(\S+))/gi, function (all, key, dq, sq, braces, bare) {
      key = key.toLowerCase();
      if (braces !== undefined) {
        if (key === 'ins' || key === 'del') {
          meta[key] = parseRanges(braces);
        }
      } else {
        meta[key] = dq !== undefined ? dq : (sq !== undefined ? sq : bare);
      }
      return ' ';
    });
    var braces = /\{([^}]*)\}/.exec(rest);
    if (braces) {
      meta.highlight = parseRanges(braces[1]);
    }
    return meta;
  }

  function languageOf(code) {
    var match = /(?:^|\s)language-([\w#+.-]+)/.exec(code.className || '');
    return match ? match[1].toLowerCase() : '';
  }

  /* ------------------------------------------------------------------------------------------------------
     Syntax highlighting: highlight.js is loaded once, on the first page that needs it.
     ------------------------------------------------------------------------------------------------------ */
  var highlighterPromise = null;

  function loadHighlighter() {
    if (window.hljs) {
      return Promise.resolve(window.hljs);
    }
    if (highlighterPromise) {
      return highlighterPromise;
    }
    /* The layout's own `asset_url` (the CDN, or a same-site path in the editor): an http(s), protocol-relative or
       root-relative address, never anything else. */
    var source = config.atlasHighlightSrc || '';
    if (!/^(?:https?:)?\/\//i.test(source) && !atlas.safeRelativeUrl(source)) {
      return Promise.resolve(null);
    }
    highlighterPromise = new Promise(function (resolve) {
      var tag = element('script', '', { src: source, async: '' });
      tag.addEventListener('load', function () { resolve(window.hljs || null); });
      tag.addEventListener('error', function () { resolve(null); });
      document.head.appendChild(tag);
    });
    return highlighterPromise;
  }

  /* highlight.js output split into lines with its spans closed and reopened at each line break. */
  function splitHighlighted(html) {
    var lines = [];
    var open = [];
    var current = '';
    html.replace(/(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+)/g, function (all, start, end, newline, text) {
      if (start) {
        open.push(start);
        current += start;
      } else if (end) {
        open.pop();
        current += end;
      } else if (newline) {
        current += new Array(open.length + 1).join('</span>');
        lines.push(current);
        current = open.join('');
      } else {
        current += text;
      }
      return '';
    });
    lines.push(current);
    return lines;
  }

  function highlightLines(text, language, hljs) {
    if (hljs && language && hljs.getLanguage(language)) {
      try {
        return splitHighlighted(hljs.highlight(text, { language: language, ignoreIllegals: true }).value);
      } catch (error) {
        /* fall through to plain lines */
      }
    }
    return text.split('\n').map(escapeHtml);
  }

  /* ------------------------------------------------------------------------------------------------------
     Code model: each fence becomes { kind, rows: [{ text, html?, classes, sr }], language, copy } and is drawn
     as one line per row. Rows are rendered plain first and highlighted when highlight.js arrives.
     ------------------------------------------------------------------------------------------------------ */
  function treeRows(text) {
    var entries = [];
    text.split('\n').forEach(function (raw) {
      if (!raw.trim()) {
        return;
      }
      var expanded = raw.replace(/\t/g, '  ');
      var indent = expanded.length - expanded.replace(/^ +/, '').length;
      var body = expanded.trim();
      var note = '';
      var noteAt = body.search(/\s{2,}#\s/);
      if (noteAt > 0) {
        note = body.slice(noteAt).trim();
        body = body.slice(0, noteAt);
      }
      entries.push({ indent: indent, name: body, note: note });
    });
    var unit = 0;
    entries.forEach(function (entry) {
      if (entry.indent > 0 && (unit === 0 || entry.indent < unit)) {
        unit = entry.indent;
      }
    });
    unit = unit || 2;
    entries.forEach(function (entry) {
      entry.depth = Math.round(entry.indent / unit);
    });
    /* An entry is the last of its siblings when no later entry at its depth comes before a shallower one. */
    entries.forEach(function (entry, index) {
      entry.last = true;
      for (var next = index + 1; next < entries.length; next += 1) {
        if (entries[next].depth < entry.depth) {
          break;
        }
        if (entries[next].depth === entry.depth) {
          entry.last = false;
          break;
        }
      }
    });
    var ancestors = [];
    return entries.map(function (entry) {
      ancestors.length = entry.depth;
      var branch = '';
      for (var level = 1; level < entry.depth; level += 1) {
        branch += ancestors[level] && ancestors[level].last ? '   ' : '│  ';
      }
      if (entry.depth > 0) {
        branch += entry.last ? '└─ ' : '├─ ';
      }
      ancestors[entry.depth] = entry;
      var isFolder = /\/$/.test(entry.name);
      var html = (branch ? '<span class="atlas-code__branch">' + escapeHtml(branch) + '</span>' : '')
        + '<span' + (isFolder ? ' class="atlas-code__folder"' : '') + '>' + escapeHtml(entry.name) + '</span>'
        + (entry.note ? '<span class="atlas-code__note">  ' + escapeHtml(entry.note) + '</span>' : '');
      return { text: branch + entry.name + (entry.note ? '  ' + entry.note : ''), html: html, classes: [], fixed: true };
    });
  }

  function buildModel(code) {
    var language = languageOf(code);
    var meta = parseMeta(code.getAttribute('data-meta'));
    var text = code.textContent.replace(/\n$/, '');
    var model = { language: language, meta: meta, rows: [], highlightAs: language, kind: 'code', copy: text };

    if (language === 'tree') {
      model.kind = 'tree';
      model.rows = treeRows(text);
      model.copy = model.rows.map(function (row) { return row.text; }).join('\n');
      model.highlightAs = '';
    } else if (language === 'diff') {
      model.kind = 'diff';
      model.highlightAs = (meta.lang || '').toLowerCase();
      var kept = [];
      model.rows = text.split('\n').map(function (line) {
        if (/^(\+\+\+|---|@@|diff |index )/.test(line)) {
          return { text: line, classes: ['atlas-code__line--meta'], fixed: true, html: escapeHtml(line) };
        }
        var mark = line.charAt(0);
        var body = mark === '+' || mark === '-' || mark === ' ' ? line.slice(1) : line;
        if (mark !== '-') {
          kept.push(body);
        }
        return {
          text: body,
          classes: mark === '+' ? ['atlas-code__line--added'] : (mark === '-' ? ['atlas-code__line--removed'] : []),
          sr: mark === '+' ? label('Added') : (mark === '-' ? label('Removed') : '')
        };
      });
      model.copy = kept.join('\n');
    } else {
      var lines = text.split('\n');
      var isShell = SHELL_LANGUAGES.indexOf(language) !== -1 && lines.some(function (line) { return /^\$ /.test(line); });
      if (isShell) {
        model.kind = 'shell';
        model.highlightAs = 'bash';
        model.rows = lines.map(function (line) {
          return /^\$ /.test(line)
            ? { text: line.slice(2), classes: ['atlas-code__line--command'] }
            : { text: line, classes: ['atlas-code__line--output'], fixed: true, html: escapeHtml(line) };
        });
        model.copy = lines.filter(function (line) { return /^\$ /.test(line); }).map(function (line) { return line.slice(2); }).join('\n');
      } else {
        model.rows = lines.map(function (line) { return { text: line, classes: [] }; });
      }
    }

    model.rows.forEach(function (row, index) {
      var number = index + 1;
      if (meta.highlight.has(number)) {
        row.classes.push('atlas-code__line--highlight');
      }
      if (meta.ins.has(number)) {
        row.classes.push('atlas-code__line--added');
        row.sr = label('Added');
      }
      if (meta.del.has(number)) {
        row.classes.push('atlas-code__line--removed');
        row.sr = label('Removed');
      }
    });
    model.marked = model.rows.some(function (row) {
      return row.classes.indexOf('atlas-code__line--added') !== -1 || row.classes.indexOf('atlas-code__line--removed') !== -1;
    });
    return model;
  }

  function headerLabel(model) {
    if (model.meta.title) {
      return model.meta.title;
    }
    if (model.kind === 'tree') {
      return label('Files');
    }
    if (model.kind === 'shell' || SHELL_LANGUAGES.indexOf(model.language) !== -1) {
      return label('Terminal');
    }
    if (model.language === 'diff' && model.highlightAs) {
      return LANGUAGE_NAMES[model.highlightAs] || model.highlightAs;
    }
    if (!model.language || model.language === 'text' || model.language === 'plaintext' || model.language === 'txt') {
      return '';
    }
    return LANGUAGE_NAMES[model.language] || model.language;
  }

  /* Fill a <code> with one block line per row. `hljs` null draws the plain text. */
  function renderRows(code, model, hljs) {
    var source = model.rows.map(function (row) { return row.text; }).join('\n');
    var highlighted = model.highlightAs ? highlightLines(source, model.highlightAs, hljs) : null;
    code.innerHTML = model.rows.map(function (row, index) {
      var html = row.fixed ? row.html : (highlighted && highlighted[index] !== undefined ? highlighted[index] : escapeHtml(row.text));
      var prefix = row.sr ? '<span class="atlas-visually-hidden">' + escapeHtml(row.sr) + ' </span>' : '';
      return '<span class="atlas-code__line' + (row.classes.length ? ' ' + row.classes.join(' ') : '') + '">' + prefix + html + '</span>';
    }).join('');
  }

  function copyButton(getText, compact) {
    var button = element('button', 'atlas-code__copy', { type: 'button' });
    if (compact) {
      button.setAttribute('aria-label', label('CopyCode'));
      button.classList.add('atlas-icon-button');
      button.appendChild(icon(ICON_COPY));
    } else {
      var idle = element('span', 'atlas-code__copy-label atlas-code__copy-label--idle');
      idle.textContent = label('Copy');
      var done = element('span', 'atlas-code__copy-label atlas-code__copy-label--done', { 'aria-hidden': 'true' });
      done.textContent = label('Copied');
      button.appendChild(idle);
      button.appendChild(done);
      button.setAttribute('aria-label', label('CopyCode'));
    }
    var timer = null;
    button.addEventListener('click', function () {
      copyText(getText()).then(function () {
        button.classList.add('is-copied');
        atlas.status(label('CodeCopied'));
        window.clearTimeout(timer);
        timer = window.setTimeout(function () { button.classList.remove('is-copied'); }, COPY_FEEDBACK_MS);
      }, function () { /* a refused clipboard stays quiet */ });
    });
    return button;
  }

  /* A <pre> made into a block body: keyboard-scrollable, its code drawn as lines. */
  function prepareBody(pre, model) {
    var code = pre.querySelector('code');
    pre.setAttribute('tabindex', '0');
    if (model.marked) {
      pre.classList.add('atlas-code--marked');
    }
    renderRows(code, model, window.hljs || null);
    return code;
  }

  var pending = [];

  function queueHighlight(code, model) {
    if (!model.highlightAs) {
      return;
    }
    if (window.hljs) {
      renderRows(code, model, window.hljs);
      return;
    }
    pending.push({ code: code, model: model });
    loadHighlighter().then(function (hljs) {
      if (!hljs) {
        pending = [];
        return;
      }
      var jobs = pending;
      pending = [];
      jobs.forEach(function (job) {
        if (job.code.isConnected) {
          renderRows(job.code, job.model, hljs);
        }
      });
    });
  }

  function buildCodeBlock(pre, model) {
    /* One shell command and nothing else: the compact command strip. */
    if (model.kind === 'shell' && model.rows.length === 1 && !model.meta.title) {
      var strip = element('div', 'atlas-command');
      var prompt = element('span', 'atlas-command__prompt', { 'aria-hidden': 'true' });
      prompt.textContent = '$';
      var text = element('pre', 'atlas-command__text', { tabindex: '0' });
      var code = element('code', 'language-bash');
      code.textContent = model.rows[0].text;
      text.appendChild(code);
      strip.appendChild(prompt);
      strip.appendChild(text);
      strip.appendChild(copyButton(function () { return model.copy; }, true));
      pre.replaceWith(strip);
      queueHighlight(code, { rows: [{ text: model.rows[0].text, classes: [] }], highlightAs: 'bash' });
      return strip;
    }

    var block = element('div', 'atlas-code');
    var header = element('div', 'atlas-code__header');
    var title = element('span', 'atlas-code__title');
    title.textContent = headerLabel(model);
    header.appendChild(title);
    header.appendChild(copyButton(function () { return model.copy; }, false));
    pre.replaceWith(block);
    block.appendChild(header);
    block.appendChild(pre);
    queueHighlight(prepareBody(pre, model), model);
    return block;
  }

  /* Adjacent fences that each carry tab="…" become one block with a tab list in its header. */
  function buildCodeTabs(pres, models, cleanups) {
    var block = element('div', 'atlas-code atlas-code--tabs');
    var header = element('div', 'atlas-code__header');
    var list = element('div', 'atlas-code__tabs', { role: 'tablist', 'aria-label': label('Tabs') });
    var tabs = [];
    var panels = [];
    var uid = 'atlas-tabs-' + Math.random().toString(36).slice(2, 9);
    var selected = 0;

    pres[0].before(block);
    models.forEach(function (model, index) {
      var tab = element('button', 'atlas-code__tab', {
        type: 'button', role: 'tab', id: uid + '-tab-' + index, 'aria-controls': uid + '-panel-' + index,
        'aria-selected': 'false', tabindex: '-1'
      });
      tab.textContent = model.meta.tab;
      list.appendChild(tab);
      tabs.push(tab);

      var panel = element('div', 'atlas-code__panel', {
        role: 'tabpanel', id: uid + '-panel-' + index, 'aria-labelledby': uid + '-tab-' + index, 'data-label': model.meta.tab
      });
      var pre = pres[index];
      panel.appendChild(pre);
      panels.push(panel);
      queueHighlight(prepareBody(pre, model), model);
    });

    header.appendChild(list);
    header.appendChild(copyButton(function () { return models[selected].copy; }, false));
    block.appendChild(header);
    panels.forEach(function (panel) { block.appendChild(panel); });

    function select(index, focus) {
      selected = index;
      tabs.forEach(function (tab, position) {
        var isCurrent = position === index;
        tab.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
        tab.setAttribute('tabindex', isCurrent ? '0' : '-1');
        panels[position].hidden = !isCurrent;
      });
      if (focus) {
        tabs[index].focus();
      }
    }

    function indexOfLabel(name) {
      for (var position = 0; position < models.length; position += 1) {
        if (models[position].meta.tab === name) {
          return position;
        }
      }
      return -1;
    }

    function choose(index, focus) {
      select(index, focus);
      atlas.storage.set(TAB_STORAGE_KEY, models[index].meta.tab);
      document.dispatchEvent(new CustomEvent('atlas:codetab', { detail: { label: models[index].meta.tab, source: block } }));
    }

    list.addEventListener('click', function (event) {
      var tab = event.target.closest('[role="tab"]');
      if (tab) {
        choose(tabs.indexOf(tab), false);
      }
    });

    list.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      var current = tabs.indexOf(document.activeElement);
      if (current === -1) {
        return;
      }
      var rtl = window.getComputedStyle(list).direction === 'rtl';
      var next = -1;
      if (event.key === 'ArrowRight') {
        next = rtl ? current - 1 : current + 1;
      } else if (event.key === 'ArrowLeft') {
        next = rtl ? current + 1 : current - 1;
      } else if (event.key === 'Home') {
        next = 0;
      } else if (event.key === 'End') {
        next = tabs.length - 1;
      }
      if (next === -1 && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      event.preventDefault();
      choose((next + tabs.length) % tabs.length, true);
    });

    function onSync(event) {
      if (event.detail.source === block) {
        return;
      }
      var index = indexOfLabel(event.detail.label);
      if (index !== -1) {
        select(index, false);
      }
    }

    /* Every panel prints, each under its tab's name (atlas-doc.css, print). The reset's `[hidden] { display: none
       !important }` sits in an earlier cascade layer, so no print rule can override it: the attribute is lifted for
       the print and put back after it. */
    function onBeforePrint() {
      panels.forEach(function (panel) {
        if (panel.hidden) {
          panel.hidden = false;
          panel.setAttribute('data-atlas-print-shown', '');
        }
      });
    }

    function onAfterPrint() {
      panels.forEach(function (panel) {
        if (panel.hasAttribute('data-atlas-print-shown')) {
          panel.removeAttribute('data-atlas-print-shown');
          panel.hidden = true;
        }
      });
    }

    document.addEventListener('atlas:codetab', onSync);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    cleanups.push(function () {
      document.removeEventListener('atlas:codetab', onSync);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    });

    var stored = indexOfLabel(atlas.storage.get(TAB_STORAGE_KEY));
    select(stored === -1 ? 0 : stored, false);
    return block;
  }

  /* ------------------------------------------------------------------------------------------------------
     Diagrams: Mermaid from a pinned CDN build, only when the setting is on and a page holds one; the
     source stays shown until the diagram renders, and stays if it cannot.
     ------------------------------------------------------------------------------------------------------ */
  var mermaidPromise = null;
  var diagramCount = 0;

  function loadMermaid() {
    if (!mermaidPromise) {
      mermaidPromise = import(MERMAID_URL).then(function (module) {
        return module.default || module;
      });
      mermaidPromise.catch(function () { mermaidPromise = null; });
    }
    return mermaidPromise;
  }

  function token(name, fallback) {
    var value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
  }

  function mermaidConfig() {
    var background = token('--atlas-background', '#ffffff');
    var surface = token('--atlas-surface', '#f6f7f9');
    var text = token('--atlas-text', '#0b0d12');
    var strong = token('--atlas-border-strong', '#cdd2da');
    var accent = token('--atlas-accent', '#4338ca');
    var font = window.getComputedStyle(document.body).fontFamily;
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      darkMode: atlas.mode.get() === 'dark',
      fontFamily: font,
      themeVariables: {
        background: surface,
        fontFamily: font,
        primaryColor: background,
        primaryTextColor: text,
        primaryBorderColor: strong,
        secondaryColor: surface,
        tertiaryColor: surface,
        mainBkg: background,
        nodeBorder: strong,
        clusterBkg: surface,
        clusterBorder: strong,
        lineColor: accent,
        textColor: text,
        edgeLabelBackground: surface,
        titleColor: text
      }
    };
  }

  function renderDiagram(frame) {
    var source = frame.querySelector('.atlas-diagram__source').textContent;
    var canvas = frame.querySelector('.atlas-diagram__canvas');
    return loadMermaid().then(function (mermaid) {
      mermaid.initialize(mermaidConfig());
      diagramCount += 1;
      return mermaid.render('atlas-diagram-' + diagramCount, source);
    }).then(function (result) {
      canvas.innerHTML = result.svg;
      frame.classList.add('is-rendered');
    }).catch(function () {
      frame.classList.remove('is-rendered');
      canvas.textContent = '';
    });
  }

  function buildDiagram(pre, cleanups) {
    var frame = element('figure', 'atlas-diagram', { role: 'group', 'aria-label': label('Diagram') });
    var canvas = element('div', 'atlas-diagram__canvas');
    pre.classList.add('atlas-diagram__source');
    pre.replaceWith(frame);
    frame.appendChild(pre);
    frame.appendChild(canvas);

    var observer = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; })) {
          observer.disconnect();
          observer = null;
          renderDiagram(frame);
        }
      }, { rootMargin: '50% 0px' });
      observer.observe(frame);
    } else {
      renderDiagram(frame);
    }

    function onModeChange() {
      if (frame.classList.contains('is-rendered')) {
        renderDiagram(frame);
      }
    }

    document.addEventListener('atlas:modechange', onModeChange);
    cleanups.push(function () {
      document.removeEventListener('atlas:modechange', onModeChange);
      if (observer) {
        observer.disconnect();
      }
    });
  }

  /* ------------------------------------------------------------------------------------------------------
     Code, tabs and diagrams over a prose element
     ------------------------------------------------------------------------------------------------------ */
  function enhanceCode(prose, cleanups) {
    var pres = Array.prototype.filter.call(prose.querySelectorAll('pre'), function (pre) {
      var code = pre.firstElementChild;
      return code && code.tagName === 'CODE' && pre.children.length === 1 && !pre.closest('.atlas-code, .atlas-command, .atlas-diagram');
    });
    var run = [];

    function flushRun() {
      if (run.length > 1) {
        buildCodeTabs(run.map(function (item) { return item.pre; }), run.map(function (item) { return item.model; }), cleanups);
      } else if (run.length === 1) {
        if (!run[0].model.meta.title) {
          run[0].model.meta.title = run[0].model.meta.tab;
        }
        buildCodeBlock(run[0].pre, run[0].model);
      }
      run = [];
    }

    pres.forEach(function (pre) {
      var code = pre.firstElementChild;
      if (languageOf(code) === 'mermaid' && config.atlasDiagrams !== undefined) {
        flushRun();
        buildDiagram(pre, cleanups);
        return;
      }
      var model = buildModel(code);
      if (model.meta.tab) {
        var previous = run.length ? run[run.length - 1].pre : null;
        if (previous && previous.nextElementSibling !== pre) {
          flushRun();
        }
        run.push({ pre: pre, model: model });
        return;
      }
      flushRun();
      buildCodeBlock(pre, model);
    });
    flushRun();
  }

  /* ------------------------------------------------------------------------------------------------------
     Details, cards, figures, tables, heading anchors
     ------------------------------------------------------------------------------------------------------ */
  function enhanceDetails(prose) {
    Array.prototype.forEach.call(prose.querySelectorAll('.markdown-alert-details'), function (alert) {
      var details = element('details', 'atlas-details');
      var title = alert.querySelector(':scope > .markdown-alert-title');
      if (title) {
        var summary = element('summary', 'atlas-details__summary');
        var text = element('span');
        while (title.firstChild) {
          text.appendChild(title.firstChild);
        }
        summary.appendChild(text);
        summary.appendChild(icon(ICON_CHEVRON_DOWN, 'atlas-details__chevron'));
        details.appendChild(summary);
        title.remove();
      }
      var body = element('div', 'atlas-details__body');
      while (alert.firstChild) {
        body.appendChild(alert.firstChild);
      }
      details.appendChild(body);
      alert.replaceWith(details);
    });
  }

  function enhanceCards(prose) {
    Array.prototype.forEach.call(prose.querySelectorAll('.markdown-alert-cards > ul > li'), function (item) {
      var link = item.firstElementChild;
      if (!link || link.tagName !== 'A' || item.firstChild !== link) {
        return;
      }
      link.classList.add('atlas-card__link');
      link.appendChild(icon(ICON_ARROW_RIGHT, 'atlas-card__arrow'));
      var rest = [];
      for (var node = link.nextSibling; node; node = node.nextSibling) {
        rest.push(node);
      }
      if (!rest.length) {
        return;
      }
      if (rest[0].nodeType === 3) {
        rest[0].textContent = rest[0].textContent.replace(/^\s*(?:[—–:]|-{1,2})\s*/, '');
      }
      var text = element('span', 'atlas-card__text');
      rest.forEach(function (node) { text.appendChild(node); });
      if (text.textContent.trim()) {
        item.appendChild(text);
      }
    });
  }

  /* The zoomed image: one modal <dialog> per page, so focus is held in it, Escape closes it and focus
     returns to the figure; a click anywhere on it closes it too. */
  var zoom = null;

  function zoomLayer() {
    if (zoom) {
      return zoom;
    }
    var layer = element('dialog', 'atlas-zoom', { 'aria-label': label('Zoom') });
    var close = element('button', 'atlas-zoom__close', { type: 'button' });
    close.textContent = label('Close');
    var image = element('img', 'atlas-zoom__image', { alt: '' });
    layer.appendChild(close);
    layer.appendChild(image);
    document.body.appendChild(layer);

    var opener = null;

    layer.addEventListener('click', function () {
      layer.close();
    });

    layer.addEventListener('close', function () {
      atlas.unlockScroll();
      image.removeAttribute('src');
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
      opener = null;
    });

    zoom = {
      open: function (source, alt, trigger) {
        if (layer.open || typeof layer.showModal !== 'function') {
          return;
        }
        opener = trigger;
        image.src = source;
        image.alt = alt;
        layer.showModal();
        atlas.lockScroll();
        close.focus({ preventScroll: true });
      }
    };
    return zoom;
  }

  function enhanceFigures(prose, cleanups) {
    var wide = window.matchMedia('(min-width: 640px)');
    var buttons = [];
    Array.prototype.forEach.call(prose.querySelectorAll(':scope > p'), function (paragraph) {
      var image = paragraph.querySelector(':scope > img');
      if (!image || paragraph.children.length !== 1 || paragraph.textContent.trim() !== '') {
        return;
      }
      var figure = element('figure', 'atlas-figure');
      var alt = image.getAttribute('alt') || '';
      var frame = element('button', 'atlas-figure__frame', { type: 'button', 'aria-label': label('Zoom') + (alt ? ': ' + alt : '') });
      frame.appendChild(image);
      figure.appendChild(frame);
      var captionText = image.getAttribute('title') || '';
      var caption = element('figcaption', 'atlas-figure__caption');
      if (captionText) {
        var text = element('span');
        text.textContent = captionText;
        caption.appendChild(text);
        image.removeAttribute('title');
      }
      var hint = element('span', 'atlas-figure__hint', { 'aria-hidden': 'true' });
      hint.textContent = label('ZoomHint');
      caption.appendChild(hint);
      figure.appendChild(caption);
      paragraph.replaceWith(figure);
      frame.addEventListener('click', function () {
        zoomLayer().open(image.currentSrc || image.src, alt, frame);
      });
      buttons.push(frame);
    });
    if (!buttons.length) {
      return;
    }

    function sync() {
      buttons.forEach(function (button) { button.disabled = !wide.matches; });
    }

    sync();
    if (wide.addEventListener) {
      wide.addEventListener('change', sync);
      cleanups.push(function () { wide.removeEventListener('change', sync); });
    }
  }

  /* A phone shows a table's rows as records (atlas-doc.css), so each cell carries its column's heading. Two columns
     need none: the first names the record and the second describes it. The roles keep it a table to assistive
     technology, which drops the native ones once the rows are not laid out as a table. */
  function labelCells(wrapper) {
    var table = wrapper.querySelector('table');
    if (!table || !table.tHead || !table.tHead.rows.length) {
      return;
    }
    var headings = Array.prototype.map.call(table.tHead.rows[0].cells, function (cell) { return cell.textContent.trim(); });
    table.setAttribute('role', 'table');
    Array.prototype.forEach.call([table.tHead].concat(Array.prototype.slice.call(table.tBodies)), function (group) {
      group.setAttribute('role', 'rowgroup');
    });
    Array.prototype.forEach.call(table.rows, function (row) {
      row.setAttribute('role', 'row');
      Array.prototype.forEach.call(row.cells, function (cell, index) {
        cell.setAttribute('role', cell.tagName === 'TH' ? 'columnheader' : 'cell');
        if (cell.tagName === 'TD' && index > 0 && headings.length > 2 && headings[index]) {
          cell.setAttribute('data-label', headings[index]);
        }
      });
    });
    wrapper.classList.add('atlas-table--records');
  }

  function enhanceTables(prose, cleanups) {
    var wrappers = prose.querySelectorAll('[data-atlas-table]');
    if (!wrappers.length) {
      return;
    }
    Array.prototype.forEach.call(wrappers, labelCells);

    function sync() {
      Array.prototype.forEach.call(wrappers, function (wrapper) {
        if (wrapper.scrollWidth > wrapper.clientWidth + 1) {
          wrapper.setAttribute('tabindex', '0');
        } else {
          wrapper.removeAttribute('tabindex');
        }
      });
    }

    sync();
    if ('ResizeObserver' in window) {
      var observer = new ResizeObserver(sync);
      Array.prototype.forEach.call(wrappers, function (wrapper) { observer.observe(wrapper); });
      cleanups.push(function () { observer.disconnect(); });
    }
  }

  var toast = null;
  var toastTimer = null;

  /* The toast is visual only (aria-hidden): a live region created already holding its text is often not announced,
     so the message is announced through the layout's polite status region, which clears and refills itself. */
  function showToast(message) {
    if (!toast) {
      toast = element('div', 'atlas-toast', { 'aria-hidden': 'true' });
      document.body.appendChild(toast);
    }
    atlas.status(message);
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, COPY_FEEDBACK_MS);
  }

  function enhanceAnchors(prose, cleanups) {
    var headings = Array.prototype.filter.call(prose.querySelectorAll('h2[id], h3[id]'), function (heading) {
      return !heading.closest('.markdown-alert-steps, .atlas-details, [role="tabpanel"]') && !heading.querySelector('.atlas-anchor');
    });
    if (!headings.length) {
      return;
    }
    headings.forEach(function (heading) {
      var anchor = element('a', 'atlas-anchor', { href: '#' + encodeURIComponent(heading.id), 'aria-label': label('Anchor') + ': ' + heading.textContent.trim() });
      anchor.textContent = '#';
      heading.appendChild(anchor);
      heading.classList.add('atlas-has-anchor');
    });

    function onClick(event) {
      var heading = event.target.closest('.atlas-has-anchor');
      if (!heading || !prose.contains(heading) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if (event.target.closest('a') && !event.target.closest('.atlas-anchor')) {
        return;
      }
      if (window.getSelection && String(window.getSelection()).length > 0 && !event.target.closest('.atlas-anchor')) {
        return;
      }
      event.preventDefault();
      var hash = '#' + encodeURIComponent(heading.id);
      if (window.history && window.history.replaceState) {
        window.history.replaceState(window.history.state, '', hash);
      }
      var url = window.location.href.split('#')[0] + hash;
      copyText(url).then(function () { showToast(label('LinkCopied')); }, function () { /* the address bar already shows it */ });
    }

    prose.addEventListener('click', onClick);
    cleanups.push(function () { prose.removeEventListener('click', onClick); });
  }

  /* --- Prose: every doc component over one rendered body --- */
  atlas.on('.atlas-prose', function (prose) {
    var cleanups = [];
    enhanceDetails(prose);
    enhanceCards(prose);
    enhanceCode(prose, cleanups);
    enhanceFigures(prose, cleanups);
    enhanceTables(prose, cleanups);
    enhanceAnchors(prose, cleanups);
    return function () {
      cleanups.forEach(function (cleanup) { cleanup(); });
    };
  });

  /* --- Contents scroll-spy: the band is the top third of the viewport. The top-most heading in the band is
     current; with none in it, the last heading above it (the section being read), so the rail never points at a
     section the reader has scrolled away from; above the first heading nothing is current. At the end of the page
     the last heading on screen is current, so a short closing section can still be reached. --- */
  atlas.on('[data-atlas-doc]', function (doc) {
    var links = Array.prototype.slice.call(doc.querySelectorAll('[data-atlas-toc] a[href^="#"]'));
    if (!links.length) {
      return null;
    }
    // A null-prototype object, so a heading whose id is "constructor" or "toString" is a key like any other.
    var byId = Object.create(null);
    links.forEach(function (link) {
      var id = decodeURIComponent(link.getAttribute('href').slice(1));
      (byId[id] = byId[id] || []).push(link);
    });
    var headings = Object.keys(byId).map(function (id) { return document.getElementById(id); }).filter(Boolean);
    var rail = doc.querySelector('.atlas-doc__toc');
    var currentId = null;

    function setCurrent(id) {
      if (id === currentId) {
        return;
      }
      currentId = id;
      links.forEach(function (link) { link.removeAttribute('aria-current'); });
      (byId[id] || []).forEach(function (link) {
        link.setAttribute('aria-current', 'true');
        if (rail && rail.contains(link)) {
          var top = link.offsetTop - rail.offsetTop;
          if (top < rail.scrollTop || top + link.offsetHeight > rail.scrollTop + rail.clientHeight) {
            rail.scrollTop = Math.max(0, top - rail.clientHeight / 3);
          }
        }
      });
    }

    function atPageEnd() {
      var scroller = document.scrollingElement || document.documentElement;
      return scroller.scrollHeight > window.innerHeight && window.innerHeight + window.scrollY >= scroller.scrollHeight - 2;
    }

    function update() {
      var bandBottom = window.innerHeight / 3;
      var inBand = null;
      var above = null;
      var onScreen = null;
      headings.forEach(function (heading) {
        var top = heading.getBoundingClientRect().top;
        if (top < 0) {
          above = heading;
        } else if (top < bandBottom && !inBand) {
          inBand = heading;
        }
        if (top < window.innerHeight) {
          onScreen = heading;
        }
      });
      var current = atPageEnd() ? onScreen : (inBand || above);
      setCurrent(current ? current.id : null);
    }

    var frame = 0;

    function onScroll() {
      if (!frame) {
        frame = window.requestAnimationFrame(function () {
          frame = 0;
          update();
        });
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();

    var disclosure = doc.querySelector('details[data-atlas-toc]');

    function onDisclosureClick(event) {
      if (event.target.closest('a[href^="#"]')) {
        disclosure.open = false;
      }
    }

    if (disclosure) {
      disclosure.addEventListener('click', onDisclosureClick);
    }

    return function () {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.cancelAnimationFrame(frame);
      if (disclosure) {
        disclosure.removeEventListener('click', onDisclosureClick);
      }
    };
  });

  /* --- Copy page: Markdown, Markdown for an LLM prompt, the link, print. The Markdown is the entry's own
     body, embedded once as JSON. --- */
  atlas.on('[data-atlas-copy-page]', function (root) {
    var trigger = root.querySelector('[aria-haspopup="menu"]');
    var menu = root.querySelector('[role="menu"]');
    var source = document.getElementById('atlas-page-md');
    if (!trigger || !menu) {
      return null;
    }
    var items = Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]'));
    var stateTimer = null;
    root.hidden = false;

    function markdown() {
      try {
        var value = JSON.parse(source ? source.textContent : '""');
        return typeof value === 'string' ? value : '';
      } catch (error) {
        return '';
      }
    }

    function pageUrl() {
      return window.location.href.split('#')[0];
    }

    function forPrompt() {
      var parts = [];
      var intro = root.getAttribute('data-llm-intro');
      var title = root.getAttribute('data-title');
      var description = root.getAttribute('data-description');
      if (intro) {
        parts.push(intro);
      }
      if (title) {
        parts.push('# ' + title);
      }
      if (description) {
        parts.push(description);
      }
      parts.push((root.getAttribute('data-source-label') || 'Source') + ': ' + pageUrl());
      parts.push('---');
      parts.push(markdown());
      return parts.join('\n\n');
    }

    function isOpen() {
      return !menu.hidden;
    }

    function open(focusIndex) {
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      document.dispatchEvent(new CustomEvent('atlas:copypageopen', { detail: { root: root } }));
      if (typeof focusIndex === 'number') {
        items[(focusIndex + items.length) % items.length].focus();
      }
    }

    function close(returnFocus) {
      if (!isOpen()) {
        return;
      }
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) {
        trigger.focus();
      }
    }

    function report(ok) {
      root.setAttribute('data-state', ok ? 'copied' : 'failed');
      atlas.status(root.getAttribute(ok ? 'data-copied' : 'data-failed') || '');
      window.clearTimeout(stateTimer);
      stateTimer = window.setTimeout(function () { root.removeAttribute('data-state'); }, COPY_FEEDBACK_MS);
    }

    function run(action) {
      close(true);
      if (action === 'print') {
        window.print();
        return;
      }
      var text = action === 'llm' ? forPrompt() : (action === 'link' ? pageUrl() : markdown());
      copyText(text).then(function () { report(true); }, function () { report(false); });
    }

    function onTriggerClick() {
      if (isOpen()) {
        close(false);
      } else {
        open();
      }
    }

    function onTriggerKeydown(event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open(event.key === 'ArrowDown' ? 0 : items.length - 1);
      }
    }

    function onMenuClick(event) {
      var item = event.target.closest('[role="menuitem"]');
      if (item) {
        run(item.getAttribute('data-atlas-copy-action'));
      }
    }

    function onMenuKeydown(event) {
      var index = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        items[event.key === 'Home' ? 0 : items.length - 1].focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Tab') {
        close(false);
      }
    }

    function onDocumentClick(event) {
      if (isOpen() && !root.contains(event.target)) {
        close(false);
      }
    }

    function onDocumentKeydown(event) {
      if (event.key === 'Escape' && isOpen() && root.contains(document.activeElement)) {
        event.preventDefault();
        close(true);
      }
    }

    function onOtherOpen(event) {
      if (event.detail.root !== root) {
        close(false);
      }
    }

    trigger.addEventListener('click', onTriggerClick);
    trigger.addEventListener('keydown', onTriggerKeydown);
    menu.addEventListener('click', onMenuClick);
    menu.addEventListener('keydown', onMenuKeydown);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onDocumentKeydown);
    document.addEventListener('atlas:copypageopen', onOtherOpen);

    return function () {
      window.clearTimeout(stateTimer);
      trigger.removeEventListener('click', onTriggerClick);
      trigger.removeEventListener('keydown', onTriggerKeydown);
      menu.removeEventListener('click', onMenuClick);
      menu.removeEventListener('keydown', onMenuKeydown);
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onDocumentKeydown);
      document.removeEventListener('atlas:copypageopen', onOtherOpen);
    };
  });

  /* --- Feedback: one click is one vote, sent to the storefront form API as JSON; the thank-you takes focus
     whatever the answer (a refusal — validation or the rate limit — is not the reader's problem). Without scripts
     the form posts to the page and the page shows the thank-you. --- */
  atlas.on('[data-atlas-feedback]', function (widget) {
    var form = widget.closest('form');
    var row = widget.querySelector('[data-atlas-feedback-row]');
    var thanks = widget.querySelector('[data-atlas-feedback-thanks]');
    var page = widget.querySelector('[data-atlas-feedback-page]');
    var handle = widget.getAttribute('data-handle') || '';
    if (!form || !row || !thanks || !handle) {
      return null;
    }
    var lastButton = null;
    var sent = false;

    function onClick(event) {
      var button = event.target.closest('button[type="submit"]');
      if (button && widget.contains(button)) {
        lastButton = button;
      }
    }

    function onSubmit(event) {
      event.preventDefault();
      if (sent) {
        return;
      }
      var button = event.submitter || lastButton;
      if (!button || !button.value) {
        return;
      }
      sent = true;
      var honeypot = form.querySelector('input[name="_honeypot"]');
      var body = { helpful: button.value, page: page ? page.value : window.location.pathname };
      if (honeypot && honeypot.value) {
        body._honeypot = honeypot.value;
      }
      if (window.fetch) {
        window.fetch('/forms/' + encodeURIComponent(handle) + '/submit', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body)
        }).catch(function () { /* offline: the vote is lost quietly */ });
      }
      row.hidden = true;
      thanks.hidden = false;
      thanks.focus();
    }

    form.addEventListener('click', onClick);
    form.addEventListener('submit', onSubmit);
    return function () {
      form.removeEventListener('click', onClick);
      form.removeEventListener('submit', onSubmit);
    };
  });
})();
