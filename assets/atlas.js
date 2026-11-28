/* ==========================================================================================================
   Atlas — documentation theme script
   ----------------------------------------------------------------------------------------------------------
   One file, no build step, no dependencies. Loaded with `defer` by layout/theme.liquid. The inline head script
   (snippets/head-script.liquid) has already resolved the mode, marked <html class="atlas-js"> and hidden a
   dismissed announcement before this runs.

   PUBLIC API — window.atlas
     atlas.on(selector, setup)    Register an initialiser. `setup(element)` runs ONCE per element matching
                                  `selector`: now (or on DOMContentLoaded) and inside every section the theme
                                  editor re-renders (in1s:section:load). If it returns a function, that is the
                                  element's cleanup, run on in1s:section:unload. Idempotent by construction.
     atlas.storage.get/set/remove localStorage, wrapped: storage throws in some private modes; reads answer null.
     atlas.status(message)        Announce a message in the page's polite live region ([data-atlas-status]).
     atlas.lockScroll()/unlockScroll()  Counted page scroll lock for modals (drawer, search overlay).
     atlas.trapFocus(container)   Keep Tab inside `container`; returns the function that releases it.
     atlas.focusables(container)  The visible, enabled, tabbable elements inside `container`.
     atlas.safeRelativeUrl(url)   `url` when it is a same-origin relative path, else '' (mirrors the
                                  safe-relative-url snippet).
     atlas.mode.get()/set(mode)/toggle()  The colour mode; set() stores the choice and fires atlas:modechange.
     atlas.openSearch(opener)     Fire the cancelable `atlas:searchopen` event (detail: { opener }); the search
                                  overlay listens for it and calls preventDefault(). Unanswered, it goes to the
                                  search page (<body data-atlas-search-url>).
     atlas.isMac                  Whether shortcut hints should read ⌘ rather than Ctrl.

   EVENTS (on document)
     atlas:modechange  detail { mode: 'light' | 'dark' }   after the mode changes (toggle or device change)
     atlas:searchopen  detail { opener }, cancelable        a search trigger or Cmd/Ctrl+K asked for search

   DATA ATTRIBUTES this file reads
     [data-atlas-mode-toggle]          button; data-label-to-light / data-label-to-dark give its two names
     [data-atlas-announcement="msg"]   the announcement; [data-atlas-announcement-dismiss] its dismiss button
     [data-atlas-drawer]               the drawer (id); [data-atlas-drawer-open][aria-controls=id] opens it,
                                       [data-atlas-drawer-close] inside it closes it
     [data-atlas-search-open]          a search trigger
     [data-atlas-shortcut]             a ⌘K hint, rewritten as Ctrl K off Apple platforms
     [data-atlas-status]               the polite live region (layout)

   EXTENDING: add a module at the end as `atlas.on('[data-atlas-thing]', function (element) { …; return cleanup; })`
   under a `--- Name ---` heading comment. Never bind document-level listeners at load for one element: bind them
   in setup and remove them in the returned cleanup, so a section re-rendered by the editor does not leak them.
   ========================================================================================================== */
