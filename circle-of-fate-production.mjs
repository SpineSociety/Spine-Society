import {
  DEFAULT_PERMISSIONS,
  PERMISSION_ACTIONS,
  mayPerform,
  unbiasedIndex,
  uniqueEligibleBooks,
} from "./circle-fate-domain.mjs";
import { createCircleFateRtdb } from "./circle-fate-rtdb.mjs";
import { unifiedEligibleBooks } from "./circle-fate-unified.mjs";

const ACCESS_VALUES = new Set(["allMembers", "ownerOnly"]);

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
  const settingsModal = document.getElementById("circleOfFateSettingsModal");
  if (!screen || !frame || !settingsModal) {
    throw new Error("Circle of Fate host elements are missing.");
  }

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
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.dataset.kind = kind;
  }

  function createRepositoryFor(clubId, uid) {
    return createCircleFateRtdb({
      database, ref, get, onValue, set, remove, runTransaction, update,
      uid,
      clubId,
    });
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
    return unifiedEligibleBooks(snapshot);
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
    if (!silent) setStatus("", "info");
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
        notify(label, "success");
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
      get isOwner() { return hasOwnerRole(); },
      can,
      randomIndex: size => unbiasedIndex(size),
      async draw(bookId) {
        requirePermission("shuffleBooks");
        const book = eligibleBooks().find(row => row.id === String(bookId));
        if (!book) throw new Error("That book is no longer eligible in this Circle.");
        const drawId = globalThis.crypto.randomUUID().replaceAll("-", "");
        await runPersistentAction(
          `Saved ${book.title} as a Circle of Fate draw.`,
          () => repository.draw(book.id, drawId),
        );
        return { drawId, book };
      },
      async confirm(drawId, bookId) {
        requirePermission("confirmNextRead");
        const target = snapshot.currentRead ? "queued" : "current";
        const result = await runPersistentAction(
          target === "queued" ? "Confirmed as the queued next read." : "Confirmed as the current read.",
          () => repository.confirm(drawId, bookId),
        );
        return result;
      },
      async reserve(bookId) {
        requirePermission("reserveBooks");
        const book = eligibleBooks().find(row => row.id === String(bookId));
        if (!book) throw new Error("That book is no longer eligible in this Circle.");
        await runPersistentAction(
          `${book.title} was reserved for another chapter.`,
          () => repository.reserve(book.id, book),
        );
        return true;
      },
      async unreserve(bookId) {
        requirePermission("reserveBooks");
        await runPersistentAction(
          "The reservation was released.",
          () => repository.unreserve(String(bookId)),
        );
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
      if (control.dataset.cfAction === "close-settings") {
        control.disabled = false;
        return;
      }
      control.disabled = !owner || pendingCount > 0;
    });
    for (const action of PERMISSION_ACTIONS) {
      const select = settingsForm.elements.namedItem(action);
      if (select) select.value = snapshot?.fate?.permissions?.[action] || DEFAULT_PERMISSIONS[action];
    }
    const note = document.getElementById("circleOfFateSettingsNote");
    if (note) {
      note.textContent = owner
        ? "Only the Circle Owner can initialize or change these permissions."
        : "The Circle Owner manages these settings.";
    }
  }

  function render() {
    if (!snapshot || !context) return;
    renderSetup();
  }

  function openSettingsModal() {
    if (!isOpen || !hasOwnerRole()) return;
    renderSetup();
    settingsModal.hidden = false;
  }

  function closeSettingsModal() {
    settingsModal.hidden = true;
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
    notify(label, "success");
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
      if (action === "close-settings") {
        closeSettingsModal();
        return;
      }
      if (action === "initialize") {
        void performHostAction("Circle of Fate defaults initialized.", () =>
          repository.initializeDefaultPermissions()).catch(() => {});
      }
    });

    screen.addEventListener("submit", event => {
      const form = event.target.closest("form[data-cf-form]");
      if (!form) return;
      event.preventDefault();
      if (form.dataset.cfForm === "permissions") {
        void submitPermissions(form).catch(error => {
          setStatus(error?.message || "The settings could not be saved.", "error");
        });
      }
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && isOpen && !settingsModal.hidden) {
        closeSettingsModal();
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
      "societyRoom/nominations",
      "societyRoom/selections",
      "societyRoom/circleOfFate/bookClaims",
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
    closeSettingsModal();
    document.getElementById("circleOfFateSetup").hidden = true;
    document.getElementById("circleOfFateSettingsForm").hidden = true;
    setStatus("");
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
    repository = createRepositoryFor(clubId, operation.uid);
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

  async function runCircleAction(clubId, callback) {
    const operation = getCircleContext();
    if (!operation?.valid?.() || !clubId || operation.clubId !== clubId ||
        !/^v2_[A-Za-z0-9_-]{1,124}$/.test(clubId)) {
      throw new Error("Open a verified V2 Reading Circle before changing Circle of Fate.");
    }
    const repo = createRepositoryFor(clubId, operation.uid);
    return callback(repo, operation);
  }

  window.addEventListener("message", event => {
    if (!isOpen || event.source !== frame.contentWindow ||
        event.origin !== location.origin ||
        event.data?.clubId !== context?.clubId) return;
    if (event.data?.type === "circle-of-fate:back") {
      close();
      showScreen("club");
    } else if (event.data?.type === "circle-of-fate:open-settings") {
      openSettingsModal();
    }
  });

  bindEvents();
  setStatus("");
  return {
    open,
    close,
    get isOpen() { return isOpen; },
    initializePermissions: clubId => runCircleAction(clubId, repo => repo.initializeDefaultPermissions()),
    savePermissions: (clubId, permissions) => {
      if (!validPermissions(permissions)) {
        return Promise.reject(new Error("Choose a valid setting for each Circle of Fate action."));
      }
      return runCircleAction(clubId, repo => repo.setPermissions(permissions));
    },
    releaseReservation: (clubId, bookId) => runCircleAction(clubId, repo => repo.unreserve(String(bookId))),
    beginQueuedRead: clubId => runCircleAction(clubId, repo => repo.beginQueuedRead()),
    finishCurrentRead: clubId => runCircleAction(clubId, repo => repo.finishCurrentRead()),
    confirmNomination: (clubId, nominationId) => runCircleAction(clubId, repo => repo.confirmNomination(nominationId)),
  };
}
