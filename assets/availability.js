// The places left on a form (snippets/places.liquid), kept up to date as the visitor chooses. It only adds to a form that
// works without it: the date input stays, with a strip of days under it, and full options are marked and disabled, or only
// marked when the form keeps a waiting list. The server decides at submit, so whenever the places cannot be read every mark
// goes and everything can be chosen again.
//
// A time that offers the website's hours becomes a list of the times of the chosen day. The time input the page prints is
// what a visitor without this script types in, and it comes back whenever the times cannot be read.
//
// The same file in every theme that shows free places. snippets/places.liquid loads it once for each such form, so it sets
// itself up once and only looks for new forms when it runs again.
(() => {
  if (window.in1sPlaces) {
    window.in1sPlaces(document);
    return;
  }

  const DAYS_SHOWN = 14;
  const ASK_AGAIN_AFTER = 60000;

  // The day it is in `zone`, as YYYY-MM-DD. In a zone this browser does not know, the earliest it can be anywhere: turning the
  // pages from there may show a day twice, and never skips one.
  function dayIn(zone, moment) {
    try {
      return new Intl.DateTimeFormat('sv', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
    } catch {
      return new Date(moment - 12 * 3600000).toISOString().slice(0, 10);
    }
  }

  function daysAfter(date, count) {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + count);
    return day.toISOString().slice(0, 10);
  }

  function setUpPlaces(root) {
    const form = root.closest('form');
    if (!form || root.placesTearDown) return;

    const fields = JSON.parse(root.dataset.fields).filter(Boolean);
    const strip = root.querySelector('[data-places-days]');
    const list = root.querySelector('[data-places-list]');
    const earlier = root.querySelector('[data-places-earlier]');
    const later = root.querySelector('[data-places-later]');
    const status = root.querySelector('[data-places-status]');
    const waits = root.hasAttribute('data-waits');
    const empty = root.querySelector('[data-places-empty]');
    // A reference field lists its entries like a dropdown (a timetable's sessions), but for the fields a time from opening
    // hours depends on (the person, what is booked): the hours decide those, and the server counts no places for them.
    const isList = (field) => field.type === 'select' || field.type === 'radio' || Boolean(field.hours)
      || (field.type === 'entity_reference' && !(scheduled && [scheduled.hours.entry_field, scheduled.hours.length_field].includes(field.id)));
    const controlsOf = (field) => Array.from(form.elements).filter((control) => control.name === field.name);
    /**
     * The time that offers the website's hours, with the date and the person or place its times depend on, and what is booked
     * where that says how long it takes.
     */
    const scheduled = fields.find((field) => field.hours);
    const date = fields.find((field) => (scheduled ? field.id === scheduled.hours.date_field : field.type === 'date'));
    const person = scheduled && fields.find((field) => field.id === scheduled.hours.entry_field);
    const service = scheduled && fields.find((field) => field.id === scheduled.hours.length_field);
    const dateInput = date && controlsOf(date)[0];

    let today = null;
    let shownFrom = null;
    /** The last day the website's hours can be booked on, null when there is none; undefined where days have no end. */
    let lastDay;
    let page = null;
    let request = null;
    let pending = '';
    let askedAt = 0;
    /** The address each field was last answered for. */
    const answered = new Map();

    /** The time the visitor wants, whichever control holds it, and the ones offered for what is chosen. */
    let wanted = scheduled ? controlsOf(scheduled)[0].value : '';
    let offered = [];
    /** What the times were first asked for: a refused submit's time stays on the page for that day, offered or not. */
    let firstAddress;
    let isTelling = false;
    const timeControls = {};

    // What a field answers: its value, null when its conditions hide it (it is sent without an answer), '' when not chosen.
    // A control this script disabled is no sign of a hidden field: its marker says so.
    function answerOf(field) {
      const controls = controlsOf(field);
      if (controls.every((control) => control.disabled && !control.hasAttribute('data-places-disabled')) || isHidden(controls[0])) return null;
      // A time that is not offered is refused beside any other question.
      if (field === scheduled) return offered.includes(controls[0].value) ? controls[0].value : '';
      if (field.type !== 'radio') return controls[0].value;
      const chosen = controls.find((control) => control.checked);
      return chosen ? chosen.value : '';
    }

    function isHidden(control) {
      const wrapper = control && control.closest('[data-conditions]');
      return Boolean(wrapper && wrapper.style.display === 'none');
    }

    // Whether `other` must be chosen before `field` can be asked about. The times of the hours and their days are listed
    // without the rest of the limit.
    function isNeeded(other, field) {
      return scheduled && (field === scheduled || field === date) ? other === date || other === person || other === service : !other.unlimited;
    }

    // The address that asks about `field`, or null while another field is not chosen; `open` may stay unanswered.
    function addressFor(field, open) {
      const query = new URLSearchParams({ field: field.id });
      for (const other of fields) {
        if (other === field) continue;
        const answer = answerOf(other);
        if (other === open && answer !== null) continue;
        // No person or place is an answer too, where the form takes none: the hours are then everyone's.
        if (answer === '' && !(other === person && other !== service && other.optional)) {
          if (isNeeded(other, field)) return null;
          continue;
        }
        query.set(`values[${other.id}]`, answer ?? '');
      }
      // The theme editor's preview gives an address that has parameters already.
      return `${root.dataset.url}${root.dataset.url.includes('?') ? '&' : '?'}${query}`;
    }

    function questions(again) {
      const found = [];
      if (scheduled) {
        const address = addressFor(scheduled);
        firstAddress ??= address ?? '';
        if (again || answered.get(scheduled) !== address) offered = [];
      }
      for (const field of fields.filter(isList)) {
        const address = answerOf(field) === null ? null : addressFor(field);
        if (address) found.push({ field, address });
        else {
          if (field === scheduled && answerOf(field) !== null) offer([], answerOf(date) === '' && !(service && answerOf(service) === '') ? root.dataset.dayFirst : root.dataset.othersFirst);
          mark(field, null);
          if (answered.delete(field)) status.textContent = '';
        }
      }
      const days = dateInput && answerOf(date) !== null ? addressFor(date, scheduled ?? fields.find(isList)) : null;
      if (days) found.push({ field: date, address: `${days}&days=${DAYS_SHOWN}${page ? `&from=${page}` : ''}` });
      else {
        strip.hidden = true;
        answered.delete(date);
      }
      return found;
    }

    // Whoever does not do what is chosen cannot be chosen for it, and whoever does nothing never can. The server refuses them
    // too, and lists no times for them.
    function closePeople() {
      const control = person && service && person.offers ? controlsOf(person)[0] : null;
      if (!control || control.tagName !== 'SELECT') return;
      const wantedService = answerOf(service);
      for (const option of Array.from(control.options)) {
        if (option.value === '' || option.value === 'any') continue;
        const does = person.offers[option.value] ?? [];
        const isClosed = does.length === 0 || (Boolean(wantedService) && !does.includes(Number(wantedService)));
        if (isClosed && option.selected) {
          control.value = '';
          tell(control);
        }
        option.disabled = isClosed;
      }
    }

    // Asks what the visitor's last change made unknown. A newer choice ends an older request, and its late answer is dropped.
    async function refresh(again = false) {
      closePeople();
      const asked = questions(again).filter(({ field, address }) => again || answered.get(field) !== address);
      const key = asked.map((question) => question.address).join(' ');
      if (request && key === pending) return;

      if (request) request.abort();
      request = null;
      pending = key;
      setBusy(asked.map((question) => question.field));
      if (asked.length === 0) return;

      const mine = new AbortController();
      request = mine;

      try {
        const answers = await Promise.all(asked.map(async ({ address }) => {
          const response = await fetch(address, { signal: mine.signal, headers: { Accept: 'application/json' } });
          if (!response.ok) throw new Error(String(response.status));
          const body = await response.json();
          const { options, timezone } = body;
          if ('last_day' in body) lastDay = body.last_day;
          // Today as the website has it: the first day with a time may be a later one.
          if (timezone) today ??= dayIn(timezone.id, Date.parse(response.headers.get('Date')) || Date.now());
          return options;
        }));
        if (request !== mine) return;
        request = null;
        askedAt = Date.now();
        setBusy([]);
        asked.forEach(({ field, address }) => answered.set(field, address));
        show(asked, answers);
        // What waited for the times.
        if (asked.some(({ field }) => field === scheduled)) refresh();
      } catch {
        if (request !== mine) return;
        request = null;
        setBusy([]);
        answered.clear();
        fields.filter(isList).forEach((field) => mark(field, null));
        if (scheduled) {
          offered = [];
          typeTime();
        }
        strip.hidden = true;
        status.textContent = '';
      }
    }

    function setBusy(busy) {
      for (const field of fields.filter(isList)) {
        const first = controlsOf(field)[0];
        const element = field.type === 'radio' ? first && first.closest('[role="radiogroup"]') : first;
        if (element && busy.includes(field)) element.setAttribute('aria-busy', 'true');
        else if (element) element.removeAttribute('aria-busy');
      }
    }

    function show(asked, answers) {
      let said = status.textContent;
      let cleared = null;
      let isGone = false;

      asked.forEach(({ field }, index) => {
        if (field === date) {
          drawDays(answers[index]);
          return;
        }
        const free = answers[index].filter((option) => !option.full).length;
        said = free ? root.dataset.available.replace('[count]', free) : root.dataset.none;
        if (field === scheduled) {
          isGone = offer(answers[index], root.dataset.choose);
          if (answers[index].length === 0) said = root.dataset.noTimes;
          // Listed and not counted, which is not the same as free.
          else if (answers[index].some((option) => option.full === null)) said = root.dataset.times.replace('[count]', answers[index].length);
        }
        cleared = mark(field, answers[index]) || cleared;
      });

      status.textContent = cleared ? root.dataset.cleared : said;
      if (isGone) status.textContent = root.dataset.notOffered;
      // Told as if the visitor had changed it: the form's conditions follow, and so does the next question.
      if (cleared) cleared.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // The control of the time as a SELECT or an INPUT, put in the other's place when that is the one on the page.
    function timeControl(tagName) {
      const control = controlsOf(scheduled)[0];
      if (control.tagName === tagName) return control;

      timeControls[control.tagName] = control;
      const other = timeControls[tagName] ?? document.createElement(tagName);
      if (tagName === 'INPUT') other.type = 'time';
      other.className = tagName === 'INPUT' ? 'form-field__input' : 'form-field__select';
      for (const name of ['id', 'name', 'aria-invalid', 'aria-describedby', 'data-condition-disabled']) {
        if (control.hasAttribute(name)) other.setAttribute(name, control.getAttribute(name));
        else other.removeAttribute(name);
      }
      other.required = control.required;
      other.disabled = control.disabled;
      const hasFocus = document.activeElement === control;
      control.replaceWith(other);
      // Off the page, and for a theme's own checks too: one that kept hold of it would ask for an answer nobody can give.
      control.disabled = true;
      if (hasFocus) other.focus();
      return other;
    }

    // The plain input, with the time the visitor wants in it.
    function typeTime() {
      const before = controlsOf(scheduled)[0].value;
      const input = timeControl('INPUT');
      input.value = wanted;
      if (input.value !== before) tell(input);
    }

    // Lists `options` as the times to choose from, under the words `first`, with the one the visitor wants chosen when it is
    // among them. Answers whether it is not.
    function offer(options, first) {
      const before = controlsOf(scheduled)[0].value;
      const select = timeControl('SELECT');
      const add = (value, label, isOffered) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        if (isOffered) option.setAttribute('data-places-label', label);
        return option;
      };
      offered = options.map((option) => option.value);
      const address = addressFor(scheduled);
      const isGone = address !== null && wanted !== '' && !offered.includes(wanted);
      const isKept = isGone && address === firstAddress && wanted === String(scheduled.kept ?? '');

      select.replaceChildren(add('', first), ...options.map((option) => add(option.value, option.label, true)), ...(isKept ? [add(wanted, wanted)] : []));
      select.value = isKept || offered.includes(wanted) ? wanted : '';
      if (isGone && !isKept) wanted = '';
      if (select.value !== before) tell(select);
      return isGone;
    }

    // The form's conditions follow a time this script changed. Not a choice of the visitor's, so it is not the one they want.
    function tell(control) {
      isTelling = true;
      control.dispatchEvent(new Event('change', { bubbles: true }));
      isTelling = false;
    }

    // Marks a list's options, or takes every mark off when `options` is null. Answers the control whose choice it took back.
    function mark(field, options) {
      const isSelect = field.type !== 'radio';
      const controls = controlsOf(field);
      let cleared = null;

      for (const choice of isSelect ? Array.from(controls[0]?.options ?? []) : controls) {
        const label = isSelect ? choice : choice.parentElement.querySelector('[data-places-label]');
        if (!label || !label.hasAttribute('data-places-label')) continue;

        const places = options && options.find((option) => valueOf(option.value) === choice.value);
        const isFull = Boolean(places && places.full);
        let note = '';
        if (isFull) note = ` (${root.dataset.full})`;
        else if (places && places.remaining !== null) note = ` (${root.dataset.left.replace('[count]', places.remaining)})`;
        label.textContent = label.getAttribute('data-places-label') + note;

        const isClosed = isFull && !waits;
        if (isClosed && (isSelect ? choice.selected : choice.checked)) {
          if (isSelect) controls[0].value = '';
          else choice.checked = false;
          cleared = isSelect ? controls[0] : choice;
        }
        setDisabled(choice, isClosed);
      }
      return cleared;
    }

    // A value as its control holds it: the page prints `true` and a number as text.
    const valueOf = (value) => String(value);

    // Only what this script, or the page for it, disabled. One a hidden field holds is handed to the condition script, which
    // enables it with the field.
    function setDisabled(choice, isClosed) {
      if (isClosed) {
        choice.removeAttribute('data-condition-disabled');
        choice.setAttribute('data-places-disabled', '');
        choice.disabled = true;
      } else if (choice.hasAttribute('data-places-disabled')) {
        choice.removeAttribute('data-places-disabled');
        choice.disabled = choice.tagName === 'INPUT' && isHidden(choice);
        if (choice.disabled) choice.setAttribute('data-condition-disabled', '');
      }
    }

    function drawDays(days) {
      today ??= days[0].value;
      shownFrom = page ?? today;
      const isLastPage = lastDay !== undefined && (lastDay === null || daysAfter(shownFrom, DAYS_SHOWN) > lastDay);
      if (isLastPage) empty.textContent = days.length === 0 ? root.dataset.noMoreDays : root.dataset.lastDays;
      else empty.textContent = days.length === 0 ? root.dataset.noDays : '';
      const language = document.documentElement.lang || undefined;
      const name = new Intl.DateTimeFormat(language, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

      list.replaceChildren(...days.map((day) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'form-field__input places__day';
        button.disabled = Boolean(day.full) && !waits;
        button.value = day.value;
        button.textContent = name.format(new Date(`${day.value}T00:00:00Z`));
        button.setAttribute('aria-pressed', String(day.value === dateInput.value));
        if (day.full || day.remaining !== null) {
          const note = document.createElement('span');
          note.className = 'places__note';
          note.textContent = day.full ? root.dataset.full : root.dataset.left.replace('[count]', day.remaining);
          button.append(' ', note);
        }
        return button;
      }));
      earlier.disabled = shownFrom <= today;
      // The keyboard is not left on an arrow that leads nowhere.
      if (isLastPage && document.activeElement === later && !earlier.disabled) earlier.focus();
      later.disabled = isLastPage;
      strip.hidden = false;
    }

    function turnPage(direction) {
      const next = daysAfter(shownFrom, direction * DAYS_SHOWN);
      // The first page is asked for without a day: the website's own today, also after its midnight.
      page = next <= today ? null : next;
      refresh();
    }

    function chooseDay(event) {
      const button = event.target.closest('.places__day');
      if (!button || button.disabled) return;
      dateInput.value = button.value;
      dateInput.dispatchEvent(new Event('input', { bubbles: true }));
      dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function onChange(event) {
      if (isTelling) return;
      if (scheduled && event.target === controlsOf(scheduled)[0]) wanted = event.target.value;
      for (const button of list.children) button.setAttribute('aria-pressed', String(button.value === dateInput?.value));
      refresh();
    }

    const onEarlier = () => turnPage(-1);
    const onLater = () => turnPage(1);
    // The page comes back from another tab or the browser's history: what it shows may have gone since.
    const onReturn = () => {
      if (document.visibilityState === 'visible' && Date.now() - askedAt > ASK_AGAIN_AFTER) refresh(true);
    };

    if (dateInput) dateInput.insertAdjacentElement('afterend', strip);
    // What was found is said beside the list it is about.
    const toldOf = scheduled ?? fields.filter(isList).at(-1);
    const beside = toldOf && controlsOf(toldOf)[0];
    if (beside) (toldOf.type === 'radio' ? beside.closest('[role="radiogroup"]') : beside).insertAdjacentElement('afterend', status);
    // After the form's own condition script, which listens on the form too and was set up while the page was read.
    form.addEventListener('change', onChange);
    earlier.addEventListener('click', onEarlier);
    later.addEventListener('click', onLater);
    list.addEventListener('click', chooseDay);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onReturn);

    root.placesTearDown = () => {
      if (request) request.abort();
      request = null;
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('pageshow', onReturn);
    };
    refresh();
  }

  const setUpAllPlaces = (within) => within.querySelectorAll('[data-places]').forEach(setUpPlaces);
  window.in1sPlaces = setUpAllPlaces;
  setUpAllPlaces(document);
  document.addEventListener('in1s:section:load', (event) => setUpAllPlaces(event.target));
  document.addEventListener('in1s:section:unload', (event) => event.target.querySelectorAll('[data-places]').forEach((root) => root.placesTearDown?.()));
})();