(function () {
  'use strict';

  if (window.atlas && window.atlas.on) {
    return;
  }

  var root = document.documentElement;

  /* ------------------------------------------------------------------------------------------------------
     Init registry
     ------------------------------------------------------------------------------------------------------ */
  var registry = [];

  function eachMatch(scope, selector, callback) {
    if (scope.nodeType !== 1 && scope !== document) {
      return;
    }
    if (scope.matches && scope.matches(selector)) {
      callback(scope);
    }
    Array.prototype.forEach.call(scope.querySelectorAll(selector), callback);
  }

  function runEntry(entry, scope) {
    eachMatch(scope, entry.selector, function (element) {
      if (entry.active.has(element)) {
        return;
      }
      var cleanup = null;
      try {
        cleanup = entry.setup(element);
      } catch (error) {
        if (window.console) {
          window.console.error('[atlas] setup failed for ' + entry.selector, error);
        }
      }
      entry.active.set(element, typeof cleanup === 'function' ? cleanup : null);
    });
  }

  function on(selector, setup) {
    var entry = { selector: selector, setup: setup, active: new WeakMap() };
    registry.push(entry);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { runEntry(entry, document); });
    } else {
      runEntry(entry, document);
    }
  }

  function onSectionLoad(event) {
    registry.forEach(function (entry) { runEntry(entry, event.target); });
  }

  function onSectionUnload(event) {
    registry.forEach(function (entry) {
      eachMatch(event.target, entry.selector, function (element) {
        if (!entry.active.has(element)) {
          return;
        }
        var cleanup = entry.active.get(element);
        entry.active.delete(element);
        if (cleanup) {
          cleanup();
        }
      });
    });
  }

  /* The editor fires each event twice (in1s: and shopify:); the registry's per-element bookkeeping makes the
     second a no-op, so listening to both keeps theme code that dispatches either one working. */
  ['in1s', 'shopify'].forEach(function (prefix) {
    document.addEventListener(prefix + ':section:load', onSectionLoad);
    document.addEventListener(prefix + ':section:unload', onSectionUnload);
  });

  /* ------------------------------------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------------------------------------ */
  var storage = {
    get: function (key) {
      try { return window.localStorage.getItem(key); } catch (error) { return null; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, value); return true; } catch (error) { return false; }
    },
    remove: function (key) {
      try { window.localStorage.removeItem(key); return true; } catch (error) { return false; }
    }
  };

  var statusTimer = null;

  function status(message) {
    var region = document.querySelector('[data-atlas-status]');
    if (!region) {
      return;
    }
    region.textContent = '';
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(function () { region.textContent = message; }, 60);
  }

  var lockCount = 0;

  function lockScroll() {
    lockCount += 1;
    if (lockCount === 1) {
      var scrollbar = window.innerWidth - root.clientWidth;
      if (scrollbar > 0) {
        root.style.paddingInlineEnd = scrollbar + 'px';
      }
      root.classList.add('atlas-scroll-locked');
    }
  }

  function unlockScroll() {
    if (lockCount === 0) {
      return;
    }
    lockCount -= 1;
    if (lockCount === 0) {
      root.classList.remove('atlas-scroll-locked');
      root.style.paddingInlineEnd = '';
    }
  }

  var FOCUSABLE = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

  function focusables(container) {
    return Array.prototype.filter.call(container.querySelectorAll(FOCUSABLE), function (element) {
      if (element.closest('[hidden], [inert]')) {
        return false;
      }
      if (element.tagName !== 'SUMMARY' && element.closest('details:not([open])') && !element.closest('details:not([open]) > summary')) {
        return false;
      }
      return element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== 'hidden';
    });
  }

  function trapFocus(container) {
    function onKeydown(event) {
      if (event.key !== 'Tab') {
        return;
      }
      var items = focusables(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onFocusin(event) {
      if (!container.contains(event.target)) {
        var items = focusables(container);
        (items[0] || container).focus();
      }
    }

    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener('focusin', onFocusin);

    return function release() {
      document.removeEventListener('keydown', onKeydown, true);
      document.removeEventListener('focusin', onFocusin);
    };
  }

  function safeRelativeUrl(url) {
    if (typeof url !== 'string' || url.charAt(0) !== '/') {
      return '';
    }
    var second = url.charAt(1);
    if (second === '/' || second === '\\' || second === '\t' || second === '\n' || second === '\r') {
      return '';
    }
    return url;
  }

  var isMac = /Mac|iPhone|iPad|iPod/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');

  /* ------------------------------------------------------------------------------------------------------
     Mode (light / dark). The resolution and the painting live in the head script (window.atlasMode); this
     stores the visitor's choice and tells listeners.
     ------------------------------------------------------------------------------------------------------ */
  var mode = {
    get: function () {
      return root.getAttribute('data-mode') === 'dark' ? 'dark' : 'light';
    },
    set: function (next) {
      var value = next === 'dark' ? 'dark' : 'light';
      storage.set('atlas-mode', value);
      if (window.atlasMode && window.atlasMode.apply) {
        window.atlasMode.apply(value);
      } else {
        root.setAttribute('data-mode', value);
      }
      document.dispatchEvent(new CustomEvent('atlas:modechange', { detail: { mode: value } }));
    },
    toggle: function () {
      mode.set(mode.get() === 'dark' ? 'light' : 'dark');
    }
  };

  /* ------------------------------------------------------------------------------------------------------
     Search entry point: the overlay answers `atlas:searchopen`; unanswered, the search page opens.
     ------------------------------------------------------------------------------------------------------ */
  function openSearch(opener) {
    var event = new CustomEvent('atlas:searchopen', { cancelable: true, detail: { opener: opener || null } });
    if (document.dispatchEvent(event)) {
      var url = safeRelativeUrl(document.body.getAttribute('data-atlas-search-url') || '');
      if (url) {
        window.location.assign(url);
      }
    }
  }

  window.atlas = {
    version: '1.0.0',
    on: on,
    storage: storage,
    status: status,
    lockScroll: lockScroll,
    unlockScroll: unlockScroll,
    trapFocus: trapFocus,
    focusables: focusables,
    safeRelativeUrl: safeRelativeUrl,
    mode: mode,
    openSearch: openSearch,
    isMac: isMac
  };

  /* ------------------------------------------------------------------------------------------------------
     Modules
     ------------------------------------------------------------------------------------------------------ */

  /* --- Mode toggle: its name says what it switches to --- */
  on('[data-atlas-mode-toggle]', function (button) {
    function sync() {
      var label = mode.get() === 'dark' ? button.getAttribute('data-label-to-light') : button.getAttribute('data-label-to-dark');
      if (label) {
        button.setAttribute('aria-label', label);
      }
    }

    function onClick() {
      mode.toggle();
    }

    sync();
    button.addEventListener('click', onClick);
    document.addEventListener('atlas:modechange', sync);

    return function () {
      button.removeEventListener('click', onClick);
      document.removeEventListener('atlas:modechange', sync);
    };
  });

  /* --- Language switcher: a choice applies when it is made. The one change it ignores is the one some browsers fire
     while the list is CLOSED and the visitor arrows through it (that change arrives with the key press itself), so
     arrowing never reloads the page (WCAG 3.2.2); Enter then applies the shown language. A choice from the open list
     (pointer, or Enter in the native menu, which sends no key to the page) applies at once. Leaving the control
     without applying puts back the page's language, so it never shows one the page is not in. --- */
  on('[data-atlas-language]', function (select) {
    var current = select.value;
    var navigationKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'];
    var keyedAt = -1;

    function apply() {
      if (select.value !== current && select.form) {
        select.form.submit();
      }
    }

    function onKeydown(event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        apply();
      } else if (navigationKeys.indexOf(event.key) >= 0 || event.key.length === 1) {
        keyedAt = event.timeStamp;
      }
    }

    function onChange(event) {
      var fromClosedList = keyedAt >= 0 && event.timeStamp - keyedAt < 100;
      keyedAt = -1;
      if (!fromClosedList) {
        apply();
      }
    }

    function onBlur() {
      if (select.value !== current) {
        select.value = current;
      }
    }

    select.addEventListener('keydown', onKeydown);
    select.addEventListener('change', onChange);
    select.addEventListener('blur', onBlur);

    return function () {
      select.removeEventListener('keydown', onKeydown);
      select.removeEventListener('change', onChange);
      select.removeEventListener('blur', onBlur);
    };
  });

  /* --- Announcement dismiss: stores the message, so the same message stays hidden and a new one shows --- */
  on('[data-atlas-announcement-dismiss]', function (button) {
    function onClick() {
      var bar = button.closest('[data-atlas-announcement]');
      if (!bar) {
        return;
      }
      storage.set('atlas-announcement', bar.getAttribute('data-atlas-announcement') || '');
      bar.hidden = true;
      var target = document.querySelector('.atlas-brand') || document.getElementById('main-content');
      if (target) {
        target.focus({ preventScroll: true });
      }
    }

    button.addEventListener('click', onClick);
    return function () {
      button.removeEventListener('click', onClick);
    };
  });

  /* --- Drawer: a modal panel with focus moved in and trapped,
     Escape, the scrim and the close button closing it, the page scroll locked, focus returned to the opener,
     closed on a link (the next page starts closed), when search opens and when the window grows past the drawer
     breakpoint. --- */
  on('[data-atlas-drawer]', function (drawer) {
    var panel = drawer.querySelector('[role="dialog"]') || drawer;
    var desktop = window.matchMedia('(min-width: 1024px)');
    var opener = null;
    var release = null;

    function openers() {
      return document.querySelectorAll('[data-atlas-drawer-open][aria-controls="' + drawer.id + '"]');
    }

    function setExpanded(expanded) {
      Array.prototype.forEach.call(openers(), function (button) {
        button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      });
    }

    function isOpen() {
      return drawer.classList.contains('is-open');
    }

    function open(trigger) {
      if (isOpen()) {
        return;
      }
      opener = trigger || document.activeElement;
      drawer.classList.add('is-open');
      setExpanded(true);
      lockScroll();
      release = trapFocus(panel);
      var current = panel.querySelector('[aria-current="page"]');
      if (current && current.scrollIntoView) {
        current.scrollIntoView({ block: 'nearest' });
      }
      var items = focusables(panel);
      (current && items.indexOf(current) !== -1 ? current : (items[0] || panel)).focus({ preventScroll: true });
    }

    function close(returnFocus) {
      if (!isOpen()) {
        return;
      }
      drawer.classList.remove('is-open');
      setExpanded(false);
      unlockScroll();
      if (release) {
        release();
        release = null;
      }
      if (returnFocus !== false && opener && document.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
      opener = null;
    }

    function onDocumentClick(event) {
      var trigger = event.target.closest('[data-atlas-drawer-open]');
      if (trigger && trigger.getAttribute('aria-controls') === drawer.id) {
        event.preventDefault();
        if (isOpen()) {
          close();
        } else {
          open(trigger);
        }
      }
    }

    function onDrawerClick(event) {
      if (event.target.closest('[data-atlas-drawer-close]')) {
        event.preventDefault();
        close();
        return;
      }
      var link = event.target.closest('a[href]');
      if (link && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && link.target !== '_blank') {
        close(false);
      }
    }

    function onKeydown(event) {
      if (event.key === 'Escape' && isOpen()) {
        event.preventDefault();
        close();
      }
    }

    function onBreakpoint(event) {
      if (event.matches) {
        close(false);
      }
    }

    /* Search opening over the drawer closes it, so its focus trap does not fight the overlay's. Focus is not
       returned (the overlay takes it), and a search asked for from inside the drawer hands the overlay the
       drawer's own opener to return to, since the drawer is gone when the overlay closes. Capture phase, so this
       runs before the overlay reads `detail.opener`, whatever order the two listeners were bound in. */
    function onSearchOpen(event) {
      if (!isOpen()) {
        return;
      }
      var detail = event.detail;
      if (detail && (!detail.opener || drawer.contains(detail.opener)) && opener && document.contains(opener)) {
        detail.opener = opener;
      }
      close(false);
    }

    document.addEventListener('click', onDocumentClick);
    drawer.addEventListener('click', onDrawerClick);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('atlas:searchopen', onSearchOpen, true);
    if (desktop.addEventListener) {
      desktop.addEventListener('change', onBreakpoint);
    } else if (desktop.addListener) {
      desktop.addListener(onBreakpoint);
    }

    return function () {
      close(false);
      document.removeEventListener('click', onDocumentClick);
      drawer.removeEventListener('click', onDrawerClick);
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('atlas:searchopen', onSearchOpen, true);
      if (desktop.removeEventListener) {
        desktop.removeEventListener('change', onBreakpoint);
      } else if (desktop.removeListener) {
        desktop.removeListener(onBreakpoint);
      }
    };
  });

  /* --- Search triggers: any [data-atlas-search-open] asks for search --- */
  on('[data-atlas-search-open]', function (trigger) {
    function onClick(event) {
      event.preventDefault();
      openSearch(trigger);
    }

    trigger.addEventListener('click', onClick);
    return function () {
      trigger.removeEventListener('click', onClick);
    };
  });

  /* Cmd/Ctrl+K anywhere opens search, when the page offers a search trigger. Bound once: it belongs to the
     page, not to an element. */
  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) {
      return;
    }
    if ((event.key || '').toLowerCase() !== 'k' || !document.querySelector('[data-atlas-search-open]')) {
      return;
    }
    event.preventDefault();
    openSearch(document.activeElement);
  });

  /* --- Shortcut hints: ⌘K on Apple platforms, Ctrl K elsewhere --- */
  on('[data-atlas-shortcut]', function (hint) {
    if (!isMac) {
      hint.textContent = 'Ctrl K';
    }
  });

  /* --- Print: closed disclosures print open, and are closed again afterwards --- */
  window.addEventListener('beforeprint', function () {
    Array.prototype.forEach.call(document.querySelectorAll('details:not([open])'), function (details) {
      details.setAttribute('data-atlas-print-opened', '');
      details.open = true;
    });
  });

  window.addEventListener('afterprint', function () {
    Array.prototype.forEach.call(document.querySelectorAll('details[data-atlas-print-opened]'), function (details) {
      details.removeAttribute('data-atlas-print-opened');
      details.open = false;
    });
  });

  /* --- Form errors: a refused {% form %} POST renders the page again with that form's error summary in it;
     focus moves to the summary, so a keyboard or screen-reader visitor starts at the errors (WCAG 3.3.1). The
     summary has tabindex="-1", so it takes focus without joining the tab order. A {% form %} posts to its own id
     (`#form_<handle>_<section>`), so with several forms showing errors the submitted one's summary wins, else the
     first. --- */
  function submittedForm() {
    try {
      return document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch (error) {
      return null;
    }
  }

  var formWithErrors = submittedForm();
  var formErrorSummary = (formWithErrors && formWithErrors.querySelector('[data-form-error-summary]'))
    || document.querySelector('[data-form-error-summary]');
  if (formErrorSummary) {
    var focusFormErrorSummary = function () {
      var active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        formErrorSummary.focus();
      }
    };
    focusFormErrorSummary();
    /* The browser scrolls to the page's fragment (the submitted form) after this deferred script has run, and moves
       focus to the page as it does (Chromium, measured): focus again once it has, and at load, while the visitor has
       focused nothing else. */
    document.addEventListener('DOMContentLoaded', function () { setTimeout(focusFormErrorSummary, 0); });
    window.addEventListener('load', focusFormErrorSummary);
  }
})();
