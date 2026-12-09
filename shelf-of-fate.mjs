import {
  bookGenreValue,
  bookReadingShelf,
  centeredTrackTranslation,
  eligibleLibraryBooks,
  pickUniformBook,
  settleTrackWindow,
  spineWidth,
  uniqueLibraryBooks,
  visualBookCycle,
  visualTrack,
} from "./shelf-of-fate-model.mjs";

const COLORS = ["#5a2027", "#253a2b", "#5c3d22", "#28324a", "#7f6230", "#46191f", "#2e4433", "#6b4527", "#313a4f"];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const escapeText = value => String(value ?? "");
const wait = (ms, callback) => window.setTimeout(callback, ms);

export function createShelfOfFate({
  root,
  getBooks,
  setBookStatus,
  safeCoverUrl = () => "",
  onError = () => {},
}) {
  if (!root) throw new Error("Shelf of Fate needs a root element.");

  const state = {
    shelf: "All Shelves",
    genre: "All Genres",
    books: [],
    eligible: [],
    cycle: [],
    slots: [],
    slotBooks: {},
    chosenSlot: null,
    selected: null,
    phase: "resting",
    moving: false,
    sound: true,
    savedForLater: false,
    started: false,
    notice: "",
    translation: 0,
    audio: null,
    finishTimer: null,
    phaseTimers: [],
    soundTimer: null,
    overlayReturnFocus: null,
    resizeObserver: null,
    keyHandler: null,
    eligibilitySignature: "",
  };

  root.classList.add("sf-integrated");
  root.innerHTML = `
    <header class="sf-intro">
      <p class="sf-kicker">A PRIVATE LIBRARY RITUAL</p>
      <h1>The Shelf of Fate</h1>
      <p class="sf-motto">Let fate turn the next page.</p>
      <span class="sf-flourish" aria-hidden="true">◇</span>
    </header>
    <section class="sf-scene" aria-label="Walnut library shelf with book spines">
      <div class="sf-scene-back" aria-hidden="true"></div>
      <div class="sf-lamp-glow" aria-hidden="true"></div>
      <div class="sf-selected-glow" aria-hidden="true"></div>
      <img class="sf-lamp" src="assets/shelf-of-fate/grand-collectors-brass-light-v2.webp" alt="" aria-hidden="true">
      <div class="sf-rail" aria-label="Book spines move beneath the library lamp">
        <div class="sf-track"></div>
      </div>
      <div class="sf-shelf-board" aria-hidden="true"></div>
      <div class="sf-case-pilaster sf-case-pilaster-left" aria-hidden="true"></div>
      <div class="sf-case-pilaster sf-case-pilaster-right" aria-hidden="true"></div>
      <div class="sf-case-crown" aria-hidden="true"></div>
      <div class="sf-case-frieze" aria-hidden="true"></div>
      <p class="sf-caption">A single volume waits beneath the brass</p>
      <p class="sf-shelf-empty" hidden></p>
    </section>
    <section class="sf-controls" aria-label="Choose a shelf and genre">
      <h2>Choose a shelf and genre</h2>
      <div class="sf-selectors">
        <label>Reading shelf
          <select class="sf-shelf-select" aria-label="Choose a reading shelf"></select>
        </label>
        <label>Genre or category
          <select class="sf-genre-select" aria-label="Choose a genre or category"></select>
        </label>
      </div>
      <p class="sf-count" aria-live="polite"></p>
      <button class="sf-shuffle" type="button">Let fate turn the next page.</button>
      <button class="sf-sound" type="button" aria-pressed="true" aria-label="Sound On">
        <span>Sound</span><span class="sf-brass-track" aria-hidden="true"><span></span></span>
      </button>
      <p class="sf-status" role="status" aria-live="polite"></p>
    </section>`;

  const scene = root.querySelector(".sf-scene");
  const rail = root.querySelector(".sf-rail");
  const track = root.querySelector(".sf-track");
  const shelfSelect = root.querySelector(".sf-shelf-select");
  const genreSelect = root.querySelector(".sf-genre-select");
  const count = root.querySelector(".sf-count");
  const empty = root.querySelector(".sf-shelf-empty");
  const caption = root.querySelector(".sf-caption");
  const shuffleButton = root.querySelector(".sf-shuffle");
  const soundButton = root.querySelector(".sf-sound");
  const status = root.querySelector(".sf-status");
  const appShell = root.closest(".phone-frame") || root.closest("#mainApp");
  const overlay = document.createElement("div");
  overlay.className = "sf-book-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <section class="sf-dialog" role="dialog" aria-modal="true" aria-labelledby="sf-book-title">
      <button type="button" class="sf-dialog-close" aria-label="Return to Shelf">Return to Shelf</button>
      <div class="sf-opening-stage">
        <div class="sf-hardcover">
          <div class="sf-hc-back"></div><div class="sf-hc-spine"></div>
          <div class="sf-hc-pages"><div class="sf-hc-page-face"></div><div class="sf-hc-fore-edge"></div><div class="sf-hc-top-edge"></div><div class="sf-hc-bottom-edge"></div></div>
          <div class="sf-hc-front-wrap"><div class="sf-opening-cover"><span class="sf-cover-emblem">✦</span><small>The Spine Society</small><strong class="sf-cover-title"></strong><span class="sf-cover-author"></span></div><div class="sf-hc-front-inside"></div></div>
        </div>
      </div>
      <section class="sf-open-book" hidden>
        <div class="sf-book-spread">
          <article class="sf-page sf-page-left">
            <div class="sf-page-ornament" aria-hidden="true">❧</div>
            <p class="sf-page-kicker">The Spine Society</p>
            <h2 id="sf-book-title" class="sf-page-title"></h2>
            <p class="sf-page-author"></p>
            <div class="sf-cover-frame"></div>
          </article>
          <article class="sf-page sf-page-right">
            <h3>Book details</h3>
            <dl class="sf-book-meta"></dl>
            <p class="sf-description"></p>
          </article>
        </div>
        <div class="sf-actions">
          <button type="button" class="sf-action sf-action-primary" data-action="begin">Begin This Chapter</button>
          <button type="button" class="sf-action" data-action="save">Save for Later</button>
          <button type="button" class="sf-action" data-action="again">Shuffle Again</button>
          <button type="button" class="sf-action" data-action="return">Return to Shelf</button>
        </div>
        <p class="sf-overlay-status" role="status" aria-live="polite"></p>
      </section>
    </section>`;
  document.body.append(overlay);

  const openingStage = overlay.querySelector(".sf-opening-stage");
  const openBook = overlay.querySelector(".sf-open-book");
  const pageTitle = overlay.querySelector(".sf-page-title");
  const pageAuthor = overlay.querySelector(".sf-page-author");
  const coverTitle = overlay.querySelector(".sf-cover-title");
  const coverAuthor = overlay.querySelector(".sf-cover-author");
  const meta = overlay.querySelector(".sf-book-meta");
  const description = overlay.querySelector(".sf-description");
  const coverFrame = overlay.querySelector(".sf-cover-frame");
  const overlayStatus = overlay.querySelector(".sf-overlay-status");
  const closeButton = overlay.querySelector(".sf-dialog-close");
  const actionButtons = [...overlay.querySelectorAll("[data-action]")];

  function clearTimer(name) {
    if (state[name] !== null) window.clearTimeout(state[name]);
    state[name] = null;
  }

  function clearPhaseTimers() {
    state.phaseTimers.forEach(timer => window.clearTimeout(timer));
    state.phaseTimers = [];
  }

  function schedulePhase(delay, callback) {
    state.phaseTimers.push(wait(delay, callback));
  }

  function setPhase(phase) {
    state.phase = phase;
    scene.dataset.phase = phase;
    root.dataset.phase = phase;
    root.dataset.selectedBookId = state.selected?.id ?? "";
    updateTrackState();
    shuffleButton.disabled = state.moving || state.eligible.length === 0;
    shuffleButton.textContent = state.moving && phase === "shuffling"
      ? "THE SHELF IS FINDING YOUR BOOK"
      : state.selected ? "SHUFFLE AGAIN" : "Let fate turn the next page.";
    caption.textContent = phase === "shuffling"
      ? "The spines are finding their place"
      : state.selected ? "A story awaits. Open to discover." : "A single volume waits beneath the brass";
    status.textContent = state.notice || (state.moving
      ? "The shelf is settling into place."
      : state.selected ? "A story awaits. Open to discover."
        : "Choose a shelf and genre, then shuffle the shelf.");
  }

  function recordGenre(book) {
    return bookGenreValue(book);
  }

  function shelfValues() {
    return [...new Set(state.books.map(bookReadingShelf))];
  }

  function genreValues() {
    return [...new Set(state.books.map(recordGenre).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }

  function fillSelect(select, allLabel, values, selected) {
    const options = [["", allLabel], ...values.map(value => [value, value])];
    select.replaceChildren();
    for (const [value, label] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    select.value = options.some(([value]) => value === selected) ? selected : "";
    return select.value;
  }

  function palette(book) {
    let hash = 0;
    for (const character of String(book.id)) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    return COLORS[hash % COLORS.length];
  }

  function spineHeight(book) {
    const pages = book.lengthType === "pages" ? Number(book.lengthCount) : NaN;
    if (Number.isFinite(pages) && pages > 0) return clamp(Math.round(152 + pages * .04), 158, 214);
    let hash = 0;
    for (const character of book.id) hash = (hash * 33 + character.charCodeAt(0)) >>> 0;
    return 166 + hash % 45;
  }

  function makeSlot(book, index) {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "sf-slot";
    slot.dataset.bookId = book.id;
    slot.style.width = `${spineWidth(book) + 7}px`;
    slot.style.flexBasis = `${spineWidth(book) + 7}px`;
    slot.setAttribute("aria-hidden", "true");
    slot.tabIndex = -1;
    slot.disabled = true;
    slot.addEventListener("click", () => {
      if (state.chosenSlot === index && state.phase === "selected") openSelectedBook();
    });

    const spine = document.createElement("span");
    spine.className = "sf-spine";
    spine.style.width = `${spineWidth(book)}px`;
    spine.style.height = `${spineHeight(book)}px`;
    spine.style.setProperty("--sf-spine-color", palette(book));
    spine.dataset.material = "leather";
    const title = document.createElement("span");
    title.className = "sf-spine-title";
    title.textContent = escapeText(book.title);
    spine.append(title);
    slot.append(spine);
    return slot;
  }

  function updateTrackState() {
    [...track.children].forEach((slot, index) => {
      const chosen = index === state.chosenSlot;
      slot.classList.toggle("is-chosen", chosen);
      slot.classList.toggle("is-extracted", chosen &&
        ["extracting", "selected", "opening", "open"].includes(state.phase));
      slot.setAttribute("aria-hidden", String(!chosen));
      slot.tabIndex = chosen && state.phase === "selected" ? 0 : -1;
      slot.disabled = !chosen || state.phase !== "selected";
      if (chosen && state.selected) {
        slot.setAttribute("aria-label", `Open ${state.selected.title}${state.selected.author ? ` by ${state.selected.author}` : ""}`);
      } else {
        slot.removeAttribute("aria-label");
      }
    });
  }

  function currentSlots() {
    return state.slots.map((book, index) => state.slotBooks[index] ?? book);
  }

  function updateTranslation(targetSlot) {
    state.translation = centeredTrackTranslation(
      state.slots, state.slotBooks, targetSlot, rail.clientWidth
    );
    track.style.transform = `translateX(${state.translation}px)`;
  }

  function rebuildTrack() {
    state.cycle = visualBookCycle(state.eligible);
    state.slots = visualTrack(state.cycle);
    state.slotBooks = {};
    state.chosenSlot = null;
    track.classList.remove("is-shuffling");
    track.replaceChildren(...state.slots.map((book, index) => makeSlot(book, index)));
    if (!state.cycle.length) {
      track.style.transform = "translateX(0px)";
      return;
    }
    const centerLoop = 2;
    const idleSlot = centerLoop * state.cycle.length + Math.floor(state.cycle.length / 2);
    if (state.selected) {
      state.chosenSlot = idleSlot;
      state.slotBooks[idleSlot] = state.selected;
    }
    track.replaceChildren(...currentSlots().map((book, index) => makeSlot(book, index)));
    updateTranslation(state.chosenSlot ?? idleSlot);
    updateTrackState();
  }

  function renderDynamicOptions() {
    const selectedShelf = state.shelf;
    const selectedGenre = state.genre;
    state.shelf = fillSelect(shelfSelect, "All Shelves", shelfValues(), selectedShelf) || "All Shelves";
    state.genre = fillSelect(genreSelect, "All Genres", genreValues(), selectedGenre) || "All Genres";
    state.eligible = eligibleLibraryBooks(state.books, state.shelf, state.genre);
    count.textContent = `${state.eligible.length} ${state.eligible.length === 1 ? "book" : "books"} · ${state.shelf} · ${state.genre}`;
    empty.hidden = state.eligible.length > 0;
    empty.textContent = state.books.length === 0
      ? "Your collection is waiting for its books. Add a book in My Library to begin."
      : state.eligible.length === 0
        ? "No books match this shelf and genre. Choose another filter."
        : "";
    shuffleButton.disabled = state.moving || state.eligible.length === 0;
  }

  function render() {
    const books = uniqueLibraryBooks(getBooks());
    if (state.selected) {
      const updated = books.find(book => book.id === state.selected.id);
      if (updated) state.selected = updated;
      else {
        state.selected = null;
        state.chosenSlot = null;
        state.slotBooks = {};
        state.phase = "resting";
        state.moving = false;
        closeOverlayImmediately();
      }
    }
    state.books = books;
    renderDynamicOptions();
    const signature = JSON.stringify([
      state.shelf,
      state.genre,
      state.eligible.map(book => [
        book.id, book.title, book.author, book.category, book.genre, book.status,
        book.image, book.lengthType, book.lengthCount, book.synopsis, book.description,
      ]),
    ]);
    const changed = signature !== state.eligibilitySignature;
    if (changed) {
      state.eligibilitySignature = signature;
      rebuildTrack();
    } else {
      updateTrackState();
    }
    if (state.selected && !overlay.hidden) renderBookDetails(state.selected);
    setPhase(state.phase);
  }

  function chooseFilter() {
    clearTimer("finishTimer");
    clearPhaseTimers();
    if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
    state.soundTimer = null;
    state.moving = false;
    state.selected = null;
    state.savedForLater = false;
    state.started = false;
    state.notice = "";
    closeOverlayImmediately();
    render();
    setPhase("resting");
  }

  shelfSelect.addEventListener("change", () => {
    state.shelf = shelfSelect.value || "All Shelves";
    chooseFilter();
  });
  genreSelect.addEventListener("change", () => {
    state.genre = genreSelect.value || "All Genres";
    chooseFilter();
  });
  shuffleButton.addEventListener("click", () => {
    if (state.moving || !state.eligible.length) return;
    if (state.selected) returnToShelf(true);
    else startShuffle();
  });
  soundButton.addEventListener("click", () => {
    state.sound = !state.sound;
    soundButton.setAttribute("aria-pressed", String(state.sound));
    soundButton.setAttribute("aria-label", `Sound ${state.sound ? "On" : "Off"}`);
    state.notice = state.sound ? "Sliding sounds turned on." : "Sliding sounds turned off.";
    setPhase(state.phase);
  });

  function beginAudio() {
    if (!state.sound) return;
    try {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (AudioClass && !state.audio) state.audio = new AudioClass();
      if (state.audio?.state === "suspended") void state.audio.resume();
    } catch { /* Sound is optional. */ }
  }

  function tick() {
    if (!state.sound || !state.audio || state.audio.state !== "running") return;
    try {
      const oscillator = state.audio.createOscillator();
      const gain = state.audio.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = 510 + Math.random() * 120;
      gain.gain.setValueAtTime(.014, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, state.audio.currentTime + .035);
      oscillator.connect(gain);
      gain.connect(state.audio.destination);
      oscillator.start();
      oscillator.stop(state.audio.currentTime + .04);
    } catch { /* Sound is optional. */ }
  }

  function cue(kind) {
    if (!state.sound || !state.audio || state.audio.state !== "running") return;
    const notes = kind === "lamp" ? [690, 930] : kind === "open" ? [440, 660] : [590, 390];
    notes.forEach((frequency, index) => {
      try {
        const oscillator = state.audio.createOscillator();
        const gain = state.audio.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const start = state.audio.currentTime + index * .035;
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(kind === "open" ? .011 : .008, start + .018);
        gain.gain.exponentialRampToValueAtTime(.0001, start + (kind === "open" ? .18 : .11));
        oscillator.connect(gain);
        gain.connect(state.audio.destination);
        oscillator.start(start);
        oscillator.stop(start + (kind === "open" ? .19 : .12));
      } catch { /* Sound is optional. */ }
    });
  }

  function startShuffle() {
    const selection = pickUniformBook(state.eligible);
    if (!selection) return;
    beginAudio();
    clearPhaseTimers();
    clearTimer("finishTimer");
    const { book, index } = selection;
    const cycleLength = state.cycle.length;
    const centerLoop = 2;
    const targetSlot = (centerLoop + 2) * cycleLength + index % cycleLength;
    state.selected = book;
    state.savedForLater = bookReadingShelf(book) === "Want to Read";
    state.started = bookReadingShelf(book) === "In Progress";
    state.slotBooks = { [targetSlot]: book };
    state.chosenSlot = null;
    state.moving = true;
    state.notice = "";
    track.replaceChildren(...currentSlots().map((item, slotIndex) => makeSlot(item, slotIndex)));
    track.classList.remove("is-shuffling");
    track.style.transform = `translateX(${state.translation}px)`;
    setPhase("shuffling");
    const destination = centeredTrackTranslation(
      state.slots, state.slotBooks, targetSlot, rail.clientWidth
    );
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      track.classList.add("is-shuffling");
      track.style.transform = `translateX(${destination}px)`;
    });
    if (state.sound && !reduced) {
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = window.setInterval(tick, 145);
    }
    state.finishTimer = wait(reduced ? 90 : 4260, () => {
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = null;
      finishShuffle(book, index, targetSlot, reduced);
    });
  }

  function finishShuffle(book, index, sourceSlot, quick) {
    const cycleLength = state.cycle.length;
    const destinationSlot = 2 * cycleLength + index % cycleLength;
    const settled = settleTrackWindow(state.slots, state.slotBooks, sourceSlot, destinationSlot);
    state.slotBooks = settled;
    state.chosenSlot = destinationSlot;
    state.selected = book;
    track.classList.remove("is-shuffling");
    track.replaceChildren(...currentSlots().map((item, slotIndex) => makeSlot(item, slotIndex)));
    updateTranslation(destinationSlot);
    setPhase(quick ? "selected" : "illuminating");
    tick();
    cue("lamp");
    if (quick) {
      state.moving = false;
      setPhase("selected");
      return;
    }
    schedulePhase(480, () => setPhase("extracting"));
    schedulePhase(1280, () => {
      state.moving = false;
      setPhase("selected");
    });
  }

  function renderBookDetails(book) {
    pageTitle.textContent = escapeText(book.title);
    pageAuthor.textContent = book.author ? `by ${book.author}` : "";
    coverTitle.textContent = escapeText(book.title);
    coverAuthor.textContent = book.author ? `by ${book.author}` : "";
    meta.replaceChildren();
    const addMeta = (label, value) => {
      if (value === null || value === undefined || value === "") return;
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = String(value);
      meta.append(dt, dd);
    };
    const genre = bookGenreValue(book);
    addMeta("Genre or category", genre);
    if (book.lengthType === "pages" && Number.isFinite(Number(book.lengthCount)) && Number(book.lengthCount) > 0) {
      addMeta("Pages", Number(book.lengthCount));
    } else if (book.lengthType === "chapters" && Number.isFinite(Number(book.lengthCount)) && Number(book.lengthCount) > 0) {
      addMeta("Length", `${Number(book.lengthCount)} chapters`);
    }
    const summary = typeof book.synopsis === "string" ? book.synopsis.trim()
      : typeof book.description === "string" ? book.description.trim() : "";
    description.textContent = summary || "No description is recorded for this book.";
    coverFrame.replaceChildren();
    let coverUrl = "";
    try { coverUrl = safeCoverUrl(book.image) || ""; } catch { coverUrl = ""; }
    if (coverUrl) {
      const image = document.createElement("img");
      image.src = coverUrl;
      image.alt = `Cover of ${book.title}`;
      image.addEventListener("error", () => image.remove(), { once: true });
      coverFrame.append(image);
    }
    actionButtons.find(button => button.dataset.action === "save").textContent =
      state.savedForLater ? "Saved for Later · Added" : "Save for Later";
    actionButtons.find(button => button.dataset.action === "begin").textContent =
      state.started ? "Begin This Chapter · Added" : "Begin This Chapter";
  }

  function openSelectedBook() {
    if (!state.selected || state.phase !== "selected") return;
    beginAudio();
    cue("open");
    overlayStatus.textContent = "";
    state.overlayReturnFocus = track.children[state.chosenSlot];
    renderBookDetails(state.selected);
    overlay.hidden = false;
    overlay.classList.remove("is-closing");
    appShell?.setAttribute("inert", "");
    overlay.querySelector(".sf-dialog")?.setAttribute("aria-label", `Selected book: ${state.selected.title}`);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.moving = true;
      setPhase("opening");
      wait(1450, () => {
        if (state.phase !== "opening") return;
        openingStage.hidden = true;
        openBook.hidden = false;
        state.moving = false;
        setPhase("open");
        closeButton.focus({ preventScroll: true });
      });
    } else {
      openingStage.hidden = true;
      openBook.hidden = false;
      setPhase("open");
      closeButton.focus({ preventScroll: true });
    }
    state.keyHandler = event => {
      if (event.key === "Escape") returnToShelf(false);
      if (event.key === "Tab") trapDialogFocus(event);
    };
    window.addEventListener("keydown", state.keyHandler);
  }

  function trapDialogFocus(event) {
    const focusable = [...overlay.querySelectorAll("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  }

  function closeOverlayImmediately() {
    overlay.hidden = true;
    appShell?.removeAttribute("inert");
    openingStage.hidden = false;
    openBook.hidden = true;
    if (state.keyHandler) window.removeEventListener("keydown", state.keyHandler);
    state.keyHandler = null;
  }

  function returnToShelf(shuffleAgain) {
    if (!state.selected || state.phase === "returning") return;
    clearPhaseTimers();
    cue("close");
    state.moving = true;
    state.notice = "";
    setPhase("returning");
    overlay.classList.add("is-closing");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wait(reduced ? 40 : 720, () => {
      closeOverlayImmediately();
      state.selected = null;
      state.chosenSlot = null;
      state.slotBooks = {};
      state.moving = false;
      state.savedForLater = false;
      state.started = false;
      state.notice = "";
      if (state.cycle.length) rebuildTrack();
      setPhase("resting");
      if (shuffleAgain) wait(40, startShuffle);
      else (state.overlayReturnFocus?.isConnected ? state.overlayReturnFocus : shuffleButton).focus?.({ preventScroll: true });
      state.overlayReturnFocus = null;
    });
  }

  closeButton.addEventListener("click", () => returnToShelf(false));
  overlay.addEventListener("click", event => {
    if (event.target === overlay) returnToShelf(false);
  });
  actionButtons.forEach(button => button.addEventListener("click", async () => {
    if (!state.selected || state.moving || state.phase !== "open") return;
    const action = button.dataset.action;
    if (action === "return") returnToShelf(false);
    if (action === "again") returnToShelf(true);
    if (action !== "save" && action !== "begin") return;
    const desiredStatus = action === "save" ? "Want to Read" : "In Progress";
    const originalLabel = button.textContent;
    button.disabled = true;
    overlayStatus.textContent = "Saving this selection to your personal library…";
    try {
      const result = await setBookStatus(state.selected.id, desiredStatus);
      if (result === false || result?.ok === false) {
        overlayStatus.textContent = result?.message || "This book could not be updated.";
        return;
      }
      state.savedForLater = action === "save" ? true : state.savedForLater;
      state.started = action === "begin" ? true : state.started;
      state.notice = action === "save" ? "Saved to Want to Read." : "Moved to Currently Reading.";
      overlayStatus.textContent = state.notice;
      button.textContent = action === "save" ? "Saved for Later · Added" : "Begin This Chapter · Added";
      setPhase("open");
    } catch (error) {
      onError(error);
      overlayStatus.textContent = "This book could not be updated. Your library is unchanged.";
      button.textContent = originalLabel;
    } finally {
      button.disabled = false;
    }
  }));

  function onResize() {
    if (!state.cycle.length || state.moving) return;
    updateTranslation(state.chosenSlot ?? (2 * state.cycle.length + Math.floor(state.cycle.length / 2)));
  }
  if (typeof ResizeObserver === "function") {
    state.resizeObserver = new ResizeObserver(onResize);
    state.resizeObserver.observe(rail);
  } else {
    window.addEventListener("resize", onResize);
  }

  render();

  return {
    render,
    reset() {
      clearTimer("finishTimer");
      clearPhaseTimers();
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = null;
      state.books = [];
      state.eligible = [];
      state.selected = null;
      state.chosenSlot = null;
      state.slotBooks = {};
      state.moving = false;
      state.notice = "";
      state.eligibilitySignature = "";
      closeOverlayImmediately();
      render();
      setPhase("resting");
    },
    destroy() {
      clearTimer("finishTimer");
      clearPhaseTimers();
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.resizeObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      closeOverlayImmediately();
      overlay.remove();
      void state.audio?.close();
    },
  };
}
