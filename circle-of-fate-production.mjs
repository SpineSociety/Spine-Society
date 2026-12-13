import {
  DEFAULT_PERMISSIONS,
  PERMISSION_ACTIONS,
  isAvailableCollectionBook,
  mayPerform,
  unbiasedIndex,
  uniqueEligibleBooks,
} from "./circle-fate-domain.mjs";
import { createCircleFateRtdb } from "./circle-fate-rtdb.mjs";

const PERMISSION_LABELS = Object.freeze({
  nominateBooks: "Nominate books",
  shuffleBooks: "Shuffle books",
  confirmNextRead: "Confirm next read",
  reserveBooks: "Reserve books",
});
const ACTIONS = Object.freeze({
  nominateBooks: "nominate",
  shuffleBooks: "shuffle",
  confirmNextRead: "confirm",
  reserveBooks: "reserve",
});
const ACCESS_VALUES = new Set(["allMembers", "ownerOnly"]);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function validPermissions(value) {
  return Boolean(value && typeof value === "object" &&
    Object.keys(value).length === PERMISSION_ACTIONS.length &&
    PERMISSION_ACTIONS.every(action => ACCESS_VALUES.has(value[action])));
}

export function createCircleFateHost({
  database,
  ref,
  get,
  onValue,
  set,
  remove,
  runTransaction,
  update,
  getCircleContext,
  listenCircle,
  stopListener,
  showScreen,
  notify = () => {},
}) {
  const screen = document.getElementById("circleOfFateScreen");
  const frame = document.getElementById("circleOfFateFrame");
  if (!screen || !frame) throw new Error("Circle of Fate host elements are missing.");

  let context = null;
  let repository = null;
  let snapshot = null;
  let access = null;
  let bridge = null;
  let generation = 0;
  let isOpen = false;
  let pendingCount = 0;
  let refreshTimer = null;
  const listenerKeys = [];
  const bridgeBooks = [];
  const statusNode = document.getElementById("circleOfFateStatus");

  function setStatus(message, kind = "info") {
    statusNode.textContent = message;
    statusNode.dataset.kind = kind;
  }

  function operationForCurrentCircle() {
    const operation = getCircleContext();
    if (!operation?.valid?.() || operation.clubId !== context?.clubId ||
        operation.uid !== context?.uid) {
      throw new Error("The active Reading Circle changed. Reopen Circle of Fate before trying again.");
    }
    return operation;
  }

  function hasOwnerRole() {
    return access?.ownerUid === context?.uid && access?.role === "owner";
  }

  function permissionsReady() {
    return validPermissions(snapshot?.fate?.permissions);
  }

  function can(action) {
    if (!isOpen || !snapshot || !access || !context) return false;
    try {
      if (!getCircleContext()?.valid?.()) return false;
    } catch {
      return false;
    }
    if (action === "nominateBooks" || action === "shuffleBooks" ||
        action === "confirmNextRead" || action === "reserveBooks") {
      return permissionsReady() && mayPerform({
        uid: context.uid,
        role: access.role,
        ownerUid: access.ownerUid,
        settings: snapshot.fate.permissions,
      }, action);
    }
    return false;
  }

  function eligibleBooks() {
    if (!snapshot || !permissionsReady()) return [];
    return uniqueEligibleBooks({
      collection: snapshot.collection,
      nominations: snapshot.fate.nominations,
      booksRead: snapshot.booksRead,
      currentRead: snapshot.currentRead,
      queuedRead: snapshot.queuedRead,
      reservations: snapshot.fate.reservations,
    });
  }

  function syncBridge() {
    const rows = eligibleBooks();
    bridgeBooks.splice(0, bridgeBooks.length, ...rows);
    if (bridge && frame.contentWindow && frame.src !== "about:blank") {
      frame.contentWindow.postMessage({ type: "circle-of-fate:update" }, location.origin);
    }
  }

  function currentCircleSnapshot() {
    return Promise.all([
      repository.load(),
      get(ref(database, `clubs/${context.clubId}/access/ownerUid`)),
      get(ref(database, `clubs/${context.clubId}/access/members/${context.uid}/role`)),
    ]).then(([loaded, ownerSnapshot, roleSnapshot]) => ({
      loaded,
      ownerUid: ownerSnapshot.val(),
      role: roleSnapshot.val(),
    }));
  }

  async function loadState({ silent = false, requestGeneration = generation } = {}) {
    const operation = operationForCurrentCircle();
    const result = await currentCircleSnapshot();
    if (!operation.valid() || requestGeneration !== generation || !isOpen) return false;
    if (!["owner", "member"].includes(result.role) ||
        (result.role === "owner" && result.ownerUid !== context.uid)) {
      throw new Error("Circle membership could not be verified.");
    }
    snapshot = result.loaded;
    access = { ownerUid: result.ownerUid, role: result.role };
    render();
    syncBridge();
    if (!silent) setStatus("Circle of Fate is up to date.", "success");
    return true;
  }

  function createBridge() {
    const requirePermission = action => {
      operationForCurrentCircle();
      if (!can(action)) throw new Error("Your Circle's current settings do not allow this action.");
    };
    const runPersistentAction = async (label, action) => {
      const operation = operationForCurrentCircle();
      pendingCount += 1;
      render();
      try {
        const result = await action();
        if (!operation.valid()) return result;
        setStatus(label, "success");
        try {
          await loadState({ silent: true });
        } catch {
          setStatus(`${label} The write succeeded, but this view could not refresh.`, "warning");
        }
        return result;
      } catch (error) {
        if (operation.valid()) {
          const message = error?.message || "The change was not saved.";
          setStatus(`Not saved: ${message}`, "error");
          notify(message, "error");
        }
        throw error;
      } finally {
        if (operation.valid()) {
          pendingCount = Math.max(0, pendingCount - 1);
          render();
        }
      }
    };

    return {
      books: bridgeBooks,
      can,
      randomIndex: size => unbiasedIndex(size),
      draw(bookId) {
        requirePermission("shuffleBooks");
        const book = eligibleBooks().find(row => row.id === String(bookId));
        if (!book) throw new Error("That book is no longer eligible in this Circle.");
        const drawId = globalThis.crypto.randomUUID().replaceAll("-", "");
        void runPersistentAction(
          `Saved ${book.title} as a Circle of Fate draw.`,
          () => repository.draw(book.id, drawId),
        ).catch(() => {});
        return { drawId, book };
      },
      confirm(drawId, bookId) {
        requirePermission("confirmNextRead");
        const target = snapshot.currentRead ? "queued" : "current";
        void runPersistentAction(
          target === "queued" ? "Confirmed as the queued next read." : "Confirmed as the current read.",
          () => repository.confirm(drawId, bookId),
        ).catch(() => {});
        return { target };
      },
      reserve(bookId) {
        requirePermission("reserveBooks");
        const book = eligibleBooks().find(row => row.id === String(bookId));
        if (!book) throw new Error("That book is no longer eligible in this Circle.");
        void runPersistentAction(
          `${book.title} was reserved for another chapter.`,
          () => repository.reserve(book.id, book),
        ).catch(() => {});
        return true;
      },
      unreserve(bookId) {
        requirePermission("reserveBooks");
        void runPersistentAction(
          "The reservation was released.",
          () => repository.unreserve(String(bookId)),
        ).catch(() => {});
        return true;
      },
      refresh() {
        void loadState({ silent: true }).catch(error => {
          if (isOpen) setStatus(error?.message || "Circle of Fate could not refresh.", "error");
        });
      },
    };
  }

  function renderSetup() {
    const owner = hasOwnerRole();
    const ready = permissionsReady();
    const setup = document.getElementById("circleOfFateSetup");
    if (!ready) {
      setup.hidden = false;
      setup.innerHTML = owner
        ? `<p>Set up this Circle’s permission defaults before members begin.</p>
           <button class="cf-button" type="button" data-cf-action="initialize">Initialize defaults</button>`
        : `<p>The Circle owner must initialize Circle of Fate before members can use it.</p>`;
      const initialize = setup.querySelector("[data-cf-action=initialize]");
      if (initialize) initialize.disabled = pendingCount > 0;
    } else {
      setup.hidden = true;
      setup.replaceChildren();
    }

    const settingsForm = document.getElementById("circleOfFateSettingsForm");
    settingsForm.hidden = !ready;
    settingsForm.querySelectorAll("select,button").forEach(control => {
      control.disabled = !owner || pendingCount > 0;
    });
    for (const action of PERMISSION_ACTIONS) {
      const select = settingsForm.elements.namedItem(action);
      if (select) select.value = snapshot?.fate?.permissions?.[action] || DEFAULT_PERMISSIONS[action];
    }
    document.getElementById("circleOfFateSettingsNote").textContent =
      owner ? "Only the Circle Owner can change these settings." :
        "The Circle Owner manages these settings.";
  }

  function renderNomination() {
    const form = document.getElementById("circleOfFateNominationForm");
    const select = form.elements.namedItem("bookId");
    const existing = snapshot?.fate?.nominations || {};
    const available = Object.entries(snapshot?.collection || {})
      .filter(([id]) => !Object.hasOwn(existing, id) && isAvailableCollectionBook(id, {
        collection: snapshot.collection,
        booksRead: snapshot.booksRead,
        currentRead: snapshot.currentRead,
        queuedRead: snapshot.queuedRead,
        reservations: snapshot.fate.reservations,
      }));
    const canNominate = can("nominateBooks");
    form.hidden = !permissionsReady();
    form.querySelector("button[type=submit]").disabled = !canNominate || pendingCount > 0 || available.length === 0;
    select.disabled = !canNominate || pendingCount > 0 || available.length === 0;
    select.innerHTML = available.length
      ? `<option value="">Choose a Circle collection book</option>${available.map(([id, book]) =>
        `<option value="${escapeHtml(id)}">${escapeHtml(book.title || "Untitled book")} — ${escapeHtml(book.author || "Unknown author")}</option>`
      ).join("")}`
      : `<option value="">No available books in this Circle</option>`;
    document.getElementById("circleOfFateNominationNote").textContent = canNominate
      ? "Only unique books in this Circle’s collection can be nominated."
      : "Your Circle settings do not allow nominations.";

    const nominations = Object.entries(existing).map(([id, row]) => ({
      id, title: row?.title || snapshot?.collection?.[id]?.title || "Untitled book",
      author: row?.author || snapshot?.collection?.[id]?.author || "Unknown author",
    }));
    document.getElementById("circleOfFateNominations").innerHTML = nominations.length
      ? nominations.map(book => `<li><span>${escapeHtml(book.title)}<small>${escapeHtml(book.author)}</small></span></li>`).join("")
      : "<li>No books have been nominated yet.</li>";
  }

  function renderReading() {
    const current = snapshot?.currentRead;
    const queued = snapshot?.queuedRead;
    const currentTitle = current?.title || "No current shared read";
    const queuedTitle = queued?.title || "No queued shared read";
    const currentIsFate = Boolean(current?.sourceCircleOfFateDrawId);
    const queuedIsFate = Boolean(queued?.sourceCircleOfFateDrawId);
    document.getElementById("circleOfFateCurrentRead").innerHTML =
      `<strong>${escapeHtml(currentTitle)}</strong><small>${currentIsFate ? "Circle of Fate selection" : current ? "Existing Reading Circle selection" : "Ready for a confirmed selection"}</small>`;
    document.getElementById("circleOfFateQueuedRead").innerHTML =
      `<strong>${escapeHtml(queuedTitle)}</strong><small>${queuedIsFate ? "Circle of Fate selection" : queued ? "Existing Reading Circle selection" : "The current read will not be overwritten"}</small>`;
    const mayConfirm = can("confirmNextRead");
    const begin = document.querySelector("[data-cf-action=begin-queued]");
    begin.hidden = !queuedIsFate;
    begin.disabled = !mayConfirm || Boolean(current) || pendingCount > 0;
    const finish = document.querySelector("[data-cf-action=finish-current]");
    finish.hidden = !currentIsFate;
    finish.disabled = !mayConfirm || pendingCount > 0;
    document.getElementById("circleOfFateReadingNote").textContent = mayConfirm
      ? "Confirming a selection uses the current shared-read slot, or queues it without replacing an existing read."
      : "Only members permitted to confirm the next read can advance this Circle of Fate selection.";
  }

  function renderReservations() {
    const reservations = Object.entries(snapshot?.fate?.reservations || {});
    const canReserve = can("reserveBooks");
    document.getElementById("circleOfFateReservations").innerHTML = reservations.length
      ? reservations.map(([id, reservation]) => `<li>
          <span>${escapeHtml(reservation?.title || snapshot.collection?.[id]?.title || "Reserved book")}
            <small>${escapeHtml(reservation?.author || snapshot.collection?.[id]?.author || "Unknown author")}</small>
          </span>
          <button type="button" class="cf-text-button" data-cf-action="release-reservation" data-book-id="${escapeHtml(id)}"${canReserve && pendingCount === 0 ? "" : " disabled"}>Release</button>
        </li>`).join("")
      : "<li>No books are reserved.</li>";
  }

  function renderHistory() {
    const history = Object.entries(snapshot?.booksRead || {})
      .filter(([, record]) => record?.sourceCircleOfFateDrawId)
      .sort(([, a], [, b]) => Number(b.finishedAt || 0) - Number(a.finishedAt || 0))
      .slice(0, 6);
    document.getElementById("circleOfFateHistory").innerHTML = history.length
      ? history.map(([, record]) => `<li><span>${escapeHtml(record.title || "Finished book")}<small>${escapeHtml(record.author || "Unknown author")}</small></span><time>${new Date(Number(record.finishedAt) || 0).toLocaleDateString()}</time></li>`).join("")
      : "<li>No Circle of Fate reads have been completed yet.</li>";
  }

  function render() {
    if (!snapshot || !context) return;
    document.getElementById("circleOfFateClubName").textContent = context.clubName || "Reading Circle";
    document.getElementById("circleOfFateMemberRole").textContent =
      access?.role === "owner" ? "Owner" : access?.role === "member" ? "Member" : "Access unverified";
    renderSetup();
    renderNomination();
    renderReading();
    renderReservations();
    renderHistory();
  }

  async function submitNomination(form) {
    const data = new FormData(form);
    const bookId = String(data.get("bookId") || "");
    if (!bookId || !can("nominateBooks")) throw new Error("Your Circle settings do not allow nominations.");
    const book = snapshot.collection?.[bookId];
    if (!book || Object.hasOwn(snapshot.fate.nominations || {}, bookId) ||
        !isAvailableCollectionBook(bookId, {
          collection: snapshot.collection,
          booksRead: snapshot.booksRead,
          currentRead: snapshot.currentRead,
          queuedRead: snapshot.queuedRead,
          reservations: snapshot.fate.reservations,
        })) {
      throw new Error("That book is no longer available to nominate.");
    }
    await performHostAction(
      `Nominated ${book.title || "the selected book"}.`,
      () => repository.nominate(bookId, book, context.displayName),
    );
    form.reset();
  }

  async function performHostAction(label, action) {
    const operation = operationForCurrentCircle();
    pendingCount += 1;
    render();
    try {
      await action();
    } catch (error) {
      if (operation.valid()) {
        const message = error?.message || "The change was not saved.";
        setStatus(`Not saved: ${message}`, "error");
        notify(message, "error");
      }
      throw error;
    } finally {
      if (operation.valid()) {
        pendingCount = Math.max(0, pendingCount - 1);
        render();
      }
    }
    if (!operation.valid()) return;
    setStatus(label, "success");
    try {
      await loadState({ silent: true });
    } catch {
      setStatus(`${label} The write succeeded, but this view could not refresh.`, "warning");
    }
  }

  async function submitPermissions(form) {
    if (!hasOwnerRole()) throw new Error("Only the Circle Owner can change Circle of Fate settings.");
    const data = new FormData(form);
    const permissions = Object.fromEntries(PERMISSION_ACTIONS.map(action => [
      action, String(data.get(action) || ""),
    ]));
    if (!validPermissions(permissions)) throw new Error("Choose a valid setting for each Circle of Fate action.");
    await performHostAction("Circle of Fate settings saved.", () => repository.setPermissions(permissions));
  }

  function bindEvents() {
    screen.addEventListener("click", event => {
      const button = event.target.closest("[data-cf-action]");
      if (!button) return;
      const action = button.dataset.cfAction;
      if (action === "back") {
        close();
        showScreen("club");
        return;
      }
      if (action === "initialize") {
        void performHostAction("Circle of Fate defaults initialized.", () =>
          repository.initializeDefaultPermissions()).catch(() => {});
        return;
      }
      if (action === "begin-queued") {
        if (!can("confirmNextRead")) return setStatus("Your Circle settings do not allow this action.", "error");
        void performHostAction("The queued Circle of Fate read is now current.", () =>
          repository.beginQueuedRead()).catch(() => {});
        return;
      }
      if (action === "finish-current") {
        if (!can("confirmNextRead")) return setStatus("Your Circle settings do not allow this action.", "error");
        void performHostAction("The Circle of Fate read was added to this Circle’s history.", () =>
          repository.finishCurrentRead()).catch(() => {});
        return;
      }
      if (action === "release-reservation") {
        if (!can("reserveBooks")) return setStatus("Your Circle settings do not allow this action.", "error");
        const bookId = button.dataset.bookId;
        void performHostAction("The reservation was released.", () => repository.unreserve(bookId)).catch(() => {});
      }
    });

    screen.addEventListener("submit", event => {
      const form = event.target.closest("form[data-cf-form]");
      if (!form) return;
      event.preventDefault();
      if (form.dataset.cfForm === "nomination") {
        void submitNomination(form).catch(error => {
          setStatus(error?.message || "The nomination could not be saved.", "error");
        });
      } else if (form.dataset.cfForm === "permissions") {
        void submitPermissions(form).catch(error => {
          setStatus(error?.message || "The settings could not be saved.", "error");
        });
      }
    });
  }

  function listenForUpdates(clubId, requestGeneration) {
    const paths = [
      "collection",
      "booksRead",
      "nextRead",
      "societyRoom/nextSharedRead",
      "societyRoom/circleOfFate/permissions",
      "societyRoom/circleOfFate/nominations",
      "societyRoom/circleOfFate/draws",
      "societyRoom/circleOfFate/reservations",
    ];
    for (const [index, path] of paths.entries()) {
      const key = `circle-fate-host-${index}`;
      listenerKeys.push(key);
      listenCircle(key, clubId, path, () => {
        if (isOpen && requestGeneration === generation) {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            refreshTimer = null;
            void loadState({ silent: true, requestGeneration }).catch(error => {
              if (isOpen && requestGeneration === generation) {
                setStatus(error?.message || "Circle of Fate could not refresh.", "error");
              }
            });
          }, 40);
        }
      });
    }
  }

  function clearView() {
    generation += 1;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = null;
    for (const key of listenerKeys.splice(0)) stopListener(key);
    context = null;
    repository = null;
    snapshot = null;
    access = null;
    bridge = null;
    pendingCount = 0;
    bridgeBooks.splice(0, bridgeBooks.length);
    window.circleFateDemo = undefined;
    frame.onload = null;
    frame.src = "about:blank";
    document.getElementById("circleOfFateClubName").textContent = "Reading Circle";
    document.getElementById("circleOfFateMemberRole").textContent = "";
    document.getElementById("circleOfFateSetup").hidden = true;
    document.getElementById("circleOfFateSettingsForm").hidden = true;
    document.getElementById("circleOfFateNominationForm").hidden = true;
    setStatus("Open Circle of Fate from an active Reading Circle.");
  }

  function close() {
    isOpen = false;
    clearView();
  }

  async function open(clubId) {
    const operation = getCircleContext();
    if (!operation?.valid?.() || !clubId || operation.clubId !== clubId ||
        !/^v2_[A-Za-z0-9_-]{1,124}$/.test(clubId)) {
      throw new Error("Open a verified V2 Reading Circle before starting Circle of Fate.");
    }
    close();
    isOpen = true;
    context = {
      clubId,
      uid: operation.uid,
      clubName: window.currentClubName || "",
      displayName: String(operation.user?.displayName || "Circle member").slice(0, 80),
    };
    repository = createCircleFateRtdb({
      database, ref, get, onValue, set, remove, runTransaction, update,
      uid: operation.uid,
      clubId,
    });
    bridge = createBridge();
    window.circleFateDemo = bridge;
    const requestGeneration = generation;
    showScreen("circleOfFate");
    frame.onload = () => {
      if (isOpen && requestGeneration === generation) syncBridge();
    };
    const frameUrl = new URL("./circle-of-fate.html", document.baseURI);
    frameUrl.searchParams.set("integrated", "1");
    frameUrl.searchParams.set("club", clubId);
    frame.src = frameUrl.href;
    try {
      await loadState({ requestGeneration });
      listenForUpdates(clubId, requestGeneration);
    } catch (error) {
      if (isOpen && requestGeneration === generation) {
        close();
        showScreen("club");
        throw error;
      }
    }
  }

  window.addEventListener("message", event => {
    if (!isOpen || event.source !== frame.contentWindow ||
        event.origin !== location.origin || event.data?.type !== "circle-of-fate:back" ||
        event.data?.clubId !== context?.clubId) return;
    close();
    showScreen("club");
  });

  bindEvents();
  setStatus("Open Circle of Fate from an active Reading Circle.");
  return {
    open,
    close,
    get isOpen() { return isOpen; },
  };
}
