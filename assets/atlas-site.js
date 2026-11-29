/* ==========================================================================================================
   Atlas — site script: landing figures and the search overlay
   ----------------------------------------------------------------------------------------------------------
   Loaded with `defer` after assets/atlas.js, whose `window.atlas` API every module here uses (atlas.on registry,
   storage, trapFocus, lockScroll, status, safeRelativeUrl). Each module is an `atlas.on(selector, setup)`
   registration, so it runs once per element and again inside a section the theme editor re-renders; each setup
   returns the cleanup that removes what it bound.

   MODULES
     Count-up      [data-atlas-count-up]   sections/stat-tiles: numbers count to their value on first view
     Search        [data-atlas-search]     snippets/search-overlay: the ⌘K dialog over the search page's section
     Video         [data-video-play]       snippets/video-facade: a video link's player loads on the press (delegated)

   Nothing here writes visitor or owner text as HTML: every string reaches the page as a text node.
   ========================================================================================================== */
(function () {
  'use strict';

  var atlas = window.atlas;
  if (!atlas || !atlas.on) {
    return;
  }

  var reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function prefersReducedMotion() {
    return !!(reducedMotion && reducedMotion.matches);
  }

  function pageLanguage() {
    return document.documentElement.getAttribute('lang') || undefined;
  }

  /* --- Count-up ------------------------------------------------------------------------------------
     Each [data-atlas-count] holds its final number (the server prints it, so no-script readers and crawlers see
     the real value). The number is reformatted for the page's language with as many decimals as the owner wrote.
     On first view (60% of the tile visible) it counts from data-from to the value over the list's data-duration.
     The animated digits are hidden from assistive technology, which reads the final value from a hidden copy.
     Reduced motion, or no IntersectionObserver: the final value, formatted, immediately. */
  atlas.on('[data-atlas-count-up]', function (list) {
    var duration = Math.min(Math.max(parseInt(list.getAttribute('data-duration'), 10) || 1200, 0), 10000);
    var frames = [];
    var observer = null;
    var added = [];

    function formatter(decimals) {
      var options = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
      try {
        return new Intl.NumberFormat(pageLanguage(), options);
      } catch (error) {
        return new Intl.NumberFormat(undefined, options);
      }
    }

    var items = Array.prototype.map.call(list.querySelectorAll('[data-atlas-count]'), function (element) {
      var raw = String(element.getAttribute('data-atlas-count') || '').trim();
      var point = raw.indexOf('.');
      var decimals = point === -1 ? 0 : Math.min(raw.length - point - 1, 6);
      return {
        element: element,
        to: parseFloat(raw),
        from: parseFloat(element.getAttribute('data-from')) || 0,
        format: formatter(decimals),
        original: element.textContent,
        done: false
      };
    }).filter(function (item) {
      return isFinite(item.to);
    });

    function show(item, value) {
      item.element.textContent = item.format.format(value);
    }

    items.forEach(function (item) {
      show(item, item.to);
    });

    if (prefersReducedMotion() || !('IntersectionObserver' in window) || items.length === 0) {
      return function () {
        items.forEach(function (item) { item.element.textContent = item.original; });
      };
    }

    function animate(item) {
      var start = null;
      item.done = true;

      function step(now) {
        if (start === null) {
          start = now;
        }
        var progress = duration === 0 ? 1 : Math.min((now - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        show(item, item.from + (item.to - item.from) * eased);
        if (progress < 1) {
          frames.push(window.requestAnimationFrame(step));
        } else {
          show(item, item.to);
        }
      }

      frames.push(window.requestAnimationFrame(step));
    }

    items.forEach(function (item) {
      var copy = document.createElement('span');
      copy.className = 'atlas-visually-hidden';
      copy.textContent = item.element.textContent;
      item.element.setAttribute('aria-hidden', 'true');
      item.element.parentNode.insertBefore(copy, item.element);
      added.push(copy);
      show(item, item.from);
    });

    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) {
          return;
        }
        observer.unobserve(entry.target);
        items.forEach(function (item) {
          if (!item.done && entry.target.contains(item.element)) {
            animate(item);
          }
        });
      });
    }, { threshold: 0.6 });

    items.forEach(function (item) {
      observer.observe(item.element.closest('.atlas-stat') || item.element);
    });

    return function () {
      observer.disconnect();
      frames.forEach(function (frame) { window.cancelAnimationFrame(frame); });
      added.forEach(function (copy) { copy.remove(); });
      items.forEach(function (item) {
        item.element.removeAttribute('aria-hidden');
        item.element.textContent = item.original;
      });
    };
  });

  /* --- Search overlay ---------------------------------------------------------------------------------
     A modal <dialog> opened by `atlas:searchopen` (search triggers, Cmd/Ctrl+K; again while open closes it).
     Open: page scroll locked, focus trapped and moved to the input, triggers' aria-expanded="true".
     Close: Escape (capture phase, so nothing under the dialog also reacts), the close button, a click on the
     backdrop, or choosing a result; focus returns to the opener.
     Typing: debounced 200 ms; each request aborts the one before (AbortController); answers are cached per query
     for the dialog's life. States: empty, too short, loading (skeleton), results, no results, error, offline.
     Results: grouped by sidebar group (the #atlas-nav-map the sidebar prints), in sidebar order, then any page
     outside the sidebar. The input is a combobox over a listbox: arrows move the active option, Enter opens it. */
  atlas.on('[data-atlas-search]', function (dialog) {
    var DEBOUNCE_MS = 200;
    var MIN_LENGTH = 2;
    var CACHE_LIMIT = 30;
    var MAX_TERMS = 8;

    var form = dialog.querySelector('[data-atlas-search-form]');
    var input = dialog.querySelector('[data-atlas-search-input]');
    var clearButton = dialog.querySelector('[data-atlas-search-clear]');
    var closeButton = dialog.querySelector('[data-atlas-search-close]');
    var summary = dialog.querySelector('[data-atlas-search-summary]');
    var skeleton = dialog.querySelector('[data-atlas-search-skeleton]');
    var results = dialog.querySelector('[data-atlas-search-results]');
    var more = dialog.querySelector('[data-atlas-search-more]');
    var moreLink = dialog.querySelector('[data-atlas-search-all]');
    if (!form || !input || !summary || !results) {
      return null;
    }

    var sectionId = dialog.getAttribute('data-section-id') || '';
    var dataList = dialog.getAttribute('data-data-list') || '';
    var searchPath = atlas.safeRelativeUrl(form.getAttribute('action') || '') || '/search';
    var useSection = sectionId !== '';
    var cache = new Map();
    var navigation = null;
    var controller = null;
    var timer = null;
    var opener = null;
    var releaseFocus = null;
    var active = false;
    var options = [];
    var activeIndex = -1;

    function text(key) {
      return dialog.getAttribute('data-text-' + key) || '';
    }

    function fill(template, values) {
      return Object.keys(values).reduce(function (result, key) {
        return result.split('[' + key + ']').join(values[key]);
      }, template);
    }

    /* Paths compare without a trailing slash and only within this origin; anything else is not ours to link. */
    function samePath(url) {
      try {
        var resolved = new URL(url, window.location.href);
        if (resolved.origin !== window.location.origin) {
          return '';
        }
        return resolved.pathname.replace(/\/+$/, '') || '/';
      } catch (error) {
        return '';
      }
    }

    function sameOriginHref(url) {
      try {
        var resolved = new URL(url, window.location.href);
        if (resolved.origin !== window.location.origin) {
          return '';
        }
        return atlas.safeRelativeUrl(resolved.pathname + resolved.search + resolved.hash);
      } catch (error) {
        return '';
      }
    }

    /* The sidebar's map: [null, [url, group], ...] (snippets/docs-sidebar). Read once, on first open. */
    function readNavigation() {
      var groups = new Map();
      var order = [];
      var node = document.getElementById('atlas-nav-map');
      if (node) {
        try {
          var pairs = JSON.parse(node.textContent || '[]');
          (Array.isArray(pairs) ? pairs : []).forEach(function (pair) {
            if (!Array.isArray(pair) || typeof pair[0] !== 'string') {
              return;
            }
            var group = typeof pair[1] === 'string' ? pair[1] : '';
            var path = samePath(pair[0]);
            if (path && !groups.has(path)) {
              groups.set(path, group);
            }
            if (group && order.indexOf(group) === -1) {
              order.push(group);
            }
          });
        } catch (error) {
          /* A malformed map only costs the grouping. */
        }
      }
      return { groups: groups, order: order };
    }

    function setTriggersExpanded(expanded) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-atlas-search-open]'), function (trigger) {
        trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      });
    }

    function abort() {
      window.clearTimeout(timer);
      timer = null;
      if (controller) {
        controller.abort();
        controller = null;
      }
    }

    /* ---- Rendering ---- */

    function terms(query) {
      var seen = [];
      query.split(/\s+/).forEach(function (word) {
        var clean = word.trim();
        if (clean && seen.indexOf(clean.toLowerCase()) === -1 && seen.length < MAX_TERMS) {
          seen.push(clean.toLowerCase());
        }
      });
      return seen.sort(function (a, b) { return b.length - a.length; });
    }

    function termPattern(query) {
      var words = terms(query).map(function (word) {
        return word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      });
      if (words.length === 0) {
        return null;
      }
      try {
        return new RegExp('(' + words.join('|') + ')', 'giu');
      } catch (error) {
        return null;
      }
    }

    /* The text with each matched term in a <mark>, built from text nodes only. */
    function marked(value, pattern) {
      var fragment = document.createDocumentFragment();
      if (!pattern) {
        fragment.appendChild(document.createTextNode(value));
        return fragment;
      }
      var last = 0;
      pattern.lastIndex = 0;
      var match;
      while ((match = pattern.exec(value)) !== null) {
        if (match[0] === '') {
          pattern.lastIndex += 1;
          continue;
        }
        if (match.index > last) {
          fragment.appendChild(document.createTextNode(value.slice(last, match.index)));
        }
        var mark = document.createElement('mark');
        mark.textContent = match[0];
        fragment.appendChild(mark);
        last = match.index + match[0].length;
      }
      if (last < value.length) {
        fragment.appendChild(document.createTextNode(value.slice(last)));
      }
      return fragment;
    }

    function setBusy(busy) {
      results.setAttribute('aria-busy', busy ? 'true' : 'false');
      if (skeleton) {
        skeleton.hidden = !busy;
      }
    }

    function clearResults() {
      results.textContent = '';
      results.hidden = true;
      options = [];
      activeIndex = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      if (more) {
        more.hidden = true;
      }
    }

    function showState(state, query) {
      setBusy(false);
      clearResults();
      summary.textContent = fill(text(state), { terms: query || '', count: '0' });
    }

    function showLoading() {
      clearResults();
      summary.textContent = text('loading');
      setBusy(true);
    }

    function fullResultsUrl(query) {
      var url = new URL(searchPath, window.location.href);
      url.searchParams.set('q', query);
      if (dataList) {
        url.searchParams.set('data_list', dataList);
      }
      return url.pathname + url.search;
    }

    function groupOf(item) {
      var path = item.url ? samePath(item.url) : '';
      return path && navigation.groups.has(path) ? navigation.groups.get(path) : '';
    }

    function showResults(query, data) {
      setBusy(false);
      clearResults();
      if (data.items.length === 0) {
        summary.textContent = fill(text('none'), { terms: query });
        return;
      }

      var count = Math.max(data.count, data.items.length);
      var countText;
      try {
        countText = new Intl.NumberFormat(pageLanguage()).format(count);
      } catch (error) {
        countText = String(count);
      }
      summary.textContent = fill(text(count === 1 ? 'one' : 'many'), { count: countText, terms: query });

      var buckets = new Map();
      data.items.forEach(function (item) {
        var group = groupOf(item);
        if (!buckets.has(group)) {
          buckets.set(group, []);
        }
        buckets.get(group).push(item);
      });
      var groupOrder = navigation.order.filter(function (group) { return buckets.has(group); });
      if (buckets.has('')) {
        groupOrder.push('');
      }

      var pattern = termPattern(query);
      var optionIndex = 0;
      groupOrder.forEach(function (group, groupIndex) {
        var wrapper = document.createElement('div');
        wrapper.className = 'atlas-search__group';
        wrapper.setAttribute('role', 'group');
        var heading = document.createElement('p');
        heading.className = 'atlas-search__group-label';
        heading.id = 'atlas-search-group-' + groupIndex;
        heading.textContent = group || text('other');
        wrapper.setAttribute('aria-labelledby', heading.id);
        wrapper.appendChild(heading);

        buckets.get(group).forEach(function (item) {
          var option = document.createElement(item.url ? 'a' : 'div');
          option.className = 'atlas-search__option';
          option.setAttribute('role', 'option');
          option.id = 'atlas-search-option-' + optionIndex;
          optionIndex += 1;
          if (item.url) {
            option.href = item.url;
            option.setAttribute('aria-selected', 'false');
            options.push(option);
          } else {
            option.setAttribute('aria-disabled', 'true');
            option.classList.add('is-static');
          }
          var title = document.createElement('span');
          title.className = 'atlas-search__option-title';
          title.appendChild(marked(item.title, pattern));
          option.appendChild(title);
          if (item.description) {
            var description = document.createElement('span');
            description.className = 'atlas-search__option-text';
            description.appendChild(marked(item.description, pattern));
            option.appendChild(description);
          }
          wrapper.appendChild(option);
        });
        results.appendChild(wrapper);
      });

      results.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (more && moreLink && count > data.items.length) {
        moreLink.setAttribute('href', fullResultsUrl(query));
        more.hidden = false;
      }
      setActive(options.length > 0 ? 0 : -1, false);
    }

    function setActive(index, scroll) {
      options.forEach(function (option, position) {
        var selected = position === index;
        option.classList.toggle('is-active', selected);
        option.setAttribute('aria-selected', selected ? 'true' : 'false');
      });
      activeIndex = index;
      if (index >= 0 && options[index]) {
        input.setAttribute('aria-activedescendant', options[index].id);
        if (scroll !== false && options[index].scrollIntoView) {
          options[index].scrollIntoView({ block: 'nearest' });
        }
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    }

    function move(delta, focusOption) {
      if (options.length === 0) {
        return;
      }
      var next = activeIndex < 0
        ? (delta > 0 ? 0 : options.length - 1)
        : (activeIndex + delta + options.length) % options.length;
      setActive(next);
      if (focusOption) {
        options[next].focus();
      }
    }

    /* ---- Fetching ---- */

    function requestUrl(query, withSection) {
      var url = new URL(searchPath, window.location.href);
      url.searchParams.set('q', query);
      if (dataList) {
        url.searchParams.set('data_list', dataList);
      }
      if (withSection) {
        url.searchParams.set('section_id', sectionId);
      }
      return url.toString();
    }

    /* Reads the results section's marked elements; null when the answer holds no results root. */
    function parse(html) {
      var documentFragment = new DOMParser().parseFromString(html, 'text/html');
      var root = documentFragment.querySelector('[data-atlas-search-root]');
      if (!root) {
        return null;
      }
      var items = Array.prototype.map.call(root.querySelectorAll('[data-atlas-search-result]'), function (element) {
        var title = element.querySelector('[data-atlas-search-title]');
        var description = element.querySelector('[data-atlas-search-description]');
        var href = title ? title.getAttribute('href') : null;
        return {
          title: title ? title.textContent.trim() : '',
          url: href ? sameOriginHref(href) : '',
          description: description ? description.textContent.trim() : ''
        };
      }).filter(function (item) {
        return item.title !== '';
      });
      return { count: parseInt(root.getAttribute('data-count'), 10) || 0, items: items };
    }

    function remember(query, data) {
      if (cache.size >= CACHE_LIMIT) {
        cache.delete(cache.keys().next().value);
      }
      cache.set(query, data);
    }

    function run(query) {
      abort();
      if (navigator.onLine === false) {
        showState('offline', query);
        return;
      }
      var request = new AbortController();
      controller = request;
      var withSection = useSection;
      fetch(requestUrl(query, withSection), {
        signal: request.signal,
        credentials: 'same-origin',
        headers: { Accept: 'text/html' }
      }).then(function (response) {
        if (!response.ok) {
          throw new Error('Search answered ' + response.status);
        }
        return response.text();
      }).then(function (html) {
        if (request.signal.aborted) {
          return;
        }
        var data = parse(html);
        if (!data && withSection) {
          /* The section answered nothing usable: read the whole search page from now on. */
          useSection = false;
          run(query);
          return;
        }
        if (!data) {
          throw new Error('The search page holds no results');
        }
        controller = null;
        remember(query, data);
        if (active && input.value.trim() === query) {
          showResults(query, data);
        }
      }).catch(function (error) {
        if (error && error.name === 'AbortError') {
          return;
        }
        if (controller === request) {
          controller = null;
        }
        if (active && input.value.trim() === query) {
          showState(navigator.onLine === false ? 'offline' : 'error', query);
        }
      });
    }

    function schedule() {
      abort();
      var query = input.value.trim();
      if (clearButton) {
        clearButton.hidden = input.value === '';
      }
      if (query === '') {
        showState('empty');
        return;
      }
      if (query.length < MIN_LENGTH) {
        showState('short', query);
        return;
      }
      if (cache.has(query)) {
        showResults(query, cache.get(query));
        return;
      }
      showLoading();
      timer = window.setTimeout(function () { run(query); }, DEBOUNCE_MS);
    }

    /* ---- Open and close ---- */

    function open(trigger) {
      if (active) {
        return;
      }
      active = true;
      opener = trigger || document.activeElement;
      if (navigation === null) {
        navigation = readNavigation();
      }
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute('open', '');
      }
      atlas.lockScroll();
      releaseFocus = atlas.trapFocus(dialog);
      setTriggersExpanded(true);
      document.addEventListener('keydown', onKeydownCapture, true);
      input.focus({ preventScroll: true });
      input.select();
    }

    function teardown(returnFocus) {
      if (!active) {
        return;
      }
      active = false;
      abort();
      setBusy(false);
      atlas.unlockScroll();
      if (releaseFocus) {
        releaseFocus();
        releaseFocus = null;
      }
      setTriggersExpanded(false);
      document.removeEventListener('keydown', onKeydownCapture, true);
      if (returnFocus !== false && opener && document.contains(opener) && typeof opener.focus === 'function') {
        opener.focus({ preventScroll: true });
      }
      opener = null;
    }

    function close(returnFocus) {
      if (!active) {
        return;
      }
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
      teardown(returnFocus);
    }

    /* ---- Events ---- */

    function onSearchOpen(event) {
      event.preventDefault();
      if (active) {
        close();
      } else {
        open(event.detail && event.detail.opener);
      }
    }

    function onKeydownCapture(event) {
      // A key that confirms or cancels an IME composition (keyCode 229 in older engines) belongs to the composition.
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      var fromInput = event.target === input;
      var fromOption = options.indexOf(event.target) !== -1;
      if (!fromInput && !fromOption) {
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        move(event.key === 'ArrowDown' ? 1 : -1, fromOption);
      } else if (event.key === 'Enter' && fromInput && activeIndex >= 0 && options[activeIndex]) {
        event.preventDefault();
        var href = options[activeIndex].getAttribute('href');
        if (event.metaKey || event.ctrlKey) {
          window.open(href, '_blank', 'noopener');
          return;
        }
        close(false);
        window.location.assign(href);
      }
    }

    function onResultsClick(event) {
      var option = event.target.closest('a.atlas-search__option');
      if (!option || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
        return;
      }
      close(false);
    }

    function onDialogClick(event) {
      if (event.target === dialog) {
        close();
      }
    }

    function onCancel(event) {
      event.preventDefault();
      close();
    }

    function onNativeClose() {
      teardown();
    }

    function onClear() {
      input.value = '';
      schedule();
      input.focus();
    }

    function onClose() {
      close();
    }

    function onAllResults() {
      close(false);
    }

    input.addEventListener('input', schedule);
    results.addEventListener('click', onResultsClick);
    // closedby="any" closes the overlay on a click outside it; where a browser does not know the attribute, so does
    // this listener (the dialog has no padding, so only a click on the backdrop targets the dialog itself).
    if (!('closedBy' in dialog)) {
      dialog.addEventListener('click', onDialogClick);
    }
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onNativeClose);
    if (clearButton) {
      clearButton.addEventListener('click', onClear);
    }
    if (closeButton) {
      closeButton.addEventListener('click', onClose);
    }
    if (moreLink) {
      moreLink.addEventListener('click', onAllResults);
    }
    document.addEventListener('atlas:searchopen', onSearchOpen);
    setTriggersExpanded(false);

    return function () {
      close(false);
      input.removeEventListener('input', schedule);
      results.removeEventListener('click', onResultsClick);
      dialog.removeEventListener('click', onDialogClick);
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onNativeClose);
      if (clearButton) {
        clearButton.removeEventListener('click', onClear);
      }
      if (closeButton) {
        closeButton.removeEventListener('click', onClose);
      }
      if (moreLink) {
        moreLink.removeEventListener('click', onAllResults);
      }
      document.removeEventListener('atlas:searchopen', onSearchOpen);
    };
  });

  /* A video link's facade (snippets/video-facade.liquid): a play button stands in for the player, so nothing loads from
     YouTube or Vimeo until the visitor presses play. The press swaps in the player the facade keeps in its template,
     asked to play, and moves focus to it, since the pressed button is gone. Delegated, so a section the editor
     re-renders is covered. */
  function playVideoFacade(button) {
    var facade = button.closest('[data-video-facade]');
    var template = facade && facade.querySelector('template[data-video-player]');
    var kept = template && template.content.firstElementChild;
    if (!kept) return;
    var player = kept.cloneNode(true);
    var address = new URL(player.getAttribute('src'));
    address.searchParams.set('autoplay', '1');
    player.setAttribute('src', address.href);
    var allow = player.getAttribute('allow') || '';
    if (!/(^|;)\s*autoplay\s*(;|$)/.test(allow)) player.setAttribute('allow', allow ? 'autoplay; ' + allow : 'autoplay');
    player.removeAttribute('loading');
    facade.replaceWith(player);
    player.focus();
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-video-play]');
    if (button) playVideoFacade(button);
  });
})();
