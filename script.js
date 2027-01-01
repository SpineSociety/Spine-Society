import { filterLibraryBooks, countLibraryBookStatuses } from "./library-view-state.mjs";
import {
  filterCircleBookmarks,
  getCircleReadKey,
  memberPortrait,
  normalizeCircleBookmark,
  renderSocietyCircleExperience,
  renderSocietyLoungeCircleCards
} from "./society-circle-experience.mjs";
import { createCircleFateHost } from "./circle-of-fate-production.mjs";
import { bookIdentity, unifiedEligibleBooks } from "./circle-fate-unified.mjs";
import { DEFAULT_PERMISSIONS, PERMISSION_ACTIONS, mayPerform } from "./circle-fate-domain.mjs";
import {
  DISCOVERY_INITIAL_LEDGE_COUNT,
  DISCOVERY_LEDGE_BATCH_COUNT,
  filterDiscoveryBooks,
  getDiscoveryBatchSize,
  getDiscoveryBooksPerLedge,
  getDiscoverySpineMetrics,
  groupDiscoveryBooks,
  toPersonalLibraryRecord
} from "./discovery-room.mjs";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence,
  sendEmailVerification,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref as firebaseRef,
  set,
  get,
  push,
  update,
  remove,
  onValue,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { createReaderBridge } from "./reader-bridge.mjs";
import { deletePersonalBookSafely } from "./reader-current-book-delete.mjs";
import {
  isSupportedAvatarStyle,
  isSupportedReaderAvatar,
  validateReaderDisplayName,
  validateReaderProfile
} from "./reader-profile-data.mjs";
import { isValidNewProfilePhotoDataUrl } from "./reader-profile-photo.mjs";
import { escapeHtml, safeImageUrl } from "./security-utils.mjs";
import { createPersonalShelves } from "./personal-shelves.mjs";
import { dimensionsV4 } from "./library-v4-appearance.mjs";
import { createPersonalLibrarySession, saveExistingPersonalBookPosition } from "./personal-library-session.mjs";
import { isExistingPersonalBook } from "./personal-library-session.mjs";
import { createShelfOfFate } from "./shelf-of-fate.mjs";
import { createLibraryArrangementSession } from "./library-arrangement-session.mjs";
import { createFriendshipSession, isFriendshipPermissionDenied, friendshipDiagnostic } from "./friendship-session.mjs";
import { createCircleSession, circleStep, CIRCLE_SESSION_ENDED } from "./circle-session.mjs";
import { markOptionalCircleListenerUnavailable } from "./circle-listener-policy.mjs";
import {
  classifyCircleMembershipRead,
  isVerifiedV2CircleOwner,
  isVersionedCircleId,
  resolveCircleIdAlias as resolveCircleAliasValue,
  routeCircleDatabasePath
} from "./circle-paths.mjs";
import {
  countVerifiedMembershipEntries,
  planStaleCircleCleanupPaths,
  readVerifiedCircleSummary
} from "./circle-membership-discovery.mjs";
import { readCircleWithVerifiedTokenRefresh } from "./circle-auth-read.mjs";
import {
  finishCircleInviteNavigation,
  resolveCircleInviteNavigation
} from "./circle-invite-navigation.mjs";
const productionFirebaseConfig = {
  apiKey: "AIzaSyBd88e6kcNUTytSkLy14uQq5-fQti4dawE",
  authDomain: "spine-society-b2a3c.firebaseapp.com",
  databaseURL: "https://spine-society-b2a3c-default-rtdb.firebaseio.com/",
  projectId: "spine-society-b2a3c",
  storageBucket: "spine-society-b2a3c.firebasestorage.app",
  messagingSenderId: "873293049506",
  appId: "1:873293049506:web:11e8406d7d6d38bfb8b1fb",
  measurementId: "G-FPB0PRLR5G"
};
const firebaseConfig = productionFirebaseConfig;
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
const database = getDatabase(app);
// Friends code/data remain preserved, but this release candidate performs no
// Friends reads or writes until the rules are verified and the feature is approved.
const FRIENDS_ACTIONS_ENABLED = false;
const ref = (databaseInstance, path) => firebaseRef(
  databaseInstance,
  databaseInstance === database ? routeCircleDatabasePath(path) : path
);
let currentUser = null;
let readerAccountGeneration = 0;
const discussionProfilePhotoCache = new Map();
let nookReadingState = { uid: null, book: null, books: [], status: "idle" };
let nookReadingSelection = null;
let libraryViewportInitialized = new WeakSet();
const readerRoom = createReaderBridge({
  subscribe: (path, callback, onError) => onValue(ref(database, path), callback, onError),
  profilePath: uid => "users/" + uid,
  formatName: value => publicDisplayName(value),
  notify: message => showToast(message, "info"),
  isPermissionDenied: isFriendshipPermissionDenied,
  onCurrentReading: renderNookCurrentlyReading,
});
let currentLibraryBooks = [];
let shelfOfFate = null;
let currentBookmarkBooks = [];
let selectedDiscoveryBookId = null;
let discoveryLedgeLimit = DISCOVERY_INITIAL_LEDGE_COUNT;
let discoveryBooksPerLedge = 0;
let discoveryOpeningTimers = [];
let discoveryRecordStatus = "";
const bookmarkAddInFlight = new Set();
let libraryArrangementSession = null;
let currentLibraryFilter = "All";
let currentLibrarySearch = "";
let currentCollectionBooks = [];
let currentClubBooks = [];
let currentClubOwner = null;
let currentClubId = null;
let currentCircleMembership = null;
let circleFateHost = null;
let currentMemberAvatarsHTML = "";
let pendingCircleAccessClubId = null;
let pendingCircleInviteNavigation = null;
let circleRequestRows = new Map();
let circleRequestListenerKeys = new Set();
let circleRequestRenderGeneration = 0;
let circleLeaveState = null;
let currentCircleRitualOwner = false;
let currentCircleRitualId = null;
let pendingCircleRitualPublish = null;
let pendingCircleRitualSuggestion = null;
let currentCircleRitualResponses = {};
let currentCircleRitualPrompt = null;
let currentCircleRitualSuggestions = {};
let circleRitualInFlight = null;
let circleRitualListenerState = null;
let societyCircleExperienceState = null;
let societyCirclePendingDrawId = null;
let societyCirclePendingArchiveBook = null;
let societyCircleAvailable = [];
let bookmarksUnsubscribe = null;
let bookmarksSessionToken = 0;
let avatarCropper = null;
let croppedAvatarDataUrl = "";
const appCreatorEmail = "kokakisan@gmail.com";
const loadingMessages = [
  "Opening Library...",

  "Turning Pages...",

  "Dusting the Shelves...",

  "Finding Your Next Read...",

  "Gathering Your Circle...",

  "Straightening the Bookmarks...",

  "Brewing a Cup of Tea...",

  "Lighting the Reading Lamp...",

  "Uncovering Hidden Stories...",

  "Reshelving Adventures..."
];
function canManageBook(book, type = "library") {
  if (!currentUser) return false;

  if (type === "library") {
    return true;
  }

  return (
    book.addedBy === currentUser.uid ||
    currentClubOwner === currentUser.uid ||
    currentUser.email === appCreatorEmail
  );
}
function clearCircleLeaveStatus() {
  circleLeaveState = null;
  const status = document.getElementById("circleLeaveStatus");
  status?.replaceChildren();
  if (status) status.hidden = true;
}

function clearCircleList() {
  clearCircleLeaveStatus();
  const loungeCount = document.getElementById("societyLoungeCircleCount");
  const loungeCountLabel = document.getElementById("societyLoungeCircleCountLabel");
  const loungeList = document.getElementById("societyLoungeCircleList");
  const invitationCount = document.getElementById("societyLoungeInvitationCount");
  const invitationCountLabel = document.getElementById("societyLoungeInvitationCountLabel");
  const invitationSection = document.getElementById("societyLoungeInvitationSection");
  if (loungeCount) loungeCount.textContent = "0";
  if (loungeCountLabel) loungeCountLabel.textContent = "reading circles";
  if (invitationCount) invitationCount.textContent = "0";
  if (invitationCountLabel) invitationCountLabel.textContent = "0 waiting";
  if (invitationSection) invitationSection.hidden = true;
  if (loungeList) loungeList.innerHTML = renderSocietyLoungeCircleCards([]);
  pendingCircleAccessClubId = null;
  const accessStatus = document.getElementById("circleAccessStatus");
  if (accessStatus) {
    accessStatus.replaceChildren();
    accessStatus.hidden = true;
  }
  document.getElementById("circleInvitationInbox")?.replaceChildren();
  circleRequestRows = new Map();
  circleRequestListenerKeys = new Set();
  circleRequestRenderGeneration++;
}

function markCircleListUnavailable(key) {
  if (key === "account-clubs") {
    const loungeCount = document.getElementById("societyLoungeCircleCount");
    const loungeCountLabel = document.getElementById("societyLoungeCircleCountLabel");
    const loungeList = document.getElementById("societyLoungeCircleList");
    if (loungeCount) loungeCount.textContent = "—";
    if (loungeCountLabel) loungeCountLabel.textContent = "verification unavailable";
    if (loungeList) {
      loungeList.innerHTML = `<p class="society-lounge-data-status">Your circle access could not be verified. Please refresh or check your account’s Circle access.</p>`;
    }
    return;
  }
  if (key === "circle-invitations") {
    const invitationCount = document.getElementById("societyLoungeInvitationCount");
    const invitationCountLabel = document.getElementById("societyLoungeInvitationCountLabel");
    const invitationSection = document.getElementById("societyLoungeInvitationSection");
    const inbox = document.getElementById("circleInvitationInbox");
    if (invitationCount) invitationCount.textContent = "—";
    if (invitationCountLabel) invitationCountLabel.textContent = "invitations unavailable";
    if (invitationSection) invitationSection.hidden = false;
    if (inbox) inbox.innerHTML = `<p class="society-lounge-data-status">Invitations could not be verified. Please refresh or check your account access.</p>`;
  }
}

function clearCircleDisplays() {
  // Only our own submitted leave may survive its expected access revocation.
  // Every other circle/account reset invalidates both retries and late UI work.
  if (!circleLeaveState?.closingOwnView) clearCircleLeaveStatus();
  currentClubBooks = [];
  currentCollectionBooks = [];
  currentClubOwner = null;
  currentCircleMembership = null;
  circleFateHost?.close();
  currentCircleRitualOwner = false;
  societyCircleExperienceState = null;
  societyCirclePendingDrawId = null;
  societyCirclePendingArchiveBook = null;
  document.getElementById("clubScreen")?.classList.remove("society-experience-active");
  const societyExperience = document.getElementById("societyCircleExperience");
  if (societyExperience) societyExperience.hidden = true;
  clearCircleRitualUI();
  currentMemberAvatarsHTML = "";
  circleRequestRows = new Map();
  circleRequestListenerKeys = new Set();
  circleRequestRenderGeneration++;
  window.currentClubId = null;
  window.currentClubName = null;
  window.currentNextRead = null;
  window.currentClubMemberCount = 0;
  window.lastPick = null;
  // Clear every circle surface, including off-screen panels and modal copies.
  for (const id of [
    "clubHero", "clubCollectionGrid", "nextReadArea", "booksReadList", "booksReadCount",
    "discussionList", "discussionListClub", "clubMemberPreview", "membersModalList",
    "memberList", "memberCheckinsList", "modalCheckinsPreview", "featuredReaderRow",
    "featuredReaderCount", "finishedBookModalContent", "finishedBookReviewsList",
    "finishedBookRatingSummary", "nookNextRead", "nookCurrentShelf",
    "randomizerBooksClub", "winnerClub", "marginaliaBookTitle", "marginaliaBookAuthor",
    "readingGoalDisplay", "readingDueDisplay", "readingDueCountdown", "modalGoalDisplay",
    "modalDueDisplay", "modalDueCountdown", "modalClubStatus", "modalClubStatusPercent",
    "clubProgressPercentText", "chapterCountText", "goalProgressPercent", "goalProgressMessage",
    "circleAccessManagement", "societyCircleExperience"
  ]) {
    document.getElementById(id)?.replaceChildren();
  }
  const circlePageTitle = document.getElementById("circlePageTitle");
  if (circlePageTitle) circlePageTitle.textContent = "Current Read";
  for (const id of ["discussionInput", "discussionInputClub", "checkInAmount",
    "finishedBookReviewInput", "totalChaptersInput", "modalTotalChaptersInput",
    "goalStartChapter", "goalEndChapter", "goalDueDateInput",
    "bookTitleClub", "bookAuthorClub", "bookImageClub", "bookGenreClub",
    "bookLengthCountClub", "bookSynopsisClub"]) {
    const input = document.getElementById(id);
    if (input) input.value = "";
  }
  let closedModal = false;
  for (const id of ["membersModal", "circleSettingsModal", "readingGoalModal",
    "finishedBookModal", "addCollectionBookModal", "societyExperienceDialog"]) {
    const modal = document.getElementById(id);
    if (modal?.tagName === "DIALOG") {
      if (modal.open && typeof modal.close === "function") {
        closedModal = true;
        modal.close();
      }
      // Native dialogs are hidden by their closed state. An inline
      // display:none survives showModal() and leaves the dialog invisible.
      modal.style.removeProperty("display");
      continue;
    }
    if (modal?.style.display === "flex") closedModal = true;
    if (modal) modal.style.display = "none";
  }
  // A circle book may also be open in the shared book/edit modal.
  if (typeof bookBeingEditedType !== "undefined" && bookBeingEditedType === "collection") {
    const modal = document.getElementById("editBookModal");
    if (modal) modal.style.display = "none";
    bookBeingEditedId = null;
    bookBeingEditedType = null;
    for (const id of ["editBookTitle", "editBookAuthor", "editBookGenre",
      "editBookLengthCount", "editBookSynopsis", "editBookImage"]) {
      const input = document.getElementById(id);
      if (input) input.value = "";
    }
    closedModal = true;
  }
  const bookModal = document.getElementById("bookModal");
  if (bookModal?.dataset.circleView === "true") {
    bookModal.style.display = "none";
    document.getElementById("bookModalBody")?.replaceChildren();
    delete bookModal.dataset.circleView;
    closedModal = true;
  }
  if (closedModal) document.querySelector(".phone-frame")?.classList.remove("modal-open");
  const spin = document.getElementById("spinButtonClub");
  if (spin) spin.disabled = false;
  const fill = document.getElementById("clubProgressFill");
  if (fill) fill.style.width = "0%";
  const screen = document.getElementById("clubScreen");
  if (screen) screen.classList.remove("active");
}

const circleAuthRefreshes = new Map();
const circleAuthRecoveryAttempts = new WeakMap();
const circleOptionalReadNotices = new WeakSet();
function refreshVerifiedCircleUser(user) {
  if (!user?.uid || auth.currentUser?.uid !== user.uid) return Promise.resolve(false);
  const pending = circleAuthRefreshes.get(user.uid);
  if (pending) return pending;
  const refresh = (async () => {
    await user.reload();
    let refreshedUser = auth.currentUser;
    if (refreshedUser?.uid !== user.uid || refreshedUser.emailVerified !== true) return false;
    await refreshedUser.getIdToken(true);
    refreshedUser = auth.currentUser;
    return refreshedUser?.uid === user.uid && refreshedUser.emailVerified === true;
  })();
  circleAuthRefreshes.set(user.uid, refresh);
  refresh.then(
    () => { if (circleAuthRefreshes.get(user.uid) === refresh) circleAuthRefreshes.delete(user.uid); },
    () => { if (circleAuthRefreshes.get(user.uid) === refresh) circleAuthRefreshes.delete(user.uid); }
  );
  return refresh;
}

function claimCircleAuthRecovery(owner, key) {
  let attempts = circleAuthRecoveryAttempts.get(owner);
  if (!attempts) {
    attempts = new Set();
    circleAuthRecoveryAttempts.set(owner, attempts);
  }
  if (attempts.has(key)) return false;
  attempts.add(key);
  return true;
}

function circleUnavailable(view, error) {
  if (!circleSession.isViewCurrent(view)) return;
  if (circleLeaveState?.submitted && circleLeaveState.view === view &&
      isCircleLeaveCurrent(circleLeaveState)) {
    closeCircleForLeave(circleLeaveState);
    return;
  }
  circleSession.closeCircle(view);
  const membershipReadState = classifyCircleMembershipRead({error});
  if (membershipReadState === "read-failed") {
    showScreen("societyLounge");
    showToast("We couldn't verify this Circle right now. Your membership and saved history have not been removed. Try opening it again from the Society Lounge.", "error");
    return;
  }
  showScreen("nook");
  showToast("This circle is not available to this account.", "error");
}

function circleRecordsNeedRecovery(view) {
  if (!circleSession.isViewCurrent(view)) return;
  circleSession.closeCircle(view);
  showScreen("societyLounge");
  showToast("This Circle's records use an unsupported format. Nothing was changed; a safe recovery is needed before it can reopen.", "error");
}

const circleSession = createCircleSession({
  getUser:() => auth.currentUser,
  onReset:clearCircleDisplays,
  onAccountReset:clearCircleList,
  onError:(error, {owner, key, valid}) => {
    if (!valid()) return;
    if (owner.session && recoverCircleRitualRead(error, {owner, key, valid})) return;
    if (owner.session && markOptionalCircleListenerUnavailable({
      key,
      state: societyCircleExperienceState,
      circleId: owner.clubId,
      onUnavailable: renderSocietyCircleRoom,
    })) {
      if (key !== "society-room-annual-goal" && !circleOptionalReadNotices.has(owner)) {
        circleOptionalReadNotices.add(owner);
        showToast("Some Circle details are temporarily unavailable. Your Circle access remains intact.", "error");
      }
      return;
    }
    if (owner.session) {
      circleUnavailable(owner, error);
    }
    else if (isFriendshipPermissionDenied(error) &&
        ["account-clubs", "circle-invitations"].includes(key) &&
        claimCircleAuthRecovery(owner, key)) {
      const user = auth.currentUser;
      refreshVerifiedCircleUser(user).then(refreshed => {
        if (!refreshed || !circleSession.isCurrent(owner)) {
          markCircleListUnavailable(key);
          return;
        }
        if (key === "account-clubs") listenToUserClubs();
        else listenForCircleInvitations(owner);
      }).catch(() => markCircleListUnavailable(key));
    }
    else {
      if (key === "account-clubs" || key === "circle-invitations") {
        markCircleListUnavailable(key);
      } else {
        clearCircleList();
      }
    }
  }
});

function listenCircle(key, clubId, path, onSnapshot) {
  const view = circleSession.view;
  if (!circleSession.isActive(view) || view.clubId !== clubId) return;
  circleSession.listen(key, view,
    (next, fail) => onValue(ref(database, `clubs/${clubId}/${path}`), next, fail),
    onSnapshot);
}

circleFateHost = createCircleFateHost({
  database,
  ref,
  get,
  onValue,
  set,
  remove,
  runTransaction,
  update,
  getCircleContext: () => circleSession.capture({requireCircle:true}),
  listenCircle,
  stopListener: key => circleSession.stop(key),
  showScreen,
  notify: showToast,
});

async function runCircleOperation(action, accountOnly = false) {
  const operation = circleSession.capture({requireCircle:!accountOnly});
  if (!operation || currentUser?.uid !== operation.uid) return;
  try {
    return await action(operation);
  } catch (error) {
    if (error === CIRCLE_SESSION_ENDED) return;
    if (!operation.valid()) {
      return;
    }
    if (operation.view && !accountOnly) {
      if (circleSession.isViewCurrent(operation.view)) {
        showToast("This Circle action could not be completed. Check the current state before retrying.", "error");
      }
    }
    else {
      showToast("This circle operation could not be completed.", "error");
    }
  }
}

function showCircleAccessStatus(message, actionLabel = "", action = null) {
  const container = document.getElementById("circleAccessStatus");
  if (!container) return;
  container.replaceChildren();
  if (!message) {
    container.hidden = true;
    return;
  }
  const copy = document.createElement("p");
  copy.textContent = message;
  container.append(copy);
  if (actionLabel && typeof action === "function") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = actionLabel;
    button.addEventListener("click", action);
    container.append(button);
  }
  container.hidden = false;
}

function invitationRecordMatches(actual, expected) {
  return !!actual && actual.clubId === expected.clubId &&
    actual.issuedBy === expected.issuedBy &&
    actual.issuedAt === expected.issuedAt &&
    actual.status === expected.status &&
    Object.keys(actual).length === 4;
}

async function readOwnCanonicalMemberFields(clubId, uid, operation = null) {
  const base = `clubs/${clubId}/access/members/${uid}`;
  const read = path => {
    const action = () => get(ref(database, path));
    return operation ? circleStep(operation, action) : action();
  };
  const [roleSnapshot, joinedAtSnapshot, invitationIdSnapshot] = await Promise.all([
    read(`${base}/role`),
    read(`${base}/joinedAt`),
    read(`${base}/invitationId`),
  ]);
  return {
    role: roleSnapshot.val() ?? null,
    joinedAt: joinedAtSnapshot.val() ?? null,
    invitationId: invitationIdSnapshot.val() ?? null,
    exists: roleSnapshot.exists() || joinedAtSnapshot.exists() || invitationIdSnapshot.exists(),
  };
}

async function removeOwnCircleNavigationPointer(uid, pointerId, isCurrent) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(pointerId || "") || !isCurrent()) return false;
  await set(ref(database, `users/${uid}/clubs/${pointerId}`), null);
  return isCurrent();
}

async function removeStaleCircleMembershipIndex(uid, circleId, pointerIds, isCurrent) {
  if (!isCurrent() || !isVersionedCircleId(circleId)) return false;
  const [canonicalRole, indexSnapshot] = await Promise.all([
    get(ref(database, `clubs/${circleId}/access/members/${uid}/role`)),
    get(ref(database, `circleMembershipsV2/${uid}/${circleId}`)),
  ]);
  if (!isCurrent()) return false;
  if (canonicalRole.exists()) {
    throw new Error("Canonical Circle membership changed before stale cleanup.");
  }

  const paths = planStaleCircleCleanupPaths({
    uid,
    circleId,
    membershipIndex: indexSnapshot.val(),
    pointerIds,
  });
  if (paths.length) {
    const patch = Object.fromEntries(paths.map(path => [path, null]));
    await update(ref(database), patch);
  }
  return isCurrent();
}

async function circleNavigationPathsForLeave(uid, circleId, step) {
  const pointerSnapshot = await step(() =>
    get(ref(database, `users/${uid}/clubs`)));
  const pointers = pointerSnapshot.val() || {};
  const paths = new Set([`users/${uid}/clubs/${circleId}`]);
  for (const [pointerId, value] of Object.entries(pointers)) {
    if (value !== true || pointerId === circleId) continue;
    const canonicalId = await step(() => resolveCircleIdAlias(pointerId));
    if (canonicalId === circleId) {
      paths.add(`users/${uid}/clubs/${pointerId}`);
    }
  }
  return [...paths];
}

async function writeCircleStepOrConfirm(operation, path, value, isAcknowledged, readBack = null) {
  try {
    await circleStep(operation, () => set(ref(database, path), value));
    return true;
  } catch (error) {
    if (error === CIRCLE_SESSION_ENDED || !operation.valid()) throw error;
    const result = await circleStep(operation, () =>
      readBack ? readBack() : get(ref(database, path)));
    if (isAcknowledged(readBack ? result : result.val())) return true;
    throw error;
  }
}
async function writeNewCircleOrConfirm(operation, circleId, value) {
  const rootPath = `readerCirclesV2/${circleId}`;
  let rootWriteError = null;
  try {
    await circleStep(operation, () => set(ref(database, rootPath), value));
  } catch (error) {
    if (error === CIRCLE_SESSION_ENDED || !operation.valid()) throw error;
    rootWriteError = error;
  }
  const membership = {
    role: "owner",
    status: "active",
    joinedAt: value.createdAt,
  };
  try {
    await writeCircleStepOrConfirm(
      operation,
      `circleMembershipsV2/${operation.uid}/${circleId}`,
      membership,
      actual => actual?.role === "owner" &&
        actual?.status === "active" &&
        actual?.joinedAt === value.createdAt,
    );
  } catch (indexError) {
    throw rootWriteError || indexError;
  }
  return true;
}

function escapeHTML(value) {
  return escapeHtml(value);
}

function escapeAttr(value) {
  return escapeHTML(value).replaceAll("`", "&#096;");
}

function safeImageSource(value) {
  return safeImageUrl(value, window.location.href);
}

function profilePhotoForDisplay(profile) {
  if (profile?.avatar !== "photo") return "";
  return safeImageSource(profile.avatarPhoto || "") || "";
}

function isEmailShapedUsername(value) {
  return typeof value === "string" &&
    /@.*[.]/u.test(value.trim());
}

function publicDisplayName(value) {
  if (typeof value !== "string") return "Reader";
  const name = value.trim();
  return name && !isEmailShapedUsername(name) ? name : "Reader";
}

function initialsForReader(value) {
  const words = String(value || "").trim().split(/\s+/u).filter(Boolean);
  return words.slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase() || "?";
}

async function readPublicProfile(uid) {
  const [usernameSnapshot, displayNameSnapshot, avatarSnapshot, avatarStyleSnapshot, photoSnapshot] = await Promise.all([
    get(ref(database, `users/${uid}/username`)).catch(error => {
      // The candidate withholds legacy email-shaped aliases from other readers.
      // Do not treat unexpected failures as missing names.
      if (!isFriendshipPermissionDenied(error)) throw error;
      return { val: () => null };
    }),
    get(ref(database, `users/${uid}/displayName`)).catch(error => {
      // Older Reader Release 1 rules do not yet contain this optional field.
      if (!isFriendshipPermissionDenied(error)) throw error;
      return { val: () => null };
    }),
    get(ref(database, `users/${uid}/avatar`)),
    get(ref(database, `users/${uid}/avatarStyle`)).catch(error => {
      if (!isFriendshipPermissionDenied(error)) throw error;
      return { val: () => null };
    }),
    get(ref(database, `users/${uid}/avatarPhoto`)).catch(error => {
      if (!isFriendshipPermissionDenied(error)) throw error;
      return { val: () => null };
    })
  ]);
  const username = publicDisplayName(usernameSnapshot.val());
  const rawDisplayName = displayNameSnapshot.val();
  const displayName = typeof rawDisplayName === "string" &&
    rawDisplayName.trim() && !isEmailShapedUsername(rawDisplayName)
    ? rawDisplayName.trim()
    : username;
  const rawAvatar = avatarSnapshot.val();
  const rawPhoto = photoSnapshot.val();
  return {
    username,
    displayName,
    avatar: rawAvatar === "initials"
      ? initialsForReader(displayName)
      : typeof rawAvatar === "string" && rawAvatar ? rawAvatar : "",
    avatarStyle: isSupportedAvatarStyle(avatarStyleSnapshot.val())
      ? avatarStyleSnapshot.val() : "",
    avatarPhoto: safeImageSource(rawPhoto) || ""
  };
}

function escapeInlineJson(value) {
  return escapeHTML(JSON.stringify(value));
}

function reportFriendshipFailure(operation, error, acknowledgedSteps = 0) {
  const diagnostic = friendshipDiagnostic(operation, error, acknowledgedSteps);
  console[diagnostic.category === "unexpected" ? "error" : "warn"](
    "Spine Society friendship", diagnostic
  );
}
function friendshipMessage(container, text) {
  const message = document.createElement("p");
  message.className = "helper";
  message.textContent = text;
  container.replaceChildren(message);
}
function friendshipReadFailure(operation, error, valid, container, text) {
  const current = valid();
  if (current || !isFriendshipPermissionDenied(error)) reportFriendshipFailure(operation, error);
  if (current && container.isConnected) friendshipMessage(container, text);
}
const friendshipSession = createFriendshipSession({
  getUser: () => auth.currentUser,
  onReset: () => {
    for (const id of ["friendsList", "friendRequestsList", "readerProfileContent"]) {
      document.getElementById(id)?.replaceChildren();
    }
    const modal = document.getElementById("readerProfileModal");
    if (modal) modal.style.display = "none";
  },
  onUnexpected: operation => reportFriendshipFailure(operation, new Error("Internal friendship failure"))
});

window.showScreen = showScreen;
function showScreen(screenName) {
  if (screenName !== "circleOfFate" && circleFateHost?.isOpen) circleFateHost.close();
  if (screenName !== "societyLounge") nookCircleDialogController?.close();
  const libraryView = screenName === "bookmarks" ? "bookmarks"
    : screenName === "collection" ? "collection"
      : null;
  const activeScreenName = libraryView ? "collection" : screenName;
  document.querySelectorAll(".screen").forEach(screen => screen.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(button => {
    button.classList.remove("active");
    button.removeAttribute("aria-current");
  });
  const isDiscoveryRoom = libraryView === "bookmarks";
  document.getElementById("collectionPane")?.toggleAttribute("hidden", isDiscoveryRoom);
  const discoveryRoom = document.getElementById("bookmarksScreen");
  discoveryRoom?.toggleAttribute("hidden", !isDiscoveryRoom);
  discoveryRoom?.classList.toggle("active", isDiscoveryRoom);
  document.getElementById("collectionScreen")?.classList.toggle("discovery-room-active", isDiscoveryRoom);
  document.getElementById("mainApp")?.classList.toggle("phase4d-discovery-only", isDiscoveryRoom);
  if (isDiscoveryRoom) requestAnimationFrame(refreshDiscoveryLayout);
  else closeDiscoveryDialog({ restoreFocus: false });

  const screen = document.getElementById(activeScreenName + "Screen");
  if (screen) {
    screen.classList.add("active");
    if (["nook", "collection", "societyLounge", "club", "circleOfFate"].includes(activeScreenName)) screen.scrollTop = 0;
    if (libraryView === "collection") requestAnimationFrame(() => {
      const viewport = screen.querySelector(".personal-shelf-viewport");
      // Inactive screens are display:none. Measure only after first reveal,
      // rather than consuming the shelf's initial scroll while it has no size.
      if (screen.classList.contains("active") && viewport?.clientHeight &&
          !libraryViewportInitialized.has(viewport)) {
        viewport.scrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        libraryViewportInitialized.add(viewport);
      }
    });
  }
  if (["societyLounge", "club"].includes(activeScreenName)) {
    const root = document.documentElement;
    const previousScrollBehavior = root.style.scrollBehavior;
    const scrollTargets = [
      screen,
      document.getElementById("mainApp"),
      document.querySelector(".app-content"),
      document.scrollingElement,
      document.body
    ].filter(Boolean);
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    for (const target of scrollTargets) target.scrollTop = 0;
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      for (const target of scrollTargets) {
        if (target.isConnected) target.scrollTop = 0;
      }
      root.style.scrollBehavior = previousScrollBehavior;
    });
  }

  const navigationTab = libraryView || ["societyLounge", "club", "circleOfFate"].includes(activeScreenName)
    ? "nook"
    : activeScreenName;
  const tab = document.getElementById(navigationTab + "Tab");
  if (tab) {
    tab.classList.add("active");
    tab.setAttribute("aria-current", "page");
  }

  if (libraryView) {
    const eyebrow = document.getElementById("phase4d-library-eyebrow");
    if (eyebrow) {
      eyebrow.textContent = libraryView === "bookmarks"
        ? "A RECORD OF WHAT WE FIND"
        : "A record of what stays";
    }
    const pageTitle = document.getElementById("phase4d-library-page-title");
    pageTitle?.toggleAttribute("hidden", libraryView !== "bookmarks");
    const subtitle = document.getElementById("phase4d-library-subtitle");
    if (subtitle) {
      subtitle.textContent = libraryView === "bookmarks"
        ? "Stories discovered in the libraries of others."
        : "A personal catalogue, in its own quiet corner.";
    }
    const topCount = document.getElementById("phase3g-book-count");
    if (topCount) {
      const countElement = document.getElementById(
        libraryView === "bookmarks" ? "libraryBookmarksTabCount" : "libraryCollectionTabCount"
      );
      const count = Number(countElement?.textContent || 0);
      if (libraryView === "bookmarks") setSavedDiscoveryCount(topCount, count);
      else topCount.textContent = `${count} ${count === 1 ? "VOLUME" : "VOLUMES"}`;
    }

    document.querySelectorAll(".phase3g-collection-tabs [data-library-view]").forEach((button) => {
        const selected = button.dataset.libraryView === libraryView;
        button.classList.toggle("is-active", selected);
        if (selected) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    });
  }

  if (libraryView) {
    screen?.scrollTo({ top: 0, behavior: "smooth" });
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}
window.showLibraryView = function (viewName) {
  const view = viewName === "bookmarks" ? "bookmarks" : "collection";
  showScreen(view);
};
let nookCircleDialogController = null;
function getNookCircleDialogController() {
  if (nookCircleDialogController) return nookCircleDialogController;
  const form = document.getElementById("societyLoungeCircleForm");
  const button = document.getElementById("societyLoungeCircleToggle");
  const sections = form?.querySelectorAll(".nook-circle-form-section");
  if (!form || !button || !sections || sections.length !== 2) return null;

  const dialog = document.createElement("dialog");
  dialog.id = "nookCircleDialog";
  dialog.className = "nook-circle-dialog";
  dialog.setAttribute("aria-labelledby", "nookCircleDialogTitle");
  const header = document.createElement("header");
  header.className = "nook-circle-dialog-header";
  const title = document.createElement("h2");
  title.id = "nookCircleDialogTitle";
  title.textContent = "Your Circles";
  const headerActions = document.createElement("div");
  headerActions.className = "nook-circle-dialog-header-actions";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "nook-circle-dialog-back";
  back.textContent = "Back";
  back.hidden = true;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "nook-circle-dialog-close";
  close.setAttribute("aria-label", "Close circle options");
  close.textContent = "×";
  headerActions.append(back, close);
  header.append(title, headerActions);

  const chooser = document.createElement("div");
  chooser.className = "nook-circle-dialog-chooser";
  const prompt = document.createElement("p");
  prompt.textContent = "Choose how you would like to read together.";
  const createChoice = document.createElement("button");
  createChoice.type = "button";
  createChoice.className = "nook-circle-dialog-choice";
  createChoice.textContent = "Create a Circle";
  const joinChoice = document.createElement("button");
  joinChoice.type = "button";
  joinChoice.className = "nook-circle-dialog-choice";
  joinChoice.textContent = "Join a Circle";
  chooser.append(prompt, createChoice, joinChoice);

  const divider = form.querySelector(".nook-circle-form-divider");
  const createSection = sections[0];
  const joinSection = sections[1];
  dialog.append(header, chooser, form);
  document.body.append(dialog);
  button.setAttribute("aria-controls", dialog.id);

  function choose(state) {
    const selection = state === "create" || state === "join" ? state : null;
    chooser.hidden = Boolean(selection);
    back.hidden = !selection;
    title.textContent = selection === "create"
      ? "Create a Circle"
      : selection === "join" ? "Join a Circle" : "Your Circles";
    createSection.hidden = selection !== "create";
    joinSection.hidden = selection !== "join";
    if (divider) divider.hidden = true;
    if (!selection) {
      requestAnimationFrame(() => createChoice.focus({ preventScroll: true }));
      return;
    }
    const input = selection === "create"
      ? document.getElementById("newClubName")
      : document.getElementById("joinClubId");
    requestAnimationFrame(() => input?.focus({ preventScroll: true }));
  }

  function closeDialog() {
    if (!dialog.open && !dialog.hasAttribute("open")) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
    finishClose();
  }

  function finishClose() {
    form.classList.remove("show");
    button.setAttribute("aria-expanded", "false");
    clearDismissedCircleInviteNavigation();
  }

  createChoice.addEventListener("click", () => choose("create"));
  joinChoice.addEventListener("click", () => choose("join"));
  back.addEventListener("click", () => choose(null));
  close.addEventListener("click", closeDialog);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeDialog();
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open && !dialog.hasAttribute("open")) finishClose();
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) closeDialog();
  });
  nookCircleDialogController = {
    isOpen: () => dialog.open || dialog.hasAttribute("open"),
    open(state, event) {
      if (!event?.isTrusted || event.type !== "click" ||
          !isSocietyLoungeInteractive()) return false;
      choose(state);
      form.classList.add("show");
      button.setAttribute("aria-expanded", "true");
      if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
      else if (!dialog.open && !dialog.hasAttribute("open")) {
        dialog.setAttribute("open", "");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
      }
      return true;
    },
    close: closeDialog,
  };
  button.addEventListener("click", event => {
    if (!event.isTrusted || !isSocietyLoungeInteractive()) return;
    if (nookCircleDialogController.isOpen()) {
      nookCircleDialogController.close();
      return;
    }
    const inviteCode = document.getElementById("joinClubId")?.value.trim();
    nookCircleDialogController.open(inviteCode ? "join" : null, event);
  });
  return nookCircleDialogController;
}
function clearDismissedCircleInviteNavigation() {
  finishCircleInviteNavigationState("dismissed");
}
function clearConsumedCircleInviteNavigation() {
  finishCircleInviteNavigationState("consumed");
}
function finishCircleInviteNavigationState(status) {
  const pending = pendingCircleInviteNavigation;
  pendingCircleAccessClubId = null;
  showCircleAccessStatus("");
  if (!pending) return;
  const input = document.getElementById("joinClubId");
  if (input?.value === pending.rawValue) input.value = "";
  const finished = finishCircleInviteNavigation({
    href: window.location.href,
    historyState: window.history.state,
    rawValue: pending.rawValue,
    status,
  });
  if (finished.changed) {
    window.history.replaceState(
      finished.historyState,
      "",
      `${new URL(finished.href).pathname}${new URL(finished.href).search}${new URL(finished.href).hash}`
    );
  }
  pendingCircleInviteNavigation = null;
  setCircleInviteReviewAction(false);
}
function isSocietyLoungeInteractive() {
  const lounge = document.getElementById("societyLoungeScreen");
  const app = document.getElementById("mainApp");
  const authScreen = document.getElementById("authScreen");
  return Boolean(lounge?.classList.contains("active") && app && authScreen &&
    getComputedStyle(app).display !== "none" &&
    getComputedStyle(authScreen).display === "none");
}
function setCircleInviteReviewAction(isPending) {
  const button = document.getElementById("societyLoungeCircleToggle");
  const label = button?.querySelector("[data-circle-toggle-label]");
  if (!button || !label) return;
  label.textContent = isPending ? "Review invitation" : "Create or join";
  if (isPending) button.setAttribute("aria-label", "Review Circle invitation");
  else button.removeAttribute("aria-label");
}
getNookCircleDialogController();
window.showClubRoomTab = function (tabName) {
  document.getElementById("clubScreen")?.classList.remove("society-experience-active");
  const experience = document.getElementById("societyCircleExperience");
  if (experience) experience.hidden = true;
  document.querySelectorAll(".club-room-panel").forEach(panel => {
    panel.classList.remove("active");
  });

  const panel = document.getElementById(tabName + "Panel");

  if (panel) {
    panel.classList.add("active");
  }
};
document.getElementById("nookTab").addEventListener("click", () => showScreen("nook"));
document.getElementById("randomizerTab").addEventListener("click", () => showScreen("randomizer"));
document.getElementById("stacksTab").addEventListener("click", () => showScreen("stacks"));
document.getElementById("reflectionTab").addEventListener("click", () => showScreen("reflection"));
document.getElementById("profileTab").addEventListener("click", () => showScreen("profile"));

window.signUpWithEmail = async function () {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  if (!validateLoginInputs()) return;

  let createdUser = null;

  try {
    await setPersistence(auth, browserLocalPersistence);

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );
    createdUser = userCredential.user;

    try {
      await sendEmailVerification(createdUser, {
        url: window.location.origin + window.location.pathname,
        handleCodeInApp: false
      });
    } catch (emailError) {
      const resendBtn = document.getElementById("resendVerificationBtn");
      if (resendBtn) resendBtn.style.display = "block";

      let signedOut = false;
      try {
        await signOutWithLibraryCleanup();
        signedOut = true;
      } catch (signOutError) {
        console.error("Could not sign out after verification email failure:", signOutError);
      }

      showToast(
        signedOut
          ? "Your account was created, but the verification email could not be sent. Sign in with the same email and password, then choose Resend Verification Email. Do not create another account."
          : "Your account was created, but the verification email could not be sent. Choose Resend Verification Email below to try again. Do not create another account.",
        "error"
      );
      return;
    }

    await signOutWithLibraryCleanup();

    const authScreen = document.getElementById("authScreen");
    const mainApp = document.getElementById("mainApp");
    const mainNav = document.getElementById("mainNav");

    authScreen.style.display = "block";
    mainApp.style.display = "none";
    mainNav.style.display = "none";

    showToast(
      "Verification email sent. Please check your inbox, then sign in.",
      "success"
    );

    const resendBtn = document.getElementById("resendVerificationBtn");

    if (resendBtn) {
      resendBtn.style.display = "block";
    }
  } catch (error) {
    if (error?.code === "auth/email-already-in-use") {
      const resendBtn = document.getElementById("resendVerificationBtn");
      if (resendBtn) resendBtn.style.display = "block";
      showToast(
        "An account already exists with this email. Sign in and choose Resend Verification Email if it is not verified; no new account was created.",
        "error"
      );
      return;
    }

    if (createdUser && auth.currentUser?.uid === createdUser.uid) {
      try {
        await signOutWithLibraryCleanup();
      } catch (signOutError) {
        console.error("Could not sign out after registration failure:", signOutError);
      }
    }
    showToast(getAuthErrorMessage(error), "error");
  }
};
function validateLoginInputs() {
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const emailWarning = document.getElementById("emailWarning");
  const passwordWarning = document.getElementById("passwordWarning");

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  let isValid = true;

  emailInput.classList.remove("input-error", "input-shake");
  passwordInput.classList.remove("input-error", "input-shake");

  emailWarning.textContent = "";
  passwordWarning.textContent = "";

  const emailLooksValid =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (!email) {
    emailWarning.textContent = "Enter your email.";
    emailInput.classList.add("input-error", "input-shake");
    isValid = false;
  } else if (!emailLooksValid) {
    emailWarning.textContent = "Enter a valid email address.";
    emailInput.classList.add("input-error", "input-shake");
    isValid = false;
  }

  if (!password) {
    passwordWarning.textContent = "Enter your password.";
    passwordInput.classList.add("input-error", "input-shake");
    isValid = false;
  } else if (password.length < 6) {
    passwordWarning.textContent = "Password must be at least 6 characters.";
    passwordInput.classList.add("input-error", "input-shake");
    isValid = false;
  }

  setTimeout(() => {
    emailInput.classList.remove("input-shake");
    passwordInput.classList.remove("input-shake");
  }, 320);

  return isValid;
}
function setupLiveLoginValidation() {
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const emailWarning = document.getElementById("emailWarning");
  const passwordWarning = document.getElementById("passwordWarning");

  if (!emailInput || !passwordInput || !emailWarning || !passwordWarning) return;

  emailInput.addEventListener("input", () => {
    const email = emailInput.value.trim();
    const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    emailInput.classList.remove("input-error");
    emailWarning.textContent = "";

    if (email && !emailLooksValid) {
      emailInput.classList.add("input-error");
      emailWarning.textContent = "Enter a valid email address.";
    }
  });

  passwordInput.addEventListener("input", () => {
    const password = passwordInput.value;

    passwordInput.classList.remove("input-error");
    passwordWarning.textContent = "";

    if (password && password.length < 6) {
      passwordInput.classList.add("input-error");
      passwordWarning.textContent = "Password must be at least 6 characters.";
    }
  });
}

setupLiveLoginValidation();

/* ==========================================
   SPINE SOCIETY ENTRANCE
   Keep login inactive until cover is opened
========================================== */

const societyEntrance =
  document.getElementById("societyEntrance");

const societyEntranceButton =
  document.getElementById("societyEntranceButton");

const loginEmail =
  document.getElementById("loginEmail");

const loginPassword =
  document.getElementById("loginPassword");


function unlockSpineSocietyLogin() {
  if (loginEmail) {
    loginEmail.disabled = false;
  }

  if (loginPassword) {
    loginPassword.disabled = false;
  }
}


if (societyEntranceButton && societyEntrance) {
  societyEntranceButton.addEventListener("click", () => {

    societyEntranceButton.disabled = true;

    societyEntrance.classList.add("is-opening");

    window.setTimeout(() => {
      unlockSpineSocietyLogin();
      societyEntrance.style.display = "none";
    }, 1150);

  });
}
window.loginWithEmail = async function () {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  if (!validateLoginInputs()) return;

  showLibraryLoader();

  try {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    hideLibraryLoader();
    showToast(getAuthErrorMessage(error), "error");
  }
};

window.loginWithGoogle = async function () {
  showLibraryLoader();

  try {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithPopup(auth, provider);
  } catch (error) {
    hideLibraryLoader();
    showToast(getAuthErrorMessage(error), "error");
  }
};
window.openForgotPasswordModal = function () {
  const modal = document.getElementById("forgotPasswordModal");
  const loginCard = document.querySelector(".reading-journal-card");

  if (modal) modal.style.display = "flex";
  if (loginCard) loginCard.classList.add("login-card-blur");
};

window.closeForgotPasswordModal = function () {
  const modal = document.getElementById("forgotPasswordModal");
  const loginCard = document.querySelector(".reading-journal-card");

  if (modal) modal.style.display = "none";
  if (loginCard) loginCard.classList.remove("login-card-blur");
};

window.sendPasswordReset = async function () {
  const resetEmail = document.getElementById("resetEmail").value.trim();
  const loginEmail = document.getElementById("loginEmail").value.trim();

  const email = resetEmail || loginEmail;

  if (!email) {
    showToast("Enter your email first.", "error");
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email, {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: false
    });

    showToast("Password reset email sent. Check your inbox.", "success");
    closeForgotPasswordModal();
  } catch (error) {
    showToast(getAuthErrorMessage(error), "error");
  }
};
window.resendVerificationEmail = async function () {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const resendBtn = document.getElementById("resendVerificationBtn");

  if (!validateLoginInputs()) return;

  try {
    await setPersistence(auth, browserLocalPersistence);

    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (userCredential.user.emailVerified) {
      showToast("Your email is already verified. You can sign in.", "success");
      await signOutWithLibraryCleanup();
      return;
    }

    await sendEmailVerification(userCredential.user, {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: false
    });

    await signOutWithLibraryCleanup();

    showToast("Verification email resent. Please check your inbox.", "success");

    if (resendBtn) {
      resendBtn.disabled = true;
      resendBtn.textContent = "Resend available in 60s";

      setTimeout(() => {
        resendBtn.disabled = false;
        resendBtn.textContent = "Resend Verification Email";
      }, 60000);
    }
  } catch (error) {
    showToast(getAuthErrorMessage(error), "error");
  }
};
window.logoutUser = async function () {
  const button = document.getElementById("readerLogoutButton");
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
  }
  try {
    await signOutWithLibraryCleanup();
    return true;
  } catch {
    showToast("Unable to log out. Please try again.", "error");
    return false;
  } finally {
    if (button) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }
};
document.getElementById("readerLogoutButton")?.addEventListener("click", () => {
  void window.logoutUser();
});

window.saveUsername = async function () {
  if (!currentUser) return { ok: false, message: "Please log in first." };

  const username = document.getElementById("usernameInput").value.trim();
  if (!username) return { ok: false, message: "Enter a Reader Alias." };
  if (isEmailShapedUsername(username)) {
    return { ok: false, message: "Choose a Reader Alias that is not an email address." };
  }

  await update(ref(database, "users/" + currentUser.uid), {
    username,
    email: currentUser.email || "",
    updatedAt: Date.now()
  });

  document.getElementById("currentUsername").textContent = "Reader Alias: " + username;
  return { ok: true, username };
};


window.saveAvatar = async function () {
  if (!currentUser) return { ok: false, message: "Please log in first." };

  const avatar = document.getElementById("avatarInput").value;
  if (!avatar) return { ok: false, message: "Choose one of the listed avatars first." };

  await update(ref(database, "users/" + currentUser.uid), {
    avatar,
    updatedAt: Date.now()
  });

  document.getElementById("currentAvatar").textContent =
    "Current Avatar: " + avatar;

  return { ok: true, avatar };
};

window.saveReaderProfileDraft = async function ({
  username,
  displayName,
  avatar,
  avatarStyle,
  photoDataUrl = "",
  expectedUid,
  updateAvatar = true,
  updateAvatarStyle = false,
  updateDisplayName = false,
  readerProfile,
} = {}) {
  if (!currentUser || !expectedUid || currentUser.uid !== expectedUid ||
      currentUser.emailVerified !== true) {
    return { ok: false, message: "The signed-in reader changed. Reopen the editor and try again." };
  }
  if (typeof username !== "string" || !username.trim() || username.trim().length > 80 ||
      isEmailShapedUsername(username)) {
    return { ok: false, message: "Enter a valid Reader Alias." };
  }
  let validatedDisplayName;
  if (updateDisplayName) {
    validatedDisplayName = validateReaderDisplayName(displayName);
    if (!validatedDisplayName.ok) {
      return { ok: false, message: validatedDisplayName.message };
    }
  }
  if (updateAvatar) {
    if (avatar === "photo") {
      if (!isValidNewProfilePhotoDataUrl(photoDataUrl)) {
        return { ok: false, message: "Choose a valid photo before saving." };
      }
    } else if (!isSupportedReaderAvatar(avatar)) {
      return { ok: false, message: "Choose a supported preset avatar." };
    }
    if (updateAvatarStyle && !isSupportedAvatarStyle(avatarStyle)) {
      return { ok: false, message: "Choose one of the supported avatar colors." };
    }
  }
  if (photoDataUrl && (!updateAvatar || avatar !== "photo" ||
      !isValidNewProfilePhotoDataUrl(photoDataUrl))) {
    return { ok: false, message: "Choose a valid photo before saving." };
  }

  let validatedReaderProfile;
  if (readerProfile !== undefined) {
    const librarySnapshot = await get(ref(database, `users/${expectedUid}/library`));
    if (currentUser?.uid !== expectedUid) {
      return { ok: false, message: "The signed-in reader changed. Reopen the editor and try again." };
    }
    const library = librarySnapshot.val() || {};
    const validation = validateReaderProfile(readerProfile, new Set(Object.keys(library)));
    if (!validation.ok) return { ok: false, message: validation.message };
    validatedReaderProfile = validation.value;
  }

  const patch = { username: username.trim() };
  if (updateDisplayName && validatedDisplayName) patch.displayName = validatedDisplayName.value;
  if (updateAvatar) {
    patch.avatar = avatar;
    patch.avatarPhoto = avatar === "photo" ? photoDataUrl : null;
    if (updateAvatarStyle) patch.avatarStyle = avatarStyle;
  }
  if (validatedReaderProfile) patch.readerProfile = validatedReaderProfile;
  patch.updatedAt = Date.now();
  if (currentUser?.uid !== expectedUid || currentUser.emailVerified !== true) {
    return { ok: false, message: "The signed-in reader changed. Reopen the editor and try again." };
  }
  await update(ref(database, "users/" + expectedUid), patch);
  if (currentUser?.uid !== expectedUid || currentUser.emailVerified !== true) {
    return { ok: false, message: "The account changed while saving. Reopen the editor to confirm its current state." };
  }
  if (updateAvatar) discussionProfilePhotoCache.delete(expectedUid);
  document.getElementById("currentUsername").textContent = "Reader Alias: " + username.trim();
  if (validatedDisplayName) {
    document.getElementById("nookReaderName").textContent = validatedDisplayName.value;
  }
  if (updateAvatar) {
    document.getElementById("currentAvatar").textContent =
      avatar === "photo" ? "Saved profile photo" : "Saved avatar: " + avatar;
  }
  return {
    ok: true,
    username: username.trim(),
    ...(validatedDisplayName ? { displayName: validatedDisplayName.value } : {}),
    ...(updateAvatar ? { avatar } : {}),
    ...(updateAvatarStyle ? { avatarStyle } : {}),
    ...(photoDataUrl ? { avatarPhoto: photoDataUrl } : {}),
    ...(updateAvatar && avatar !== "photo" ? { avatarPhoto: "" } : {}),
  };
};

async function ensureUserRecord(user) {
  await update(ref(database, "users/" + user.uid), {
    email: user.email || "",
    updatedAt: Date.now()
  });
}

function listenToUserClubs() {
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid) return;
  const uid = user.uid;
  const account = circleSession.current;
  if (!circleSession.isCurrent(account)) return;
  circleSession.listen("account-clubs", account,
    (next, fail) => onValue(ref(database, `circleMembershipsV2/${uid}`), next, fail),
    async (snapshot, valid) => {
    const isCurrent = () => valid() && currentUser?.uid === uid;
    const index = snapshot.val() || {};
    let indexedCount = countVerifiedMembershipEntries(index);
    const clubIds = Object.keys(index).filter(isVersionedCircleId);
    let navigationPointers = {};
    let navigationReadFailed = false;
    try {
      const pointerSnapshot = await get(ref(database, `users/${uid}/clubs`));
      if (!isCurrent()) return;
      navigationPointers = pointerSnapshot.val() || {};
    } catch {
      navigationReadFailed = true;
    }
    const loungeCount = document.getElementById("societyLoungeCircleCount");
    const loungeCountLabel = document.getElementById("societyLoungeCircleCountLabel");
    const loungeList = document.getElementById("societyLoungeCircleList");
    if (!isCurrent()) return;

    const loungeCards = [];
    let membershipAccessIncomplete = navigationReadFailed;
    const seenPointerCircles = new Set();
    const legacyPointersByCircle = new Map();
    for (const [pointerId, value] of Object.entries(navigationPointers)) {
      if (value && typeof value === "object" && value.status === "creating") continue;
      if (value !== true) continue;
      try {
        const canonicalId = await resolveCircleIdAlias(pointerId);
        if (!isCurrent()) return;
        if (!canonicalId) {
          membershipAccessIncomplete = true;
          continue;
        }
        if (pointerId !== canonicalId) {
          const legacyPointers = legacyPointersByCircle.get(canonicalId) || [];
          legacyPointers.push(pointerId);
          legacyPointersByCircle.set(canonicalId, legacyPointers);
        }
        if (seenPointerCircles.has(canonicalId)) continue;
        seenPointerCircles.add(canonicalId);
        let membership = index[canonicalId];
        if (membership === undefined) {
          const canonicalFields = await readOwnCanonicalMemberFields(canonicalId, uid);
          if (!isCurrent()) return;
          if (!canonicalFields.exists && !canonicalFields.role) {
            await removeOwnCircleNavigationPointer(uid, pointerId, isCurrent);
            if (!isCurrent()) return;
            continue;
          }
          if (["owner", "member"].includes(canonicalFields.role)) {
            const fieldsValid =
              (canonicalFields.joinedAt === null ||
                (Number.isFinite(canonicalFields.joinedAt) && canonicalFields.joinedAt >= 0)) &&
              (canonicalFields.role === "owner" ||
                canonicalFields.invitationId === null ||
                (typeof canonicalFields.invitationId === "string" &&
                  /^[A-Za-z0-9_-]{8,64}$/.test(canonicalFields.invitationId)));
            if (!fieldsValid) {
              membershipAccessIncomplete = true;
              continue;
            }
            const proposed = {
              role: canonicalFields.role,
              status: "active",
              ...(canonicalFields.joinedAt !== null
                ? { joinedAt: canonicalFields.joinedAt }
                : {}),
              ...(canonicalFields.role === "member" &&
                  canonicalFields.invitationId !== null
                ? { invitationId: canonicalFields.invitationId }
                : {}),
            };
            try {
              await set(
                ref(database, `circleMembershipsV2/${uid}/${canonicalId}`),
                proposed,
              );
              if (!isCurrent()) return;
              const confirmation = await get(ref(
                database,
                `circleMembershipsV2/${uid}/${canonicalId}`,
              ));
              if (!isCurrent()) return;
              membership = confirmation.val();
              if (membership?.status !== "active" ||
                  membership?.role !== canonicalFields.role ||
                  (membership?.joinedAt ?? null) !== canonicalFields.joinedAt ||
                  (membership?.invitationId ?? null) !==
                    (canonicalFields.role === "member"
                      ? canonicalFields.invitationId
                      : null)) {
                membershipAccessIncomplete = true;
                continue;
              }
              index[canonicalId] = membership;
              if (!clubIds.includes(canonicalId)) clubIds.push(canonicalId);
              indexedCount = countVerifiedMembershipEntries(index);
            } catch {
              membershipAccessIncomplete = true;
              continue;
            }
          }
        }
        if (membership?.status !== "active" ||
            !["owner", "member"].includes(membership?.role)) {
          membershipAccessIncomplete = true;
        }
      } catch {
        membershipAccessIncomplete = true;
      }
    }
    for (const clubId of clubIds) {
      try {
        const circle = await readCircleWithVerifiedTokenRefresh({
          user,
          isCurrentUser: activeUid => activeUid === uid && isCurrent() &&
            auth.currentUser?.uid === uid && circleSession.isCurrent(account),
          refreshAuth: refreshVerifiedCircleUser,
          read: () => readVerifiedCircleSummary({
            circleId: clubId,
            uid,
            isCurrent,
            readMembership: () => get(
              ref(database, `circleMembershipsV2/${uid}/${clubId}`)
            ),
            readCanonicalRole: () => get(
              ref(database, `clubs/${clubId}/access/members/${uid}/role`)
            ),
            readOwner: () => get(
              ref(database, `clubs/${clubId}/access/ownerUid`)
            ),
            readName: () => get(ref(database, `clubs/${clubId}/name`)),
          }),
        });
        if (!isCurrent() || circle?.kind === "stale") return;
        if (circle?.kind === "canonical-membership-missing") {
          if (index[clubId]?.role !== "member") {
            membershipAccessIncomplete = true;
            continue;
          }
          try {
            const legacyPointers = legacyPointersByCircle.get(clubId) || [];
            if (!await removeStaleCircleMembershipIndex(
              uid,
              clubId,
              legacyPointers,
              isCurrent,
            )) return;
            delete index[clubId];
            indexedCount = countVerifiedMembershipEntries(index);
          } catch {
            membershipAccessIncomplete = true;
          }
          if (!isCurrent()) return;
          continue;
        }
        if (circle?.kind !== "verified") {
          membershipAccessIncomplete = true;
          continue;
        }
        for (const pointerId of legacyPointersByCircle.get(clubId) || []) {
          try {
            await removeOwnCircleNavigationPointer(uid, pointerId, isCurrent);
          } catch {
            membershipAccessIncomplete = true;
          }
          if (!isCurrent()) return;
        }
        loungeCards.push({ id: clubId, name: circle.name, memberCount: null });
      } catch (error) {
        membershipAccessIncomplete = true;
        if (!isFriendshipPermissionDenied(error)) {
          console.error("Circle list read failed.");
        }
      }
      if (!isCurrent()) return;
    }

    if (!isCurrent()) return;
    const pendingSetupCount = Object.values(navigationPointers).filter(value =>
      value && typeof value === "object" && value.status === "creating"
    ).length;
    if (indexedCount.complete && indexedCount.count === 0 &&
        pendingSetupCount > 0 && !membershipAccessIncomplete) {
      societyCircleAvailable = [];
      if (loungeCount) loungeCount.textContent = "—";
      if (loungeCountLabel) loungeCountLabel.textContent = "Circle setup in progress";
      if (loungeList) {
        loungeList.innerHTML = `<p class="society-lounge-data-status">Your new Circle is being prepared. It will appear when its membership is confirmed.</p>`;
      }
      return;
    }
    if (!indexedCount.complete || membershipAccessIncomplete ||
        loungeCards.length !== indexedCount.count) {
      societyCircleAvailable = loungeCards;
      if (loungeCount) loungeCount.textContent = "—";
      if (loungeCountLabel) loungeCountLabel.textContent = "verification unavailable";
      if (loungeList) {
        loungeList.innerHTML = `${loungeCards.length
          ? renderSocietyLoungeCircleCards(loungeCards)
          : ""}<p class="society-lounge-data-status">Circle membership verification is incomplete. The count is unavailable until every indexed membership is verified.</p>`;
      }
      return;
    }
    if (loungeCount) loungeCount.textContent = String(indexedCount.count);
    if (loungeCountLabel) loungeCountLabel.textContent =
      indexedCount.count === 1 ? "reading circle" : "reading circles";
    societyCircleAvailable = loungeCards;
    if (loungeList) loungeList.innerHTML = renderSocietyLoungeCircleCards(loungeCards);
  });
}

window.createClub = async function () {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid) {
    return alert("Please sign in with a verified account first.");
  }

  const nameInput = document.getElementById("newClubName");
  const requestedName = nameInput.value.trim();
  const clubsIndex = `users/${operation.uid}/clubs`;
  const pendingSnapshot = await circleStep(operation, () => get(ref(database, clubsIndex)));
  const pendingItems = Object.entries(pendingSnapshot.val() || {}).filter(([id, value]) =>
    /^v2_[A-Za-z0-9_-]{1,124}$/.test(id) &&
    value && typeof value === "object" && value.status === "creating" &&
    typeof value.creationRequestId === "string" && typeof value.name === "string" &&
    typeof value.createdAt === "number"
  );
  if (pendingItems.length > 1) {
    return showToast("More than one circle setup needs recovery. No new circle was created.", "error");
  }

  let clubId;
  let clubName;
  let creationRequestId;
  let createdAt;
  if (pendingItems.length === 1) {
    [clubId] = pendingItems[0];
    const pending = pendingItems[0][1];
    if (requestedName && requestedName !== pending.name) {
      return showToast("A circle setup is already pending. Retry that setup before starting another.", "error");
    }
    ({ creationRequestId, name: clubName, createdAt } = pending);
  } else {
    if (!requestedName) return alert("Enter a circle name.");
    if (requestedName.length > 100) return alert("Circle names must be 100 characters or fewer.");
    clubId = `v2_${push(ref(database, "readerCirclesV2")).key}`;
    creationRequestId = push(ref(database, "readerCirclesV2")).key;
    clubName = requestedName;
    createdAt = Date.now();
    // This is a user-owned navigation/recovery pointer only. It grants no
    // circle access; ownership is established only by the create-only rule.
    await circleStep(operation, () => set(ref(database, `${clubsIndex}/${clubId}`), {
      status: "creating", creationRequestId, name: clubName, createdAt
    }));
  }

  try {
    const circlePath = `readerCirclesV2/${clubId}`;
    const record = {
      schemaVersion: 2,
      name: clubName,
      createdAt,
      creationRequestId,
      authority: { ownerUid: operation.uid, creationRequestId },
      access: {
        ownerUid: operation.uid,
        members: {
          [operation.uid]: { role: "owner", joinedAt: createdAt }
        }
      }
    };
    await writeNewCircleOrConfirm(operation, clubId, record);

    // The index is user-owned navigation data, not the authorization source.
    let indexSaved = true;
    try {
      await circleStep(operation, () => set(ref(database, `${clubsIndex}/${clubId}`), true));
    } catch (error) {
      if (error === CIRCLE_SESSION_ENDED || !operation.valid()) throw error;
      indexSaved = false;
      showToast("Circle created. Its recovery entry is still available; retry to finish setup.", "error");
    }

    if (auth.currentUser?.uid !== user.uid || currentUser?.uid !== user.uid) return;
    if (indexSaved) nameInput.value = "";
    if (indexSaved) showToast("Circle created.");
    await openClub(clubId);
  } catch (error) {
    throw error;
  }
  }, true);
};
function extractClubId(input) {
  try {
    if (input.includes("?club=")) return new URL(input).searchParams.get("club");
  } catch (error) {}
  return input.replace("?club=", "").trim();
}

async function resolveCircleIdAlias(circleId, operation = null) {
  return resolveCircleAliasValue(circleId, async legacyId => {
    const readAlias = () => get(ref(database, `circleAliases/${legacyId}`));
    const snapshot = operation
      ? await circleStep(operation, readAlias)
      : await readAlias();
    return snapshot.val();
  });
}

window.joinClubFromInput = async function () {
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid) {
    return alert("Please sign in with a verified account first.");
  }

  const input = document.getElementById("joinClubId").value.trim();
  if (!input) return alert("Paste a circle code or invite link.");

  const requestedCircleId = extractClubId(input);
  if (typeof requestedCircleId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(requestedCircleId)) {
    return showCircleAccessStatus("That circle code or link is not valid.");
  }
  const result = await runCircleOperation(async operation => {
    if (operation.uid !== user.uid) return;
    const clubId = await resolveCircleIdAlias(requestedCircleId, operation);
    if (!clubId) {
      showCircleAccessStatus("This Circle link does not resolve to a verified V2 Circle.");
      return;
    }
    pendingCircleAccessClubId = clubId;
    const membershipSnapshot = await circleStep(operation, () =>
      get(ref(database, `circleMembershipsV2/${operation.uid}/${clubId}`)));
    const membership = membershipSnapshot.val();
    if (membershipSnapshot.exists() && membership?.status === "active" &&
        ["owner", "member"].includes(membership.role)) {
      return { open: true, clubId };
    }

    const requestPath = `clubs/${clubId}/access/requests/${operation.uid}`;
    const requestSnapshot = await circleStep(operation, () => get(ref(database, requestPath)));
    const request = requestSnapshot.val();
    if (request?.status === "pending") {
      showCircleAccessStatus("Your access request is waiting for the circle owner.");
      return;
    }
    if (request?.status === "approved" && typeof request.invitationId === "string") {
      const invitationPath =
        `circleInvitations/${operation.uid}/${clubId}/${request.invitationId}`;
      const invitationSnapshot = await circleStep(operation, () => get(ref(database, invitationPath)));
      const status = invitationSnapshot.val()?.status;
      if (status === "offered") {
        showCircleAccessStatus("Your request was approved. Accept the invitation in your inbox.");
        return;
      }
      if (status === "accepted") {
        showCircleAccessStatus("Your invitation was accepted. Finish joining from your inbox.");
        return;
      }
      if (status === "consumed") {
        showCircleAccessStatus(
          "This invitation was already used. If you previously left the circle, request access again.",
          "Request Access",
          () => window.requestCircleAccess()
        );
        return;
      }
      if (!["declined", "revoked"].includes(status)) {
        showCircleAccessStatus("The owner approved your request and is preparing the invitation.");
        return;
      }
    } else if (request?.status && request.status !== "denied") {
      showCircleAccessStatus("This circle’s access request is not available right now.");
      return;
    }

    showCircleAccessStatus(
      request?.status === "denied"
        ? "Your previous request was denied. You may submit a new request."
        : "You are not a member of this private circle. You can request access from its owner.",
      "Request Access",
      () => window.requestCircleAccess()
    );
  }, true);

  if (result?.open && auth.currentUser?.uid === user.uid && currentUser?.uid === user.uid) {
    document.getElementById("joinClubId").value = "";
    showCircleAccessStatus("");
    await openClub(result.clubId);
  }
};

window.requestCircleAccess = async function () {
  const user = auth.currentUser;
  const clubId = pendingCircleAccessClubId;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid) {
    return alert("Please sign in with a verified account first.");
  }
  if (typeof clubId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(clubId)) {
    return showCircleAccessStatus("Check a circle code or link before requesting access.");
  }
  await runCircleOperation(async operation => {
    clubId = await resolveCircleIdAlias(clubId, operation);
    if (!clubId) {
      showCircleAccessStatus("This Circle link does not resolve to a verified V2 Circle.");
      return;
    }
    const membershipPath = `circleMembershipsV2/${operation.uid}/${clubId}`;
    const membershipSnapshot = await circleStep(operation, () =>
      get(ref(database, membershipPath)));
    const membership = membershipSnapshot.val();
    const canonicalRoleSnapshot = await circleStep(operation, () =>
      get(ref(database, `clubs/${clubId}/access/members/${operation.uid}/role`)));
    if (membershipSnapshot.exists()) {
      if (membership?.status === "active" &&
          ["owner", "member"].includes(membership?.role) &&
          canonicalRoleSnapshot.val() === membership.role) {
        showCircleAccessStatus("You already have a circle membership. Use Check Circle to open it.");
      } else {
        showCircleAccessStatus("Your Circle membership is present but could not be verified. No request was submitted.");
      }
      return;
    }
    if (canonicalRoleSnapshot.exists()) {
      showCircleAccessStatus("A Circle membership record exists without a verified membership index. No request was submitted.");
      return;
    }

    const requestPath = `clubs/${clubId}/access/requests/${operation.uid}`;
    const requestSnapshot = await circleStep(operation, () => get(ref(database, requestPath)));
    const previous = requestSnapshot.val();
    if (previous?.status === "pending") {
      showCircleAccessStatus("Your access request is already waiting for the circle owner.");
      return;
    }

    let invitationId;
    if (previous?.status === "approved" && typeof previous.invitationId === "string") {
      invitationId = previous.invitationId;
      const invitationSnapshot = await circleStep(operation, () =>
        get(ref(database, `circleInvitations/${operation.uid}/${clubId}/${invitationId}`)));
      const status = invitationSnapshot.val()?.status;
      if (!["declined", "revoked", "consumed"].includes(status)) {
        showCircleAccessStatus(
          status === "offered"
            ? "An invitation is waiting in your inbox."
            : status === "accepted"
              ? "Your accepted invitation is waiting to finish joining."
              : "The owner approved your request and is preparing the invitation."
        );
        return;
      }
    } else if (previous?.status && previous.status !== "denied") {
      showCircleAccessStatus("This circle’s access request is not available right now.");
      return;
    }

    const requestedAt = Math.max(Date.now(), Number(previous?.requestedAt || 0) + 1);
    const nextRequest = {
      status: "pending",
      requestedAt,
      ...(typeof previous?.invitationId === "string"
        ? { invitationId: previous.invitationId }
        : {})
    };
    await writeCircleStepOrConfirm(
      operation,
      requestPath,
      nextRequest,
      value => value?.status === "pending" &&
        value.requestedAt === requestedAt &&
        value.invitationId === nextRequest.invitationId
    );
    showCircleAccessStatus("Access request sent. The circle owner can now review it.");
  }, true);
};

function circleActionButton(label, handler, className = "secondary") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function renderCircleRequestPanel() {
  const panel = document.getElementById("circleAccessManagement");
  if (!panel) return;
  panel.replaceChildren();
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true ||
      currentUser?.uid !== user.uid || currentClubOwner !== user.uid) return;

  const heading = document.createElement("h4");
  heading.textContent = "Circle access requests";
  panel.append(heading);
  if (circleRequestRows.size === 0) {
    const empty = document.createElement("p");
    empty.className = "small";
    empty.textContent = "No access requests yet.";
    panel.append(empty);
    return;
  }

  for (const [requesterUid, row] of circleRequestRows) {
    const card = document.createElement("section");
    card.className = "circle-access-card";
    const title = document.createElement("strong");
    title.textContent = row.username || "Reader";
    const details = document.createElement("p");
    details.className = "small";
    card.append(title, details);

    if (row.request.status === "pending") {
      details.textContent = "Waiting for your decision.";
      card.append(
        circleActionButton("Approve & send invitation", () =>
          window.approveCircleAccessRequest(requesterUid)),
        circleActionButton("Deny request", () =>
          window.denyCircleAccessRequest(requesterUid))
      );
    } else {
      const status = row.invitation?.status;
      if (!row.request.invitationId || !row.invitation) {
        details.textContent = "Approved; invitation setup is incomplete.";
        card.append(circleActionButton("Retry invitation", () =>
          window.approveCircleAccessRequest(requesterUid)));
      } else if (status === "offered") {
        details.textContent = "Invitation sent; waiting for the reader to respond.";
      } else if (status === "accepted") {
        details.textContent = "Invitation accepted; membership is being completed.";
      } else if (status === "consumed") {
        details.textContent = row.member?.role === "member"
          ? "Joined"
          : "This invitation was used. The reader may request access again.";
      } else if (status === "declined") {
        details.textContent = "Invitation declined. The reader may request access again.";
      } else if (status === "revoked") {
        details.textContent = "Invitation revoked. The reader may request access again.";
      } else {
        details.textContent = "Invitation state is unavailable.";
      }
    }
    panel.append(card);
  }
}

function listenToCircleRequests(clubId) {
  const user = auth.currentUser;
  const view = circleSession.view;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid ||
      currentClubOwner !== user.uid || !circleSession.isActive(view) ||
      view.clubId !== clubId) return;

  circleRequestRows = new Map();
  circleRequestListenerKeys = new Set();
  circleSession.listen("access-requests", view,
    (next, fail) => onValue(ref(database, `clubs/${clubId}/access/requests`), next, fail),
    async (snapshot, valid) => {
      const generation = ++circleRequestRenderGeneration;
      const requests = snapshot.val() || {};
      const entries = Object.entries(requests).filter(([uid, value]) =>
        /^[A-Za-z0-9_-]{1,128}$/.test(uid) &&
        value && ["pending", "approved"].includes(value.status)
      );
      const neededInvitationKeys = new Set(entries
        .filter(([, request]) => request.status === "approved" &&
          typeof request.invitationId === "string" &&
          /^[A-Za-z0-9_-]{8,64}$/.test(request.invitationId))
        .map(([uid, request]) =>
          `access-invitation-${uid}-${request.invitationId}`));

      for (const key of circleRequestListenerKeys) {
        if (!neededInvitationKeys.has(key)) circleSession.stop(key);
      }
      circleRequestListenerKeys = new Set(
        [...circleRequestListenerKeys].filter(key => neededInvitationKeys.has(key))
      );
      circleRequestRows = new Map(entries.map(([uid, request]) => [
        uid,
        { request, username: "Reader", invitation: null, member: null }
      ]));

      for (const [requesterUid, request] of entries) {
        if (!valid() || generation !== circleRequestRenderGeneration) return;
        const row = circleRequestRows.get(requesterUid);
        if (request.status === "approved" &&
            typeof request.invitationId === "string" &&
            /^[A-Za-z0-9_-]{8,64}$/.test(request.invitationId)) {
          const invitationKey =
            `access-invitation-${requesterUid}-${request.invitationId}`;
          if (!circleRequestListenerKeys.has(invitationKey)) {
            circleRequestListenerKeys.add(invitationKey);
            circleSession.listen(invitationKey, view,
              (next, fail) => onValue(ref(database,
                `circleInvitations/${requesterUid}/${clubId}/${request.invitationId}`), next, fail),
              async (invitationSnapshot, invitationValid) => {
                if (!invitationValid()) return;
                const currentRow = circleRequestRows.get(requesterUid);
                if (!currentRow ||
                    currentRow.request.invitationId !== request.invitationId) return;
                currentRow.invitation = invitationSnapshot.val();
                if (currentRow.invitation?.status === "consumed") {
                  try {
                    const memberSnapshot = await get(ref(database,
                      `clubs/${clubId}/access/roster/${requesterUid}`));
                  if (!invitationValid() || generation !== circleRequestRenderGeneration) return;
                    const latestRow = circleRequestRows.get(requesterUid);
                    if (latestRow?.request.invitationId === request.invitationId) {
                      latestRow.member = memberSnapshot.val();
                    }
                  } catch (error) {
                    // A missing member detail does not block the request list.
                  }
                }
                if (invitationValid()) renderCircleRequestPanel();
              }
            );
          }
        }

        try {
          const nameSnapshot = await get(ref(database, `users/${requesterUid}/username`));
          if (!valid() || generation !== circleRequestRenderGeneration) return;
          const latestRow = circleRequestRows.get(requesterUid);
          if (latestRow) latestRow.username = publicDisplayName(nameSnapshot.val());
        } catch (error) {
          if (!valid() || generation !== circleRequestRenderGeneration) return;
          const latestRow = circleRequestRows.get(requesterUid);
          if (latestRow) latestRow.username = "Reader";
        }
      }
      if (valid() && generation === circleRequestRenderGeneration) {
        renderCircleRequestPanel();
      }
    });
}

window.approveCircleAccessRequest = async function (requesterUid) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(requesterUid || "")) return;
  await runCircleOperation(async operation => {
    const user = auth.currentUser;
    const clubId = operation.clubId;
    if (!user || user.uid !== operation.uid || currentClubOwner !== user.uid) return;
    const requestPath = `clubs/${clubId}/access/requests/${requesterUid}`;
    const requestSnapshot = await circleStep(operation, () => get(ref(database, requestPath)));
    const request = requestSnapshot.val();
    if (!request || !["pending", "approved"].includes(request.status)) {
      showToast("This access request is no longer pending.", "error");
      return;
    }

    try {
    let invitationId = request.invitationId;
    if (request.status === "pending") {
      if (typeof invitationId !== "string" ||
          !/^[A-Za-z0-9_-]{8,64}$/.test(invitationId)) {
        invitationId = "";
      } else {
        const existing = await circleStep(operation, () => get(ref(database,
          `circleInvitations/${requesterUid}/${clubId}/${invitationId}`)));
        if (existing.exists()) invitationId = "";
      }
      if (!invitationId) {
        invitationId = push(ref(database,
          `circleInvitations/${requesterUid}/${clubId}`)).key;
      }
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(invitationId || "")) {
        throw new Error("Unable to create a safe invitation identifier.");
      }
      const idPath = `${requestPath}/invitationId`;
      await writeCircleStepOrConfirm(operation, idPath, invitationId,
        value => value === invitationId);
      await writeCircleStepOrConfirm(operation, `${requestPath}/status`, "approved",
        value => value === "approved");
    } else if (!/^[A-Za-z0-9_-]{8,64}$/.test(invitationId || "")) {
      showToast("The approved request is missing its invitation identifier.", "error");
      return;
    }

    const invitationPath =
      `circleInvitations/${requesterUid}/${clubId}/${invitationId}`;
    const invitationSnapshot = await circleStep(operation, () => get(ref(database, invitationPath)));
    if (invitationSnapshot.exists()) {
      const status = invitationSnapshot.val()?.status;
      if (["offered", "accepted", "consumed", "declined", "revoked"].includes(status)) {
        showToast(status === "offered"
          ? "Invitation sent; the reader can accept it from their inbox."
          : status === "accepted"
            ? "The reader accepted. Their membership is being completed."
            : status === "consumed"
              ? "This invitation has already been used."
              : "This invitation is no longer active.", status === "offered" ? "success" : "error");
        return;
      }
      showToast("An invitation record already exists and was not changed.", "error");
      return;
    }

    const offer = {
      clubId,
      issuedBy: operation.uid,
      issuedAt: Date.now(),
      status: "offered"
    };
    await writeCircleStepOrConfirm(operation, invitationPath, offer,
      value => invitationRecordMatches(value, offer));
    showToast("Invitation sent. The reader must accept it to join.");
    } catch (error) {
      if (error === CIRCLE_SESSION_ENDED || !operation.valid()) return;
      showToast(
        "The request may be partly approved, but the invitation was not confirmed. Review its current state and retry.",
        "error"
      );
    }
  });
};

window.denyCircleAccessRequest = async function (requesterUid) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(requesterUid || "")) return;
  await runCircleOperation(async operation => {
    const user = auth.currentUser;
    if (!user || user.uid !== operation.uid || currentClubOwner !== user.uid) return;
    const path = `clubs/${operation.clubId}/access/requests/${requesterUid}`;
    const requestSnapshot = await circleStep(operation, () => get(ref(database, path)));
    if (requestSnapshot.val()?.status === "denied") {
      showToast("This request was already denied.");
      return;
    }
    if (requestSnapshot.val()?.status !== "pending") {
      showToast("Only a pending request can be denied.", "error");
      return;
    }
    await writeCircleStepOrConfirm(operation, `${path}/status`, "denied",
      value => value === "denied");
    showToast("Access request denied.");
  });
};

function listenForCircleInvitations(session = circleSession.current) {
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid ||
      !circleSession.isCurrent(session)) return;
  const uid = user.uid;
  let renderGeneration = 0;
  circleSession.listen("circle-invitations", session,
    (next, fail) => onValue(ref(database, `circleInvitations/${uid}`), next, fail),
    async (snapshot, valid) => {
      const generation = ++renderGeneration;
      const inbox = document.getElementById("circleInvitationInbox");
      if (!inbox || !valid()) return;
      inbox.replaceChildren();
      const groups = snapshot.val() || {};
      const uniqueInvitations = new Map();
      for (const [clubId, records] of Object.entries(groups)) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(clubId) || !records || typeof records !== "object") continue;
        let canonicalId = clubId;
        if (!isVersionedCircleId(clubId)) {
          try {
            canonicalId = await resolveCircleIdAlias(clubId);
          } catch {
            canonicalId = null;
          }
        }
        if (!isVersionedCircleId(canonicalId)) continue;
        for (const [invitationId, invitation] of Object.entries(records)) {
          if (!/^[A-Za-z0-9_-]{8,64}$/.test(invitationId) ||
              invitation?.clubId !== clubId ||
              !["offered", "accepted", "consumed", "declined", "revoked"].includes(invitation.status)) continue;
          const key = `${canonicalId}/${invitationId}`;
          const existing = uniqueInvitations.get(key);
          if (!existing || clubId === canonicalId) {
            uniqueInvitations.set(key, {
              clubId: canonicalId,
              invitationId,
              invitation: { ...invitation, clubId: canonicalId },
            });
          }
        }
      }
      const invitations = [...uniqueInvitations.values()];
      const pendingInvitations = invitations.filter(({ invitation }) =>
        ["offered", "accepted"].includes(invitation.status)
      ).length;
      const invitationCount = document.getElementById("societyLoungeInvitationCount");
      if (invitationCount) invitationCount.textContent = String(pendingInvitations);
      const invitationCountLabel = document.getElementById("societyLoungeInvitationCountLabel");
      if (invitationCountLabel) {
        invitationCountLabel.textContent = `${pendingInvitations} waiting`;
      }
      const invitationSection = document.getElementById("societyLoungeInvitationSection");
      if (invitationSection) invitationSection.hidden = invitations.length === 0;
      if (invitations.length === 0) return;

      const heading = document.createElement("h3");
      heading.textContent = "Circle invitations";
      inbox.append(heading);
      for (const entry of invitations) {
        if (!valid() || generation !== renderGeneration) return;
        const card = document.createElement("section");
        card.className = "circle-access-card";
        const title = document.createElement("strong");
        title.textContent = "Private reading-circle invitation";
        const details = document.createElement("p");
        details.className = "small";
        details.textContent = `Circle code: ${entry.clubId}`;
        card.append(title, details);
        const invitationPath =
          `circleInvitations/${uid}/${entry.clubId}/${entry.invitationId}`;

        let member = null;
        if (["accepted", "consumed"].includes(entry.invitation.status)) {
          try {
            const memberSnapshot = await get(ref(database,
              `circleMembershipsV2/${uid}/${entry.clubId}`));
            if (!valid() || generation !== renderGeneration) return;
            member = memberSnapshot.val();
          } catch (error) {
            // The invitation remains visible if canonical membership is unavailable.
          }
        }

        const matchingMember = member?.status === "active" &&
          member?.role === "member" &&
          member?.invitationId === entry.invitationId;
        if (entry.invitation.status === "offered") {
          details.textContent = `Circle code: ${entry.clubId}. Accept to join, or decline this invitation.`;
          card.append(
            circleActionButton("Accept & join", () =>
              window.acceptCircleInvitation(entry.clubId, entry.invitationId)),
            circleActionButton("Decline", () =>
              window.declineCircleInvitation(entry.clubId, entry.invitationId))
          );
        } else if (entry.invitation.status === "accepted" && !matchingMember) {
          details.textContent = `Circle code: ${entry.clubId}. Your acceptance is saved; finish joining.`;
          card.append(circleActionButton("Complete joining", () =>
            window.acceptCircleInvitation(entry.clubId, entry.invitationId)));
        } else if (matchingMember &&
                   ["accepted", "consumed"].includes(entry.invitation.status)) {
          details.textContent = "Joined";
          card.append(circleActionButton("Open circle", () =>
            window.openClubRoom(entry.clubId)));
          if (entry.invitation.status === "accepted") {
            card.append(circleActionButton("Finish invitation", () =>
              window.acceptCircleInvitation(entry.clubId, entry.invitationId)));
          }
        } else if (entry.invitation.status === "consumed") {
          details.textContent = "This invitation was already used and cannot be reused.";
        } else if (entry.invitation.status === "declined") {
          details.textContent = "You declined this invitation.";
        } else {
          details.textContent = "This invitation is no longer active.";
        }
        if (valid() && generation === renderGeneration) inbox.append(card);
      }
    });
}

window.acceptCircleInvitation = async function (clubId, invitationId) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(clubId || "") ||
      !/^[A-Za-z0-9_-]{8,64}$/.test(invitationId || "")) return;
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid) return;
  await runCircleOperation(async operation => {
    clubId = await resolveCircleIdAlias(clubId, operation);
    if (!clubId) {
      showCircleAccessStatus("This invitation link does not resolve to a verified V2 Circle.");
      return;
    }
    const invitationPath =
      `circleInvitations/${operation.uid}/${clubId}/${invitationId}`;
    const requestPath = `clubs/${clubId}/access/requests/${operation.uid}`;
    const membershipPath = `circleMembershipsV2/${operation.uid}/${clubId}`;
    try {
      const invitationSnapshot = await circleStep(operation, () => get(ref(database, invitationPath)));
      let invitation = invitationSnapshot.val();
      if (!invitationSnapshot.exists() || invitation.clubId !== clubId) {
        showCircleAccessStatus("This invitation is not available to this account.");
        return;
      }

      const membershipSnapshot = await circleStep(operation, () =>
        get(ref(database, membershipPath)));
      const membershipIndex = membershipSnapshot.val();
      let member = await readOwnCanonicalMemberFields(clubId, operation.uid, operation);
      if (membershipSnapshot.exists() &&
          (membershipIndex?.status !== "active" ||
           membershipIndex?.role !== "member" ||
           membershipIndex?.invitationId !== invitationId ||
           member.role !== membershipIndex.role ||
           member.invitationId !== invitationId)) {
        showCircleAccessStatus("An existing membership was not changed by this invitation.");
        return;
      }
      if (!membershipSnapshot.exists() && member.exists &&
          (member.role !== "member" || member.invitationId !== invitationId)) {
        showCircleAccessStatus("An existing membership record could not be verified for this invitation.");
        return;
      }
      if (!membershipSnapshot.exists() &&
          !["offered", "accepted"].includes(invitation.status)) {
        showCircleAccessStatus("This invitation is no longer available to accept.");
        return;
      }

      const requestSnapshot = await circleStep(operation, () => get(ref(database, requestPath)));
      const request = requestSnapshot.val();
      if (request?.status !== "approved" || request?.invitationId !== invitationId) {
        showCircleAccessStatus("The owner’s approval is no longer active.");
        return;
      }

      if (!membershipSnapshot.exists() && invitation.status === "offered") {
        await writeCircleStepOrConfirm(operation, `${invitationPath}/status`, "accepted",
          value => value === "accepted");
        invitation = { ...invitation, status: "accepted" };
      }

      if (!member.exists) {
        const newMemberRecord = { role: "member", joinedAt: Date.now(), invitationId };
        await writeCircleStepOrConfirm(
          operation,
          `readerCirclesV2/${clubId}/access/members/${operation.uid}`,
          newMemberRecord,
          value => value?.role === "member" &&
            value?.invitationId === invitationId &&
            value?.joinedAt === newMemberRecord.joinedAt,
          () => readOwnCanonicalMemberFields(clubId, operation.uid, operation),
        );
      }

      member = await readOwnCanonicalMemberFields(clubId, operation.uid, operation);
      if (!member.exists || member.role !== "member" ||
          member.invitationId !== invitationId ||
          !Number.isFinite(member.joinedAt)) {
        showCircleAccessStatus(
          "Your invitation was accepted, but canonical membership is not confirmed yet. Retry from your inbox."
        );
        return;
      }

      try {
        await writeCircleStepOrConfirm(
          operation,
          membershipPath,
          {
            role: "member",
            status: "active",
            joinedAt: member.joinedAt,
            invitationId,
          },
          value => value?.role === "member" &&
            value?.status === "active" &&
            value?.joinedAt === member.joinedAt &&
            value?.invitationId === invitationId,
        );
        await writeCircleStepOrConfirm(
          operation,
          `clubs/${clubId}/access/roster/${operation.uid}`,
          { role: "member", ...(Number.isFinite(member.joinedAt) ? { joinedAt: member.joinedAt } : {}) },
          value => value?.role === "member" && value?.joinedAt === member.joinedAt,
        );
        await writeCircleStepOrConfirm(
          operation,
          `users/${operation.uid}/clubs/${clubId}`,
          true,
          value => value === true,
        );
      } catch (error) {
        if (error === CIRCLE_SESSION_ENDED || !operation.valid()) return;
        showCircleAccessStatus(
          "Membership is confirmed. Adding the circle to your list is incomplete; retry from your inbox."
        );
        return;
      }

      if (invitation.status !== "consumed") {
        try {
          await writeCircleStepOrConfirm(operation, `${invitationPath}/status`, "consumed",
            value => value === "consumed");
        } catch (error) {
          if (error === CIRCLE_SESSION_ENDED || !operation.valid()) return;
          showCircleAccessStatus(
            "Membership is confirmed. Invitation finalization is incomplete; retry from your inbox."
          );
          return;
        }
      }
      if (pendingCircleInviteNavigation?.clubId) {
        const pendingClubId = await resolveCircleIdAlias(
          pendingCircleInviteNavigation.clubId,
          operation,
        );
        if (pendingClubId === clubId) clearConsumedCircleInviteNavigation();
      }
      showCircleAccessStatus("You joined the circle. Open it from your circle list or invitation inbox.");
    } catch (error) {
      if (error === CIRCLE_SESSION_ENDED || !operation.valid()) return;
      showCircleAccessStatus("The invitation could not be completed. Check its current state and retry.");
    }
  }, true);
};

window.declineCircleInvitation = async function (clubId, invitationId) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(clubId || "") ||
      !/^[A-Za-z0-9_-]{8,64}$/.test(invitationId || "")) return;
  await runCircleOperation(async operation => {
    clubId = await resolveCircleIdAlias(clubId, operation);
    if (!clubId) {
      showCircleAccessStatus("This invitation link does not resolve to a verified V2 Circle.");
      return;
    }
    const path = `circleInvitations/${operation.uid}/${clubId}/${invitationId}`;
    const snapshot = await circleStep(operation, () => get(ref(database, path)));
    if (snapshot.val()?.status === "declined") {
      showCircleAccessStatus("This invitation was already declined.");
      return;
    }
    if (snapshot.val()?.status !== "offered") {
      showCircleAccessStatus("Only an offered invitation can be declined.");
      return;
    }
    await writeCircleStepOrConfirm(operation, `${path}/status`, "declined",
      value => value === "declined");
    if (pendingCircleInviteNavigation?.clubId === clubId) {
      clearDismissedCircleInviteNavigation();
    }
    showCircleAccessStatus("Invitation declined.");
  }, true);
};

function getSocietyExperienceState() {
  const state = societyCircleExperienceState;
  if (!state || !circleSession.isActive(circleSession.view)) return null;
  const currentUid = auth.currentUser?.uid;
  const bookmarks = filterCircleBookmarks(state.bookmarks, state.nextRead);
  const eligibleKeys = new Set(unifiedEligibleBooks({
    societyNominations: state.nominations, collection: state.fateCollection,
    nominations: state.legacyFateNominations, reservations: state.fateReservations,
    booksRead: Object.fromEntries((state.archiveBooks || []).map(book => [book.id, book])),
    selections: state.selections, claims: state.fateClaims,
    currentRead: state.nextRead, queuedRead: state.nextSharedRead,
  }).map(book => book.bookKey));
  const nominations = Object.entries(state.nominations || {}).map(([id, book]) => ({
    ...book,
    id,
    votes: Object.keys(state.votes?.[id] || {}).length,
    hasVoted: Boolean(state.votes?.[id]?.[currentUid]),
    selected: Boolean(state.selections?.[id]),
    unavailable: !eligibleKeys.has(bookIdentity(book.title, book.author)),
  }));
  const archiveBooks = (state.archiveBooks || []).map(book => {
    const ratings = Object.values(state.finishedBookRatings?.[book.title] || {})
      .map(item => Number(item?.rating))
      .filter(rating => Number.isFinite(rating) && rating >= 1 && rating <= 5);
    return {
      ...book,
      ratingAverage: ratings.length
        ? Math.round(ratings.reduce((total, rating) => total + rating, 0) / ratings.length * 10) / 10
        : null
    };
  });
  const activeMeeting = Object.entries(state.meetings || {})
    .filter(([, meeting]) => meeting?.details)
    .sort(([, a], [, b]) => Number(a.details.startsAt) - Number(b.details.startsAt))
    .find(([, meeting]) => Number(meeting.details.startsAt) >= Date.now());
  const meeting = activeMeeting ? {
    id: activeMeeting[0],
    title: activeMeeting[1].details.title,
    date: new Date(activeMeeting[1].details.startsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    time: new Date(activeMeeting[1].details.startsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
    place: activeMeeting[1].details.place,
    attending: Boolean(activeMeeting[1].attendance?.[currentUid])
  } : null;
  const goalYear = String(new Date().getFullYear());
  const goalCount = archiveBooks.filter(book => {
    const finishedAt = Number(book.finishedAt);
    return Number.isFinite(finishedAt) && new Date(finishedAt).getFullYear() === Number(goalYear);
  }).length;
  const isOwner = currentClubOwner === currentUid;
  const currentRole = isOwner ? "owner" : (state.members || []).find(member => member.uid === currentUid)?.role || "member";
  const fatePermissions = state.fatePermissions && typeof state.fatePermissions === "object"
    ? state.fatePermissions : null;
  const fatePermissionsReady = Boolean(fatePermissions &&
    PERMISSION_ACTIONS.every(action => ["allMembers", "ownerOnly"].includes(fatePermissions[action])));
  const fateReservations = Object.entries(state.fateReservations || {}).map(([id, value]) => ({
    id,
    title: value?.title || "Reserved book",
    author: value?.author || "Unknown author",
    reservedBy: value?.reservedBy || "",
    reservedAt: Number(value?.reservedAt) || 0,
  })).sort((a, b) => b.reservedAt - a.reservedAt);
  const canReserveFate = fatePermissionsReady && mayPerform({
    uid: currentUid,
    role: currentRole,
    ownerUid: currentClubOwner,
    settings: fatePermissions,
  }, "reserveBooks");
  const canConfirmFate = fatePermissionsReady && mayPerform({
    uid: currentUid,
    role: currentRole,
    ownerUid: currentClubOwner,
    settings: fatePermissions,
  }, "confirmNextRead");
  return {
    ...state,
    currentUid,
    circles: societyCircleAvailable,
    bookmarks,
    isOwner,
    nominations,
    archiveBooks,
    meeting,
    goalYear,
    goalCount,
    annualGoalStatus: state.annualGoalStatus || "loading",
    goalTarget: Number(state.annualGoal?.target ?? state.featuredVolume?.goalTarget) || 12,
    chapterGoal: state.featuredVolume?.currentGoal || "Choose a chapter together",
    selectedNext: state.nextSharedRead,
    fatePermissions,
    fatePermissionsReady,
    fateReservations,
    canReserveFate,
    canConfirmFate,
    canNominateFate: !fatePermissions || mayPerform({
      uid: currentUid, role: currentRole, ownerUid: currentClubOwner, settings: fatePermissions,
    }, "nominateBooks"),
  };
}

function renderSocietyCircleRoom() {
  const root = document.getElementById("societyCircleExperience");
  const state = getSocietyExperienceState();
  if (!root || !state) return;
  root.innerHTML = renderSocietyCircleExperience(state);
  root.hidden = false;
}

function listenToSocietyCircleExperience(clubId) {
  const view = circleSession.view;
  if (!view || view.clubId !== clubId || !circleSession.isActive(view)) return;
  societyCircleExperienceState = {
    clubId,
    circleName: window.currentClubName || "Reading Circle",
    members: [],
    nextRead: null,
    bookmarks: {},
    nominations: {},
    votes: {},
    selections: {},
    nextSharedRead: null,
    archiveBooks: [],
    archiveNotes: {},
    discussions: [],
    meetings: {},
    featuredVolume: {},
    annualGoal: null,
    annualGoalStatus: "loading",
    archiveRatings: {},
    finishedBookRatings: {},
    fatePermissions: null,
    fateReservations: {}
  };
  renderSocietyCircleRoom();

  listenCircle("society-room-members", clubId, "access/roster", async (snapshot, valid) => {
    const entries = Object.entries(snapshot.val() || {})
      .filter(([, member]) => ["owner", "member"].includes(member?.role));
    const profiles = await Promise.all(entries.map(async ([uid, member]) => {
      try {
        const profile = await readPublicProfile(uid);
        return {
          uid,
          role: member.role,
          name: publicDisplayName(profile.displayName || profile.username || "Reader"),
          avatar: profile.avatar,
          avatarPhoto: profilePhotoForDisplay(profile)
        };
      } catch (error) {
        return { uid, role: member.role, name: "Reader" };
      }
    }));
    if (!valid()) return;
    societyCircleExperienceState.members = profiles;
    renderSocietyCircleRoom();
  });

  listenCircle("society-room-next-read", clubId, "nextRead", snapshot => {
    societyCircleExperienceState.nextRead = snapshot.val() || null;
    window.currentNextRead = societyCircleExperienceState.nextRead;
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-bookmarks", clubId, "societyRoom/bookmarks", snapshot => {
    societyCircleExperienceState.bookmarks = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-nominations", clubId, "societyRoom/nominations", snapshot => {
    societyCircleExperienceState.nominations = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-votes", clubId, "societyRoom/votes", snapshot => {
    societyCircleExperienceState.votes = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-selections", clubId, "societyRoom/selections", snapshot => {
    societyCircleExperienceState.selections = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-next-shared", clubId, "societyRoom/nextSharedRead", snapshot => {
    societyCircleExperienceState.nextSharedRead = snapshot.val() || null;
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-books-read", clubId, "booksRead", async (snapshot, valid) => {
    const books = Object.entries(snapshot.val() || {}).map(([id, value]) => ({ ...value, id }));
    const withRatings = await Promise.all(books.map(async book => {
      if (!book.title) return { ...book, ratingAverage: null };
      try {
        const ratingsSnapshot = await get(ref(database, `clubs/${clubId}/finishedBookRatings/${book.title}`));
        const ratings = Object.values(ratingsSnapshot.val() || {})
          .map(item => Number(item?.rating))
          .filter(rating => Number.isFinite(rating) && rating >= 1 && rating <= 5);
        return { ...book, ratingAverage: ratings.length
          ? Math.round(ratings.reduce((total, rating) => total + rating, 0) / ratings.length * 10) / 10
          : null };
      } catch {
        return { ...book, ratingAverage: null };
      }
    }));
    if (!valid()) return;
    societyCircleExperienceState.archiveBooks = withRatings;
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-finished-ratings", clubId, "finishedBookRatings", snapshot => {
    societyCircleExperienceState.finishedBookRatings = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-discussion", clubId, "discussion", snapshot => {
    societyCircleExperienceState.discussions = Object.entries(snapshot.val() || {})
      .map(([id, value]) => ({ id, ...value }))
      .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-featured-volume", clubId, "featuredVolume", snapshot => {
    societyCircleExperienceState.featuredVolume = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  const goalYear = String(new Date().getFullYear());
  listenForSocietyAnnualGoal(clubId, goalYear);
  listenCircle("society-room-meetings", clubId, "societyRoom/meetings", snapshot => {
    societyCircleExperienceState.meetings = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-fate-permissions", clubId, "societyRoom/circleOfFate/permissions", snapshot => {
    societyCircleExperienceState.fatePermissions = snapshot.val() || null;
    renderSocietyCircleRoom();
  });
  listenCircle("society-room-fate-reservations", clubId, "societyRoom/circleOfFate/reservations", snapshot => {
    societyCircleExperienceState.fateReservations = snapshot.val() || {};
    renderSocietyCircleRoom();
  });
  for (const [key, path] of Object.entries({
    fateClaims: "societyRoom/circleOfFate/bookClaims",
    legacyFateNominations: "societyRoom/circleOfFate/nominations",
    fateCollection: "collection",
  })) {
    listenCircle(`society-room-${key}`, clubId, path, snapshot => {
      societyCircleExperienceState[key] = snapshot.val() || {};
      renderSocietyCircleRoom();
    });
  }
}

function listenForSocietyAnnualGoal(clubId, goalYear = String(new Date().getFullYear())) {
  const state = societyCircleExperienceState;
  if (!state || state.clubId !== clubId) return;
  state.annualGoalStatus = "loading";
  listenCircle("society-room-annual-goal", clubId, `societyRoom/annualGoals/${goalYear}`, snapshot => {
    const goal = snapshot.val();
    state.annualGoal = snapshot.exists() && goal && typeof goal === "object" ? goal : null;
    state.annualGoalStatus = state.annualGoal ? "available" : "empty";
    renderSocietyCircleRoom();
  });
}

function presentSocietyExperienceDialog() {
  const dialog = document.getElementById("societyExperienceDialog");
  if (!dialog) return;
  dialog.style.removeProperty("display");
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  }
  else {
    dialog.setAttribute("open", "");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
  }
}

function openSocietyExperienceDialog(content) {
  const target = document.getElementById("societyExperienceDialogContent");
  if (!target) return;
  target.innerHTML = content;
  presentSocietyExperienceDialog();
}

function closeSocietyExperienceDialog() {
  const dialog = document.getElementById("societyExperienceDialog");
  if (dialog?.open && typeof dialog.close === "function") dialog.close();
  else dialog?.removeAttribute("open");
  societyCirclePendingDrawId = null;
  societyCirclePendingArchiveBook = null;
  for (const key of [
    "society-archive-notes",
    "society-archive-discussions",
    "society-archive-ratings",
    "finished-reviews",
    "finished-ratings"
  ]) circleSession.stop(key);
}

function showSocietyBookmarkEditor() {
  const state = getSocietyExperienceState();
  if (!state?.currentUid || !state.nextRead) {
    showToast("Set a current shared read before updating a bookmark.", "info");
    return;
  }
  const existing = state.bookmarks?.[state.currentUid];
  const selectedUnit = existing?.unit || "percentage";
  const availableTotal = Number(state.nextRead?.lengthCount);
  const availableLengthUnit = state.nextRead?.lengthType;
  const inferredTotal = Number.isFinite(availableTotal) && availableTotal > 0 &&
    ((selectedUnit === "page" && availableLengthUnit === "pages") ||
      (selectedUnit === "chapter" && availableLengthUnit === "chapters"))
    ? availableTotal
    : selectedUnit === "percentage" ? 100 : "";
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">Readers’ Bookmarks</p>
    <h2 id="societyExperienceDialogTitle">Update my bookmark</h2>
    <p>Your personal progress is visible to this circle. Only you can change it.</p>
    <form data-society-form="bookmark">
      <label for="societyBookmarkUnit">Record progress by</label>
      <select id="societyBookmarkUnit" name="unit">
        <option value="percentage"${selectedUnit === "percentage" ? " selected" : ""}>Percentage</option>
        <option value="page"${selectedUnit === "page" ? " selected" : ""}>Page number</option>
        <option value="chapter"${selectedUnit === "chapter" ? " selected" : ""}>Chapter</option>
      </select>
      <label for="societyBookmarkValue">Your current position</label>
      <input id="societyBookmarkValue" name="value" type="number" min="0" max="100000" step="1" required value="${Number(existing?.value) || ""}">
      <label for="societyBookmarkTotal">Total pages or chapters</label>
      <input id="societyBookmarkTotal" name="total" type="number" min="1" max="100000" step="1" value="${Number(existing?.total) || inferredTotal || ""}">
      <p class="cr-bookmark-help">Enter the total when recording a page or chapter so the shared percentage stays accurate.</p>
      <div class="dialog-actions"><button type="submit">Save my bookmark</button><button type="button" class="dialog-cancel" data-action="close-dialog">Cancel</button></div>
    </form>`);
}

function openSocietyReaderProfile(readerUid) {
  const state = getSocietyExperienceState();
  const reader = state?.members?.find(member => member.uid === readerUid);
  if (!reader) return;
  const bookmark = state.bookmarks?.[readerUid];
  const progress = Number.isFinite(Number(bookmark?.percent))
    ? `${Math.round(Number(bookmark.percent))}%`
    : "0%";
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">A reader at the Round Table</p>
    <h2 id="societyExperienceDialogTitle">${escapeHTML(reader.name || "Reader")}</h2>
    <div class="cr-reader-profile">${memberPortrait(reader)}<div><strong>${escapeHTML(reader.role === "owner" ? "Circle Owner" : "Circle Member")}</strong><span>${escapeHTML(progress)} through the current shared read</span></div></div>
    <p class="cr-caption">This Circle profile uses the reader’s existing public display name and avatar. Only the reader can change their bookmark.</p>
    <div class="dialog-actions"><button type="button" class="dialog-cancel" data-action="close-dialog">Close profile</button></div>`);
}

function showSocietyGoalForm() {
  const state = getSocietyExperienceState();
  if (!state) return;
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">A promise made together</p>
    <h2 id="societyExperienceDialogTitle">Manage the ${escapeHTML(state.goalYear)} reading goal</h2>
    <p>The finished-book count is calculated from this Circle’s archive. Set the shared target below.</p>
    <form data-society-form="reading-goal">
      <label for="societyReadingGoalTarget">Books to read together this year</label>
      <input id="societyReadingGoalTarget" name="target" type="number" min="1" max="100" step="1" required value="${Number(state.goalTarget) || 12}">
      <div class="dialog-actions"><button type="submit">Save Circle goal</button><button type="button" class="dialog-cancel" data-action="close-dialog">Cancel</button></div>
    </form>`);
}

async function adjustSocietyGoal(delta) {
  const state = getSocietyExperienceState();
  if (!state || !Number.isInteger(delta)) return;
  await runCircleOperation(async operation => {
    const goalPath = `clubs/${operation.clubId}/societyRoom/annualGoals/${state.goalYear}`;
    const result = await circleStep(operation, () => runTransaction(ref(database, goalPath), current => {
      const previous = Number(current?.target ?? state.goalTarget) || 12;
      const target = Math.max(1, Math.min(100, previous + delta));
      return { target, updatedBy: operation.uid, updatedAt: Date.now() };
    }));
    if (result.committed) showToast("The Circle reading goal has been updated.");
  });
}

function showSocietyFateSettingsDialog() {
  const state = getSocietyExperienceState();
  if (!state?.isOwner) {
    showToast("Only the Circle Owner can manage Circle of Fate settings.", "error");
    return;
  }
  const perms = state.fatePermissions || DEFAULT_PERMISSIONS;
  const ready = Boolean(state.fatePermissionsReady);
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">Owner settings</p>
    <h2 id="societyExperienceDialogTitle">Circle of Fate Permissions</h2>
    <p>Choose who may nominate, shuffle, confirm the next read, and reserve books for this Circle.</p>
    ${!ready ? `<p>Initialize this Circle’s default permissions before members begin.</p>
      <div class="dialog-actions"><button type="button" data-action="initialize-fate-permissions">Initialize defaults</button><button type="button" class="dialog-cancel" data-action="close-dialog">Close</button></div>`
      : `<form data-society-form="fate-permissions">
        <label for="societyFatePermNominate">Nominate books</label>
        <select id="societyFatePermNominate" name="nominateBooks">
          <option value="allMembers"${perms.nominateBooks === "allMembers" ? " selected" : ""}>All Members</option>
          <option value="ownerOnly"${perms.nominateBooks === "ownerOnly" ? " selected" : ""}>Owner Only</option>
        </select>
        <label for="societyFatePermShuffle">Shuffle books</label>
        <select id="societyFatePermShuffle" name="shuffleBooks">
          <option value="allMembers"${perms.shuffleBooks === "allMembers" ? " selected" : ""}>All Members</option>
          <option value="ownerOnly"${perms.shuffleBooks === "ownerOnly" ? " selected" : ""}>Owner Only</option>
        </select>
        <label for="societyFatePermConfirm">Confirm next read</label>
        <select id="societyFatePermConfirm" name="confirmNextRead">
          <option value="ownerOnly"${perms.confirmNextRead === "ownerOnly" ? " selected" : ""}>Owner Only</option>
          <option value="allMembers"${perms.confirmNextRead === "allMembers" ? " selected" : ""}>All Members</option>
        </select>
        <label for="societyFatePermReserve">Reserve books</label>
        <select id="societyFatePermReserve" name="reserveBooks">
          <option value="ownerOnly"${perms.reserveBooks === "ownerOnly" ? " selected" : ""}>Owner Only</option>
          <option value="allMembers"${perms.reserveBooks === "allMembers" ? " selected" : ""}>All Members</option>
        </select>
        <div class="dialog-actions"><button type="submit">Save permissions</button><button type="button" class="dialog-cancel" data-action="close-dialog">Close</button></div>
      </form>`}`);
}

function showSocietyNominationForm() {
  if (!getSocietyExperienceState()?.canNominateFate) {
    showToast("Your Circle’s settings allow only the Owner to nominate books.", "error");
    return;
  }
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">The Society Shelf</p>
    <h2 id="societyExperienceDialogTitle">Nominate a book</h2>
    <p>A new possibility will be added to this circle’s shared shelf.</p>
    <form data-society-form="nomination">
      <label for="societyNominationTitle">Book title</label><input id="societyNominationTitle" name="title" maxlength="240" required>
      <label for="societyNominationAuthor">Author</label><input id="societyNominationAuthor" name="author" maxlength="160" required>
      <label for="societyNominationNote">Why did you choose it? Optional</label><textarea id="societyNominationNote" name="note" maxlength="500"></textarea>
      <label for="societyNominationGenre">Genre (optional)</label><select id="societyNominationGenre" name="genre">
        <option value="">Unspecified</option><option>Literary Fiction</option><option>Mystery</option>
        <option>Historical Fiction</option><option>Gothic</option><option>Romance</option><option>Essays</option>
      </select>
      <label for="societyNominationShelf">Shelf (optional)</label><select id="societyNominationShelf" name="shelf">
        <option value="">Want to Read (default)</option><option>Want to Read</option><option>In Progress</option>
      </select>
      <div class="dialog-actions"><button type="submit">Add to the shelf</button><button type="button" class="dialog-cancel" data-action="close-dialog">Cancel</button></div>
    </form>`);
}

function openSocietyNominationRecord(nominationId) {
  const state = getSocietyExperienceState();
  const nomination = Object.entries(state?.nominations || {})
    .map(([id, value]) => ({ id, ...value }))
    .find(book => book.id === nominationId);
  if (!nomination) return;
  const votes = Object.keys(state.votes?.[nominationId] || {}).length;
  const hasVoted = Boolean(state.votes?.[nominationId]?.[state.currentUid]);
  const selected = Boolean(nomination.selected || nomination.unavailable);
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">Literary nomination record</p>
    <h2 id="societyExperienceDialogTitle">${escapeHTML(nomination.title)}</h2>
    <p>by ${escapeHTML(nomination.author)}</p>
    <div class="society-record-meta"><span>Nominated by</span><strong>${escapeHTML(nomination.nominatedByName || "A circle member")}</strong><span>${votes} vote${votes === 1 ? "" : "s"}</span></div>
    ${nomination.note ? `<blockquote>${escapeHTML(nomination.note)}</blockquote>` : ""}
    <div class="dialog-actions"><button type="button" data-action="toggle-vote" data-record-id="${escapeAttr(nominationId)}" aria-pressed="${hasVoted}"${selected ? " disabled" : ""}>${selected ? "Already chosen or unavailable" : hasVoted ? "Withdraw my vote" : "Cast my vote"}</button>${!selected && state.canConfirmFate ? `<button type="button" data-action="choose-voted-book" data-record-id="${escapeAttr(nominationId)}">Choose as next shared read</button>` : ""}<button type="button" class="dialog-cancel" data-action="close-dialog">Close record</button></div>`);
}

function formatSocietyArchiveDate(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Date(timestamp).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "Not recorded";
}

function societyArchiveDiscussionMarkup(book) {
  const state = societyCircleExperienceState;
  const relatedDiscussions = Object.values(state?.archiveDiscussions?.[book.id] || {})
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
  const previousDiscussions = (state?.discussions || []).filter(note =>
    note?.bookId === book.id || note?.bookTitle === book.title
  );
  return `${previousDiscussions.map(note => `<article><strong>${escapeHTML(note.authorAlias || "Reader")}${note.chapter ? ` · ${escapeHTML(note.chapter)}` : ""}</strong><p>${escapeHTML(note.message || "")}</p>${Object.values(note.replies || {}).map(reply => `<p class="cr-archive-reply"><strong>${escapeHTML(reply.authorAlias || "Reader")}:</strong> ${escapeHTML(reply.message || "")}</p>`).join("")}</article>`).join("") || `<p class="cr-empty-note">No earlier discussion was linked to this title.</p>`}
    ${relatedDiscussions.map(note => `<article><strong>${escapeHTML(note.authorName || "Reader")}</strong><p>${escapeHTML(note.message || "")}</p></article>`).join("")}`;
}

function societyArchiveMemberContributionsMarkup(book) {
  const state = societyCircleExperienceState;
  const notes = state?.archiveNotes?.[book.id] || {};
  const ratings = state?.finishedBookRatings?.[book.title] || state?.archiveRatings || {};
  const contributions = (state?.members || []).map(member => {
    const note = notes[member.uid] || {};
    const rating = Number(ratings[member.uid]?.rating);
    const hasRating = Number.isFinite(rating) && rating >= 1 && rating <= 5;
    return `<article class="cr-archive-contribution"><div><strong>${escapeHTML(member.name || "Reader")}</strong><span>${hasRating ? `★ ${rating.toFixed(1)} / 5` : "No rating yet"}</span></div><p>${escapeHTML(note.reflection || "A reflection still waiting to be written.")}</p>${note.favoriteMemory ? `<p class="cr-archive-memory"><strong>Favorite memory:</strong> ${escapeHTML(note.favoriteMemory)}</p>` : ""}${note.milestone ? `<p class="cr-archive-memory"><strong>Milestone:</strong> ${escapeHTML(note.milestone)}</p>` : ""}</article>`;
  });
  return contributions.join("") || `<p class="cr-empty-note">Member reflections will appear here.</p>`;
}

function renderSocietyArchiveRecord(book) {
  const state = societyCircleExperienceState;
  if (!state || !book) return;
  const uid = auth.currentUser?.uid;
  const personalNote = state.archiveNotes?.[book.id]?.[uid] || {};
  const personalRating = Number(state.finishedBookRatings?.[book.title]?.[uid]?.rating ??
    state.archiveRatings?.[uid]?.rating) || 5;
  const cover = safeImageSource(book.image);
  const ratingOptions = Array.from({ length: 9 }, (_, index) => 5 - index * 0.5)
    .map(rating => `<option value="${rating}"${rating === personalRating ? " selected" : ""}>${rating.toFixed(1)} out of 5</option>`).join("");
  const content = `
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">The Society Archives · A circle memory</p>
    <div class="cr-memory-book">
      ${cover ? `<img src="${escapeAttr(cover)}" alt="" class="cr-memory-cover">` : `<div class="cr-memory-cover cr-memory-placeholder">THE SPINE SOCIETY</div>`}
      <div><h2 id="societyExperienceDialogTitle">${escapeHTML(book.title || "Untitled story")}</h2><p>by ${escapeHTML(book.author || "Unknown author")}</p><div class="cr-memory-dates"><span>Started<strong>${formatSocietyArchiveDate(book.startedAt)}</strong></span><span>Completed<strong>${formatSocietyArchiveDate(book.finishedAt)}</strong></span></div></div>
    </div>
    <section class="cr-memory-section">
      <p class="cr-kicker">The circle’s impression</p><h3>Collective rating</h3>
      <p id="finishedBookRatingSummary" class="cr-caption">Loading circle rating…</p>
    </section>
    <section class="cr-memory-section">
      <p class="cr-kicker">Your own pages</p><h3>Personal rating & reflection</h3>
      <form data-society-form="archive-reflection">
        <label class="cr-kicker" for="societyArchivePersonalRating">Your rating</label><select id="societyArchivePersonalRating" name="rating">${ratingOptions}</select>
        <label class="cr-kicker" for="societyArchiveReflection">Your reflection</label>
        <textarea id="societyArchiveReflection" name="reflection" maxlength="1200" placeholder="What stayed with you?">${escapeHTML(personalNote.reflection || "")}</textarea>
        <label class="cr-kicker" for="societyArchiveFavorite">A favorite shared memory</label>
        <textarea id="societyArchiveFavorite" name="favoriteMemory" maxlength="800" placeholder="A moment from reading together…">${escapeHTML(personalNote.favoriteMemory || "")}</textarea>
        <label class="cr-kicker" for="societyArchiveMilestone">A special milestone</label>
        <textarea id="societyArchiveMilestone" name="milestone" maxlength="300" placeholder="A first, a finish, a favorite gathering…">${escapeHTML(personalNote.milestone || "")}</textarea>
        <button class="cr-button" type="submit">Save my memory</button>
      </form>
    </section>
    <section class="cr-memory-section">
      <p class="cr-kicker">Shared recollections</p><h3>Previous discussions</h3>
      <div class="cr-memory-discussions">${societyArchiveDiscussionMarkup(book)}</div>
      <form data-society-form="archive-discussion">
        <label class="cr-kicker" for="societyArchiveDiscussion">Add a circle memory</label>
        <textarea id="societyArchiveDiscussion" name="message" maxlength="700" required placeholder="A favorite moment, line, or conversation…"></textarea>
        <button class="cr-button" type="submit">Add to shared memories</button>
      </form>
    </section>
    <section class="cr-memory-section">
      <p class="cr-kicker">Reader reflections</p><h3>Individual reviews</h3>
      <div id="societyArchiveMemberContributions">${societyArchiveMemberContributionsMarkup(book)}</div>
      <div id="finishedBookReviewsList"></div>
    </section>`;
  const target = document.getElementById("societyExperienceDialogContent");
  if (target) target.innerHTML = content;
}

function openSocietyArchiveRecord(book) {
  closeSocietyExperienceDialog();
  societyCirclePendingArchiveBook = book;
  societyCircleExperienceState.archiveDiscussions ||= {};
  renderSocietyArchiveRecord(book);
  presentSocietyExperienceDialog();
  const clubId = societyCircleExperienceState.clubId;
  listenCircle("society-archive-notes", clubId, `societyRoom/archiveNotes/${book.id}`, snapshot => {
    societyCircleExperienceState.archiveNotes[book.id] = snapshot.val() || {};
    const note = societyCircleExperienceState.archiveNotes[book.id]?.[auth.currentUser?.uid] || {};
    for (const [field, id] of [
      ["reflection", "societyArchiveReflection"],
      ["favoriteMemory", "societyArchiveFavorite"],
      ["milestone", "societyArchiveMilestone"]
    ]) {
      const input = document.getElementById(id);
      if (input && document.activeElement !== input) input.value = note[field] || "";
    }
    const contributions = document.getElementById("societyArchiveMemberContributions");
    if (contributions) contributions.innerHTML = societyArchiveMemberContributionsMarkup(book);
  });
  listenCircle("society-archive-discussions", clubId, `societyRoom/archiveDiscussions/${book.id}`, snapshot => {
    societyCircleExperienceState.archiveDiscussions[book.id] = snapshot.val() || {};
    const list = document.querySelector("#societyExperienceDialog .cr-memory-discussions");
    if (list) list.innerHTML = societyArchiveDiscussionMarkup(book);
  });
  listenCircle("society-archive-ratings", clubId, `finishedBookRatings/${book.title}`, snapshot => {
    societyCircleExperienceState.archiveRatings = snapshot.val() || {};
    societyCircleExperienceState.finishedBookRatings ||= {};
    societyCircleExperienceState.finishedBookRatings[book.title] = societyCircleExperienceState.archiveRatings;
    const summary = Object.values(societyCircleExperienceState.archiveRatings)
      .map(item => Number(item?.rating))
      .filter(rating => Number.isFinite(rating) && rating >= 1 && rating <= 5);
    const summaryNode = document.getElementById("finishedBookRatingSummary");
    if (summaryNode) {
      summaryNode.textContent = summary.length
        ? `Circle rating: ${(summary.reduce((sum, rating) => sum + rating, 0) / summary.length).toFixed(1)} ★ · ${summary.length} reader${summary.length === 1 ? "" : "s"}`
        : "No ratings yet.";
    }
    const rating = Number(societyCircleExperienceState.archiveRatings?.[auth.currentUser?.uid]?.rating) || 5;
    const ratingSelect = document.getElementById("societyArchivePersonalRating");
    if (ratingSelect && document.activeElement !== ratingSelect) ratingSelect.value = String(rating);
    const contributions = document.getElementById("societyArchiveMemberContributions");
    if (contributions) contributions.innerHTML = societyArchiveMemberContributionsMarkup(book);
    const average = summary.length
      ? Math.round(summary.reduce((sum, item) => sum + item, 0) / summary.length * 10) / 10
      : null;
    societyCircleExperienceState.archiveBooks = (societyCircleExperienceState.archiveBooks || []).map(item =>
      item.id === book.id ? { ...item, ratingAverage: average } : item
    );
    renderSocietyCircleRoom();
  });
  window.loadFinishedBookReviews(book);
}

function showSocietyDrawResult(nominationId) {
  const state = getSocietyExperienceState();
  const nomination = Object.entries(state?.nominations || {})
    .map(([id, value]) => ({ id, ...value }))
    .find(book => book.id === nominationId);
  if (!nomination || state.selections?.[nominationId] || state.nextSharedRead) return;
  societyCirclePendingDrawId = nominationId;
  const rerollAvailable = (state.nominations || []).some(book =>
    !book.selected && book.id !== nominationId
  );
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <div class="cr-draw-result"><p class="cr-kicker">The draw has spoken</p><div class="cr-record-cover"><span>THE SPINE SOCIETY</span><strong>${escapeHTML(nomination.title)}</strong><i>${escapeHTML(nomination.author)}</i></div><h2 id="societyExperienceDialogTitle">${escapeHTML(nomination.title)}</h2><p>by ${escapeHTML(nomination.author)}</p><p class="cr-draw-disclaimer">Confirming this book queues it for the next shared read. Your current read will remain unchanged.</p>
    <div class="dialog-actions"><button type="button" data-action="confirm-draw">Confirm for next shared read</button>${rerollAvailable ? `<button type="button" class="dialog-cancel" data-action="draw-another">Draw another possibility</button>` : ""}<button type="button" class="dialog-cancel" data-action="close-dialog">Draw again later</button></div></div>`);
}

function showSocietyMeetingForm() {
  const now = new Date(Date.now() + 7 * 86400000);
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  openSocietyExperienceDialog(`
    <button class="dialog-close" type="button" data-action="close-dialog" aria-label="Close">×</button>
    <p class="cr-kicker">The next chapter</p><h2 id="societyExperienceDialogTitle">Add a gathering</h2>
    <form data-society-form="meeting">
      <label for="societyMeetingTitle">Gathering title</label><input id="societyMeetingTitle" name="title" maxlength="120" required>
      <label for="societyMeetingDate">Date and time</label><input id="societyMeetingDate" name="startsAt" type="datetime-local" value="${date}T19:00" required>
      <label for="societyMeetingPlace">Place or call details</label><input id="societyMeetingPlace" name="place" maxlength="180" required>
      <div class="dialog-actions"><button type="submit">Save gathering</button><button type="button" class="dialog-cancel" data-action="close-dialog">Cancel</button></div>
    </form>`);
}

async function handleSocietyExperienceClick(event) {
  const target = event.target.closest("[data-action], [data-circle-id]");
  if (!target) return;
  const action = target.dataset.action;
  if (!action && target.dataset.circleId) {
    event.preventDefault();
    await window.openClubRoom(target.dataset.circleId);
    return;
  }
  if (!action) return;

  event.preventDefault();
  if (action === "close-dialog") {
    closeSocietyExperienceDialog();
    return;
  }
  if (action === "back-lounge") {
    showScreen("societyLounge");
    return;
  }
  if (action === "reader-profile") {
    openSocietyReaderProfile(target.dataset.readerId);
    return;
  }
  if (action === "invite-reader") {
    const state = getSocietyExperienceState();
    if (!state?.isOwner || typeof window.copyCurrentClubInvite !== "function") {
      showToast("Only the Circle Owner can share its invitation link.", "error");
      return;
    }
    await window.copyCurrentClubInvite(state.clubId, state.circleName);
    return;
  }
  if (action === "open-legacy") {
    showClubRoomTab("current");
    return;
  }
  if (action === "open-circle-fate") {
    const state = getSocietyExperienceState();
    if (!state || !circleSession.isActive(circleSession.view)) {
      showToast("Open an active Reading Circle before starting Circle of Fate.", "error");
      return;
    }
    try {
      await circleFateHost.open(state.clubId || window.currentClubId);
    } catch (error) {
      showToast(error?.message || "Circle of Fate could not be opened for this Circle.", "error");
    }
    return;
  }
  if (action === "open-fate-settings") {
    showSocietyFateSettingsDialog();
    return;
  }
  if (action === "initialize-fate-permissions") {
    const state = getSocietyExperienceState();
    if (!state?.isOwner) return;
    try {
      await circleFateHost.initializePermissions(state.clubId || window.currentClubId);
      showToast("Circle of Fate defaults initialized.");
      closeSocietyExperienceDialog();
    } catch (error) {
      showToast(error?.message || "Could not initialize Circle of Fate permissions.", "error");
    }
    return;
  }
  if (action === "release-fate-reservation") {
    const state = getSocietyExperienceState();
    const bookId = target.dataset.bookId;
    if (!state?.canReserveFate || !bookId) return;
    try {
      await circleFateHost.releaseReservation(state.clubId || window.currentClubId, bookId);
      showToast("The reservation was released.");
    } catch (error) {
      showToast(error?.message || "Could not release this reservation.", "error");
    }
    return;
  }
  if (action === "finish-fate-read") {
    const state = getSocietyExperienceState();
    if (!state?.canConfirmFate) return;
    try {
      await circleFateHost.finishCurrentRead(state.clubId || window.currentClubId);
      showToast("Added to this Circle’s archives.");
    } catch (error) {
      showToast(error?.message || "Could not finish the current shared read.", "error");
    }
    return;
  }
  if (action === "open-goal") {
    showSocietyGoalForm();
    return;
  }
  if (action === "retry-annual-goal") {
    const state = societyCircleExperienceState;
    if (!state || !circleSession.isActive(circleSession.view)) return;
    listenForSocietyAnnualGoal(state.clubId);
    renderSocietyCircleRoom();
    return;
  }
  if (action === "goal-step") {
    await adjustSocietyGoal(Number(target.dataset.delta));
    return;
  }
  if (action === "toggle-spoiler") {
    const wrapper = target.closest(".cr-spoiler-hidden");
    const message = wrapper?.querySelector(".cr-thread-text");
    const placeholder = wrapper?.querySelector(".cr-spoiler-placeholder");
    if (message && placeholder) {
      const reveal = message.hidden;
      message.hidden = !reveal;
      placeholder.hidden = reveal;
      target.textContent = reveal ? "Hide spoiler" : "Open spoiler";
    }
    return;
  }
  if (action === "open-bookmark") {
    showSocietyBookmarkEditor();
    return;
  }
  if (action === "open-nomination") {
    showSocietyNominationForm();
    return;
  }
  if (action === "nomination-record") {
    openSocietyNominationRecord(target.dataset.recordId);
    return;
  }
  if (action === "archive-record") {
    const book = societyCircleExperienceState?.archiveBooks?.find(item => item.id === target.dataset.recordId);
    if (book) openSocietyArchiveRecord(book);
    return;
  }
  if (action === "draw-book") {
    const state = getSocietyExperienceState();
    const candidates = state?.nominations?.filter(book =>
      !book.selected && !state.nextSharedRead
    ) || [];
    if (!candidates.length) {
      showToast("There are no eligible nominations to draw right now.", "info");
      return;
    }
    showSocietyDrawResult(candidates[Math.floor(Math.random() * candidates.length)].id);
    return;
  }
  if (action === "draw-another") {
    const state = getSocietyExperienceState();
    const candidates = state?.nominations?.filter(book =>
      !book.selected && book.id !== societyCirclePendingDrawId
    ) || [];
    if (!candidates.length) return;
    showSocietyDrawResult(candidates[Math.floor(Math.random() * candidates.length)].id);
    return;
  }
  if (action === "create-meeting") {
    showSocietyMeetingForm();
    return;
  }
  if (action === "toggle-vote") {
    const nominationId = target.dataset.recordId;
    const state = getSocietyExperienceState();
    if (state?.nominations?.find(book => book.id === nominationId)?.unavailable) {
      showToast("This book has already been chosen as the next shared read.", "info");
      return;
    }
    const hasVoted = Boolean(state?.votes?.[nominationId]?.[state.currentUid]);
    await runCircleOperation(async operation => {
      const votePath = `clubs/${operation.clubId}/societyRoom/votes/${nominationId}/${operation.uid}`;
      if (hasVoted) {
        await circleStep(operation, () => remove(ref(database, votePath)));
        showToast("Your vote was withdrawn.");
      } else {
        await circleStep(operation, () => set(ref(database, votePath), true));
        showToast("Your vote is on the shelf.");
      }
      closeSocietyExperienceDialog();
    });
    return;
  }
  if (action === "choose-voted-book") {
    const state = getSocietyExperienceState();
    if (!state?.canConfirmFate) return;
    try {
      await circleFateHost.confirmNomination(state.clubId, target.dataset.recordId);
      closeSocietyExperienceDialog();
      showToast("The book is queued for the next shared read.");
    } catch (error) {
      showToast(error.message || "This book could not be confirmed.", "error");
    }
    return;
  }
  if (action === "confirm-draw") {
    const nominationId = societyCirclePendingDrawId;
    const state = getSocietyExperienceState();
    const nomination = state?.nominations?.find(book => book.id === nominationId);
    if (!nomination || state.nextSharedRead) return;
    try {
      await circleFateHost.confirmNomination(state.clubId, nominationId);
      closeSocietyExperienceDialog();
      showToast(`${nomination.title} is queued for the next shared read.`);
    } catch (error) { showToast(error.message, "error"); }
    return;
  }
  if (action === "start-next-read") {
    const state = getSocietyExperienceState();
    const queued = state?.nextSharedRead;
    if (!queued || state.nextRead) return;
    if (queued.sourceCircleOfFateDrawId || queued.bookKey) {
      try {
        await circleFateHost.beginQueuedRead(state.clubId || window.currentClubId);
        showToast("The next shared read has begun.");
      } catch (error) {
        showToast(error?.message || "Could not begin the queued shared read.", "error");
      }
      return;
    }
    await runCircleOperation(async operation => {
      await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}`), {
        nextRead: {
          title: queued.title,
          author: queued.author,
          sourceSocietyNominationId: queued.sourceNominationId,
          setAt: Date.now()
        },
        "societyRoom/nextSharedRead": null
      }));
      showToast("The next shared read has begun.");
    });
    return;
  }
  if (action === "toggle-meeting-attendance") {
    const state = getSocietyExperienceState();
    const meeting = state?.meetings?.[target.dataset.meetingId];
    const attending = Boolean(meeting?.attendance?.[state.currentUid]);
    await runCircleOperation(async operation => {
      const attendancePath = `clubs/${operation.clubId}/societyRoom/meetings/${target.dataset.meetingId}/attendance/${operation.uid}`;
      await circleStep(operation, () => set(ref(database, attendancePath), attending ? null : true));
      showToast(attending ? "Your seat is available again." : "We’ll keep a chair for you.");
    });
  }
}

async function submitSocietyExperienceForm(event) {
  const form = event.target.closest("form[data-society-form]");
  if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());

  if (form.dataset.societyForm === "discussion") {
    const message = String(data.message || "").trim();
    if (!message) return;
    const chapter = String(data.chapter || "").trim().slice(0, 80);
    const currentRead = societyCircleExperienceState?.nextRead;
    await runCircleOperation(async operation => {
      const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
      const post = push(ref(database, `clubs/${operation.clubId}/discussion`));
      await circleStep(operation, () => set(post, {
        message: message.slice(0, 420),
        authorId: operation.uid,
        authorAlias: publicDisplayName(profile.displayName || profile.username || "Reader"),
        createdAt: Date.now(),
        ...(chapter ? { chapter } : {}),
        spoiler: data.spoiler === "true",
        ...(currentRead?.title ? {
          bookId: getCircleReadKey(currentRead),
          bookTitle: String(currentRead.title).slice(0, 240)
        } : {})
      }));
      form.reset();
      showToast("Your note has been added.");
    });
    return;
  }

  if (form.dataset.societyForm === "discussion-reply") {
    const message = String(data.message || "").trim();
    const postId = form.dataset.postId;
    if (!message || !/^[A-Za-z0-9_-]{1,128}$/.test(postId || "")) return;
    await runCircleOperation(async operation => {
      const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
      const reply = push(ref(database,
        `clubs/${operation.clubId}/discussion/${postId}/replies`));
      await circleStep(operation, () => set(reply, {
        message: message.slice(0, 420),
        authorId: operation.uid,
        authorAlias: publicDisplayName(profile.displayName || profile.username || "Reader"),
        createdAt: Date.now()
      }));
      form.reset();
      showToast("Your reply has been added.");
    });
    return;
  }

  if (form.dataset.societyForm === "bookmark") {
    try {
      const readKey = getCircleReadKey(societyCircleExperienceState?.nextRead);
      if (!readKey) throw new TypeError("Choose a current shared read first.");
      const bookmark = normalizeCircleBookmark({
        unit: data.unit,
        value: data.value,
        total: data.total
      });
      bookmark.readKey = readKey;
      await runCircleOperation(async operation => {
        const updates = {
          [`societyRoom/bookmarks/${operation.uid}`]: bookmark
        };
        const currentRead = societyCircleExperienceState?.nextRead;
        if (currentRead && !currentRead.startedAt) {
          updates["nextRead/startedAt"] = Date.now();
        }
        await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}`), updates));
        closeSocietyExperienceDialog();
        showToast("Your bookmark has been updated.");
      });
    } catch (error) {
      showToast(error.message || "Check the reading position and try again.", "error");
    }
    return;
  }

  if (form.dataset.societyForm === "fate-permissions") {
    const state = getSocietyExperienceState();
    if (!state?.isOwner) {
      showToast("Only the Circle Owner can change Circle of Fate settings.", "error");
      return;
    }
    const permissions = Object.fromEntries(PERMISSION_ACTIONS.map(action => [
      action, String(data[action] || "")
    ]));
    try {
      await circleFateHost.savePermissions(state.clubId || window.currentClubId, permissions);
      closeSocietyExperienceDialog();
      showToast("Circle of Fate settings saved.");
    } catch (error) {
      showToast(error?.message || "Could not save Circle of Fate settings.", "error");
    }
    return;
  }

  if (form.dataset.societyForm === "nomination") {
    const title = String(data.title || "").trim();
    const author = String(data.author || "").trim();
    const note = String(data.note || "").trim();
    if (!title || !author) return;
    const state = getSocietyExperienceState();
    if (!state?.canNominateFate) {
      showToast("Your Circle’s settings do not allow you to nominate.", "error");
      return;
    }
    try { bookIdentity(title, author); } catch (error) {
      showToast(error.message, "error"); return;
    }
    if (Object.values(state?.nominations || {}).some(book =>
      bookIdentity(book.title, book.author) === bookIdentity(title, author)
    )) {
      showToast("That title is already on this circle’s shelf.", "info");
      return;
    }
    await runCircleOperation(async operation => {
      const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
      const nomination = push(ref(database, `clubs/${operation.clubId}/societyRoom/nominations`));
      await circleStep(operation, () => set(nomination, {
        title: title.slice(0, 240),
        author: author.slice(0, 160),
        nominatedBy: operation.uid,
        nominatedByName: publicDisplayName(profile.displayName || profile.username || "Reader"),
        ...(note ? { note: note.slice(0, 500) } : {}),
        ...(data.genre ? { genre: String(data.genre).slice(0, 80) } : {}),
        ...(data.shelf ? { shelf: String(data.shelf).slice(0, 80) } : {}),
        createdAt: Date.now()
      }));
      closeSocietyExperienceDialog();
      showToast("Your nomination has joined the shelf.");
    });
    return;
  }

  if (form.dataset.societyForm === "meeting") {
    const title = String(data.title || "").trim();
    const place = String(data.place || "").trim();
    const startsAt = new Date(String(data.startsAt || "")).getTime();
    if (!title || !place || !Number.isFinite(startsAt) || startsAt <= Date.now()) {
      showToast("Choose a future date and complete the gathering details.", "error");
      return;
    }
    await runCircleOperation(async operation => {
      if (currentClubOwner !== operation.uid) {
        showToast("Only the Circle Owner can schedule a gathering.", "error");
        return;
      }
      const meeting = push(ref(database, `clubs/${operation.clubId}/societyRoom/meetings`));
      await circleStep(operation, () => set(ref(database, `clubs/${operation.clubId}/societyRoom/meetings/${meeting.key}/details`), {
        title: title.slice(0, 120),
        place: place.slice(0, 180),
        startsAt,
        createdAt: Date.now(),
        createdBy: operation.uid
      }));
      closeSocietyExperienceDialog();
      showToast("The gathering has been added.");
    });
    return;
  }

  if (form.dataset.societyForm === "reading-goal") {
    const target = Number(data.target);
    const state = getSocietyExperienceState();
    if (!state || !Number.isInteger(target) || target < 1 || target > 100) {
      showToast("Choose a yearly target from 1 to 100 books.", "error");
      return;
    }
    await runCircleOperation(async operation => {
      await circleStep(operation, () => set(ref(database,
        `clubs/${operation.clubId}/societyRoom/annualGoals/${state.goalYear}`), {
        target,
        updatedBy: operation.uid,
        updatedAt: Date.now()
      }));
      closeSocietyExperienceDialog();
      showToast("The Circle reading goal has been saved.");
    });
    return;
  }

  if (form.dataset.societyForm === "archive-reflection") {
    const book = societyCirclePendingArchiveBook;
    if (!book?.id) return;
    const rating = Number(data.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5 || Math.round(rating * 2) !== rating * 2) {
      showToast("Choose a half-star rating from 1 to 5.", "error");
      return;
    }
    const reflection = String(data.reflection || "").trim();
    const favoriteMemory = String(data.favoriteMemory || "").trim();
    const milestone = String(data.milestone || "").trim();
    await runCircleOperation(async operation => {
      const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
      await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}`), {
        [`societyRoom/archiveNotes/${book.id}/${operation.uid}`]: {
          reflection: reflection.slice(0, 1200),
          favoriteMemory: favoriteMemory.slice(0, 800),
          milestone: milestone.slice(0, 300),
          updatedAt: Date.now()
        },
        [`finishedBookRatings/${book.title}/${operation.uid}`]: {
          userId: operation.uid,
          name: publicDisplayName(profile.displayName || profile.username || "Reader"),
          rating,
          createdAt: Date.now()
        }
      }));
      showToast("Your reflection and rating have been saved.");
    });
    return;
  }

  if (form.dataset.societyForm === "archive-discussion") {
    const book = societyCirclePendingArchiveBook;
    const message = String(data.message || "").trim();
    if (!book?.id || !message) return;
    await runCircleOperation(async operation => {
      const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
      const item = push(ref(database, `clubs/${operation.clubId}/societyRoom/archiveDiscussions/${book.id}`));
      await circleStep(operation, () => set(item, {
        authorUid: operation.uid,
        authorName: publicDisplayName(profile.displayName || profile.username || "Reader"),
        message: message.slice(0, 700),
        createdAt: Date.now()
      }));
      form.reset();
      showToast("Your circle memory has been shared.");
    });
  }
}

document.addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("#societyCircleExperience, #societyLoungeCircleList, #societyExperienceDialog")) {
    handleSocietyExperienceClick(event);
  }
});
document.addEventListener("submit", event => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("#societyCircleExperience, #societyExperienceDialog")) {
    submitSocietyExperienceForm(event);
  }
});
document.addEventListener("change", event => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  if (event.target.dataset.action === "switch-circle") {
    const circleId = event.target.value;
    if (!societyCircleAvailable.some(circle => circle.id === circleId)) {
      showToast("That Circle is not available to this account.", "error");
      return;
    }
    window.openClubRoom(circleId);
    return;
  }
  if (event.target.id !== "societyBookmarkUnit") return;
  const totalInput = document.getElementById("societyBookmarkTotal");
  const state = getSocietyExperienceState();
  if (!totalInput || !state?.nextRead) return;
  if (event.target.value === "percentage") {
    totalInput.value = "100";
    return;
  }
  const expectedLengthType = event.target.value === "chapter" ? "chapters" : "pages";
  const total = Number(state.nextRead.lengthCount);
  totalInput.value = state.nextRead.lengthType === expectedLengthType && Number.isFinite(total) && total > 0
    ? String(total)
    : "";
});
document.getElementById("societyExperienceDialog")?.addEventListener("close", () => {
  // Native close events are queued. A previous dialog can close and reopen
  // before its event arrives; do not clear the newly opened room record.
  if (document.getElementById("societyExperienceDialog")?.open) return;
  societyCirclePendingDrawId = null;
  societyCirclePendingArchiveBook = null;
  for (const key of [
    "society-archive-notes",
    "society-archive-discussions",
    "society-archive-ratings",
    "finished-reviews",
    "finished-ratings"
  ]) circleSession.stop(key);
});

window.returnToSocietyRoom = function () {
  const screen = document.getElementById("clubScreen");
  const experience = document.getElementById("societyCircleExperience");
  if (experience) experience.hidden = false;
  screen?.classList.add("society-experience-active");
};

window.openClub = async function (clubId) {
  const user = auth.currentUser;
  let clubName;
  let ownerUid;
  let membershipRole = null;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid ||
      typeof clubId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(clubId)) {
    showToast("This circle is not available to this account.", "error");
    return false;
  }
  try {
    clubId = await resolveCircleIdAlias(clubId);
  } catch {
    showToast("Circle membership could not be verified. Please retry.", "error");
    return false;
  }
  if (!isVersionedCircleId(clubId)) {
    showToast("This circle is not available to this account.", "error");
    return false;
  }
  const view = circleSession.open(clubId);
  if (!view) return false;

  try {
    const header = await readCircleWithVerifiedTokenRefresh({
      user,
      isCurrentUser: uid => auth.currentUser?.uid === uid &&
        currentUser?.uid === uid && circleSession.isViewCurrent(view),
      refreshAuth: refreshVerifiedCircleUser,
      read: async () => {
        const summary = await readVerifiedCircleSummary({
          circleId: clubId,
          uid: user.uid,
          isCurrent: () => circleSession.isViewCurrent(view),
          readMembership: () => get(
            ref(database, `circleMembershipsV2/${user.uid}/${clubId}`)
          ),
          readCanonicalRole: () => get(
            ref(database, `clubs/${clubId}/access/members/${user.uid}/role`)
          ),
          readOwner: () => get(ref(database, `clubs/${clubId}/access/ownerUid`)),
          readName: () => get(ref(database, `clubs/${clubId}/name`)),
        });
        if (summary.kind !== "verified") return summary;
        membershipRole = summary.role;
        return {
          ...summary,
          kind: "ready",
          clubName: summary.name,
          membershipRole: summary.role,
        };
      }
    });
    if (!circleSession.isViewCurrent(view) || header?.kind === "stale") return false;
    if (header?.kind === "not-member") {
      circleUnavailable(view);
      return false;
    }
    if (header?.kind !== "ready") {
      circleRecordsNeedRecovery(view);
      return false;
    }
    membershipRole = header.membershipRole;
    clubName = header.clubName;
    ownerUid = header.ownerUid;
    window.currentClubId = clubId;
    window.currentClubName = clubName;
    currentClubOwner = ownerUid;
    currentCircleMembership = {
      role: membershipRole,
      ...(Number.isFinite(header.joinedAt) ? { joinedAt: header.joinedAt } : {}),
    };
    if (!circleSession.authorize(view)) return false;
    const ownRosterEntry = {
      role: membershipRole,
      ...(Number.isFinite(header.joinedAt) ? { joinedAt: header.joinedAt } : {}),
    };
    try {
      const rosterPath = `clubs/${clubId}/access/roster/${user.uid}`;
      const rosterSnapshot = await get(ref(database, rosterPath));
      if (!circleSession.isViewCurrent(view)) return false;
      if (rosterSnapshot.exists()) {
        const existingRoster = rosterSnapshot.val();
        const matchesVerifiedMembership =
          existingRoster?.role === ownRosterEntry.role &&
          existingRoster?.joinedAt === ownRosterEntry.joinedAt &&
          Object.keys(existingRoster || {}).every(key => ["role", "joinedAt"].includes(key));
        if (!matchesVerifiedMembership) {
          showToast("Your Circle roster entry conflicts with verified membership. The room remains available while it is reviewed.", "error");
        }
      } else {
        await set(ref(database, rosterPath), ownRosterEntry);
      }
    } catch {
      if (circleSession.isViewCurrent(view)) {
        showToast("Your Circle roster entry could not be verified. The room remains available.", "error");
      }
    }
  } catch (error) {
    circleUnavailable(view, error);
    return false;
  }

  const showOwnerBadge = isVerifiedV2CircleOwner({
    circleId: clubId,
    uid: user.uid,
    emailVerified: user.emailVerified,
    ownerUid,
    membershipRole
  });
  currentCircleRitualOwner = showOwnerBadge;
  const circlePageTitle = document.getElementById("circlePageTitle");
  if (circlePageTitle) circlePageTitle.innerHTML = `
    <span class="circle-page-name">${escapeHTML(clubName)}</span>
    ${showOwnerBadge ? `
      <span id="circleOwnerBadge" class="circle-owner-badge">
        <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <path d="M2 5.1 6.1 8l2.9-5.2L11.9 8 16 5.1l-1.5 9.2h-11L2 5.1Z"></path>
          <path d="M4 16h10"></path>
        </svg>
        <span>Owner</span>
      </span>
    ` : ""}
  `;
  document.getElementById("clubHero").innerHTML = `
    <div class="club-emblem">📚</div>
    <div>
      <div class="panel-kicker">Current Club</div>
      <h3>${escapeHTML(clubName)}</h3>
      <div class="small" id="clubHeroMemberCount">
  Loading readers...
</div>

<div id="clubMemberPreview" style="
  display:flex;
  align-items:center;
  gap:8px;
  margin-top:12px;
  flex-wrap:wrap;
"></div>

<button
  class="secondary"
  onclick="openMembersModal()"
  style="
    margin-top:12px;
    width:auto;
    padding:10px 16px;
  "
>
  View All Members
</button>
    </div>
  `;


   // Membership is monitored first; a synchronous revocation stops registration.
   listenToMembers(clubId);
    if (ownerUid === user.uid) listenToCircleRequests(clubId);
   listenToCollectionBooks(clubId);
   listenToNextRead(clubId);
   listenToBooksRead(clubId);
   listenToDiscussion(clubId);
   listenToCircleRituals(clubId);
   listenToFeaturedVolumeProgress(clubId);
   listenToSocietyCircleExperience(clubId);
 if (!circleSession.isActive(view)) return false;
 document.getElementById("societyCircleExperience").hidden = false;
 document.getElementById("clubScreen")?.classList.add("society-experience-active");
 showScreen("club");
  return true;
};

window.openClubRoom = async function (clubId) {
  const opening = openClub(clubId);
  const view = circleSession.view;
  const opened = await opening;
  if (!opened || !circleSession.isActive(view)) return false;
  showScreen("club");
  document.getElementById("societyCircleExperience").hidden = false;
  document.getElementById("clubScreen")?.classList.add("society-experience-active");
  return true;
};

function updateNookNextRead(nextRead) {
  const area = document.getElementById("nookNextRead");
  if (!area) return;
  if (!nextRead) { area.innerHTML = `<p class="status">Your next read will appear here.</p>`; return; }
  const imageUrl = safeImageSource(nextRead.image);
  area.innerHTML = `<div class="nook-pick-card">${imageUrl ? `<img class="nook-pick-cover" src="${escapeAttr(imageUrl)}" alt="Book cover">` : `<div class="nook-pick-placeholder">S</div>`}<div class="nook-pick-info"><h3>${escapeHTML(nextRead.title)}</h3>${nextRead.author ? `<div class="small">by ${escapeHTML(nextRead.author)}</div>` : ""}<div class="book-category">${escapeHTML(nextRead.category || "Uncategorized")}</div></div></div>`;
}
function updateNookShelfPreview() {
  const area = document.getElementById("nookCurrentShelf");
  if (!area) return;
  if (!currentClubBooks || currentClubBooks.length === 0) { area.innerHTML = `<p class="status">No books on this circle yet.</p>`; return; }
  const firstBook = currentClubBooks[0];
  area.innerHTML = `<div class="nook-shelf-spine"><div><div class="item-title">${escapeHTML(firstBook.title)}</div>${firstBook.author ? `<div class="small">by ${escapeHTML(firstBook.author)}</div>` : ""}</div><div class="small">${currentClubBooks.length} book${currentClubBooks.length === 1 ? "" : "s"}</div></div>`;
}
window.jumpToCategory = function (category) {
  showScreen("randomizer");
  setTimeout(() => {
    const select = document.querySelector("#shelfOfFateRoot .sf-genre-select");
    if (select && [...select.options].some(option => option.value === category)) {
      select.value = category;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }, 100);
};

async function setPersonalBookStatusFromFate(bookId, status) {
  const user = auth.currentUser;
  const session = personalLibrarySession?.current;
  const isCurrent = () => !!user && user.emailVerified === true &&
    auth.currentUser?.uid === user.uid && currentUser?.uid === user.uid &&
    personalLibrarySession?.isCurrent(session) && session?.uid === user.uid;
  if (!isCurrent() || !personalLibrarySession.hasBook(session, bookId) ||
      !currentLibraryBooks.some(book => book.id === bookId)) {
    return { ok: false, message: "This book is no longer available in your library." };
  }

  try {
    const currentBookSnapshot = await get(
      ref(database, `users/${user.uid}/readerProfile/currentlyReadingBookId`)
    );
    if (!isCurrent()) {
      return { ok: false, message: "Your sign-in changed before the update finished." };
    }
    const savedCurrentBookId = currentBookSnapshot.val();
    const currentBookId = typeof savedCurrentBookId === "string" ? savedCurrentBookId : "";
    const nextCurrentBookId = status === "In Progress"
      ? bookId
      : currentBookId === bookId ? "" : currentBookId;
    if (nextCurrentBookId !== currentBookId) {
      await update(
        ref(database, `users/${user.uid}/readerProfile`),
        { currentlyReadingBookId: nextCurrentBookId }
      );
      if (!isCurrent()) {
        return { ok: false, message: "Your sign-in changed before the update finished." };
      }
    }

    const result = await runTransaction(
      ref(database, `users/${user.uid}/library/${bookId}`),
      current => {
        if (!isCurrent() || !isExistingPersonalBook(current, bookId)) return;
        return { ...current, status, updatedAt: Date.now() };
      },
      { applyLocally: false }
    );
    if (!isCurrent()) return { ok: false, message: "Your sign-in changed before the update finished." };
    if (!result.committed) {
      return { ok: false, message: nextCurrentBookId !== currentBookId
        ? "The reading selection changed, but the book's shelf status did not. Please review your Nook and try again."
        : "This book could not be updated. Your library is unchanged." };
    }
    showToast(status === "Want to Read" ? "Saved to Want to Read." : "Moved to Currently Reading.");
    return { ok: true };
  } catch (error) {
    if (isCurrent()) {
      console.error("Shelf of Fate book status update failed:", error);
      showToast("This book could not be updated. Your library is unchanged.", "error");
    }
    return { ok: false, message: "This book could not be updated. Your library is unchanged." };
  }
}

shelfOfFate = createShelfOfFate({
  root: document.getElementById("shelfOfFateRoot"),
  getBooks: () => currentLibraryBooks,
  setBookStatus: setPersonalBookStatusFromFate,
  safeCoverUrl: url => safeImageSource(url),
  onBackToNook: () => showScreen("nook"),
  onError: error => console.error("Shelf of Fate action failed:", error),
});
function renderBookRandomizerShelf() {
  shelfOfFate?.render();
}

function renderFateDecidesShelf() {
  const clubShelf = document.getElementById("randomizerBooksClub");
  if (!clubShelf) return;

  if (!currentCollectionBooks || currentCollectionBooks.length === 0) {
    clubShelf.innerHTML = `<p class="status">Add books to The Collection first.</p>`;
    return;
  }

  clubShelf.innerHTML = currentCollectionBooks.slice(0, 6).map(book => `
    <div class="randomizer-spine" id="collectionRandomizerBook-${escapeAttr(book.id)}">
      <div class="randomizer-spine-title">${escapeHTML(book.title)}</div>
      <div class="randomizer-spine-author">${escapeHTML(book.author || "Unknown")}</div>
    </div>
  `).join("");
}

function renderClubCollection() {
  const collection = document.getElementById("clubCollectionGrid");
  if (!collection) return;

  if (!currentCollectionBooks || currentCollectionBooks.length === 0) {
    collection.innerHTML = `
      <div class="bookshelf-row">
        <button
          class="library-book-spine add-book-spine"
          onclick="openAddCollectionBookModal()"
        >
          <div>＋</div>
          <div>Add<br>Book</div>
        </button>
      </div>
    `;
    return;
  }

  const circleRows = [];

  for (let i = 0; i < currentCollectionBooks.length; i += 4) {
    const rowBooks = currentCollectionBooks.slice(i, i + 4);

    circleRows.push(`
      <div class="bookshelf-row">
        ${rowBooks.map(book => renderLibrarySpine(book)).join("")}
      </div>
    `);
  }

  collection.innerHTML = `
  <div class="bookshelf-row">
    ${currentCollectionBooks.map(book => renderLibrarySpine(book)).join("")}

    <button
      class="library-book-spine add-book-spine"
      onclick="openAddCollectionBookModal()"
    >
      <div>＋</div>
      <div>Add<br>Book</div>
    </button>
  </div>
`;
}
function renderNookCollection() {
  const shelf = document.getElementById("nookCollectionShelf");
  const visibleBooks = currentLibraryBooks;
  personalShelves.render(shelf, "nook", visibleBooks);
  requestAnimationFrame(fitNookShelfPreview);
  const heading = document.getElementById("phase4b1-shelf-heading");
  if (heading) heading.textContent = "My Collection";
  const copy = document.querySelector("#nookScreen .phase4b1-nook-copy");
  if (copy) copy.textContent = "A glimpse of your books, arranged just as you left them.";

  let count = document.getElementById("nookShelfCount");
  if (!count && shelf) {
    count = document.createElement("p");
    count.id = "nookShelfCount";
    count.className = "nook-shelf-count";
    shelf.closest(".nook-bookshelf")?.after(count);
  }
}

function fitNookShelfPreview() {
  const shelf = document.getElementById("nookCollectionShelf");
  const track = shelf?.querySelector(".personal-shelf-track");
  if (!track || track.clientWidth === 0) return;
  let shown = 0;
  const bounds = track.getBoundingClientRect();
  const nodes = [...track.querySelectorAll(".personal-shelf-book")];
  for (const node of nodes) node.hidden = false;
  nodes.sort((a, b) => Number(a.dataset.previewOrder) - Number(b.dataset.previewOrder));
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    const inside = rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
      rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
    if (!inside || shown >= 10) {
      node.hidden = true;
      continue;
    }
    shown++;
  }
  const total = currentLibraryBooks.length;
  shelf.setAttribute("aria-label", `Preview showing ${shown} of ${total} collection books`);
  const count = document.getElementById("nookShelfCount");
  if (count) count.textContent = total > shown
    ? `Showing ${shown} of ${total} books · ${total - shown} more in My Collection`
    : `${total} ${total === 1 ? "book" : "books"} in your collection`;
}
window.addEventListener("resize", fitNookShelfPreview);
if (typeof ResizeObserver === "function") {
  const nookShelfHost = document.getElementById("nookCollectionShelf");
  if (nookShelfHost) new ResizeObserver(fitNookShelfPreview).observe(nookShelfHost);
}

function renderNookCurrentlyReading(state = {}) {
  const nook = document.getElementById("nookScreen");
  if (!nook) return;
  let section = document.getElementById("nookCurrentlyReading");
  if (!section) {
    section = document.createElement("section");
    section.id = "nookCurrentlyReading";
    section.className = "nook-current-reading";
    section.setAttribute("aria-labelledby", "nook-current-reading-title");
    const home = nook.querySelector(".phase4b1-nook-home");
    if (home) nook.insertBefore(section, home);
    else nook.append(section);
  }

  const uid = state.uid;
  const signedInOwner = uid &&
    currentUser?.uid === uid &&
    auth.currentUser?.uid === uid &&
    auth.currentUser?.emailVerified === true;
  if (!signedInOwner) {
    nookReadingState = { uid: null, book: null, books: [], status: "idle" };
    nookReadingSelection = null;
    section.hidden = true;
    section.replaceChildren();
    return;
  }

  if (nookReadingState.uid !== uid) nookReadingSelection = null;
  nookReadingState = state;
  const readingBooks = (state.books || []).filter(book =>
    book.status === "In Progress" || book.id === state.book?.id);
  const selected = readingBooks.find(book => book.id === nookReadingSelection)
    || readingBooks.find(book => book.id === state.book?.id)
    || readingBooks[0] || null;
  nookReadingSelection = selected?.id || null;
  section.hidden = false;
  section.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "nook-current-reading-heading";
  const headingCopy = document.createElement("div");
  const kicker = document.createElement("p");
  kicker.className = "nook-current-reading-kicker";
  kicker.textContent = "A story in hand";
  const title = document.createElement("h2");
  title.id = "nook-current-reading-title";
  title.textContent = "Currently Reading";
  headingCopy.append(kicker, title);
  heading.append(headingCopy);
  section.append(heading);

  if (!selected) {
    const empty = document.createElement("p");
    empty.className = "nook-current-reading-empty";
    empty.textContent = state.status === "loading"
      ? "Loading your selected book…"
      : state.status === "error"
        ? "Your selected book could not be verified right now."
        : "Nothing open just now. Choose a book in Reader or mark one In Progress.";
    section.append(empty);
    return;
  }

  const book = selected;
  const stage = document.createElement("div");
  stage.className = "nook-current-reading-stage";
  const cover = document.createElement("button");
  cover.type = "button";
  cover.className = "nook-current-book";
  let swipedReading = false;
  cover.setAttribute("aria-label", `Open ${book.title}, by ${book.author || "Unknown author"}`);
  cover.addEventListener("click", () => {
    if (swipedReading) { swipedReading = false; return; }
    if (nookReadingState.uid === auth.currentUser?.uid) window.openBookModal(book.id, "library");
  });
  const coverTitle = document.createElement("span");
  coverTitle.className = "nook-current-book-title";
  coverTitle.textContent = book.title;
  const coverAuthor = document.createElement("span");
  coverAuthor.className = "nook-current-book-author";
  coverAuthor.textContent = book.author || "Unknown author";
  cover.append(coverTitle, coverAuthor);
  const imageUrl = safeImageUrl(book.image, window.location.href);
  if (imageUrl) {
    const image = document.createElement("img");
    image.className = "nook-current-book-image";
    image.src = imageUrl;
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.addEventListener("error", () => image.remove(), { once: true });
    cover.append(image);
  }
  const details = document.createElement("div");
  details.className = "nook-current-reading-details";
  const storyTitle = document.createElement("h3");
  storyTitle.textContent = book.title;
  const author = document.createElement("p");
  author.textContent = book.author || "Unknown author";
  details.append(storyTitle, author);
  stage.append(cover, details);
  section.append(stage);
  if (readingBooks.length > 1) {
    const controls = document.createElement("div");
    controls.className = "nook-reading-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Choose a currently reading book");
    const cycle = direction => {
      const index = readingBooks.findIndex(item => item.id === nookReadingSelection);
      nookReadingSelection = readingBooks[(index + direction + readingBooks.length) % readingBooks.length].id;
      renderNookCurrentlyReading(nookReadingState);
    };
    const previous = document.createElement("button");
    previous.type = "button";
    previous.textContent = "‹";
    previous.setAttribute("aria-label", "Previous currently reading book");
    previous.addEventListener("click", () => cycle(-1));
    const position = document.createElement("span");
    position.setAttribute("role", "status");
    position.textContent = `${readingBooks.findIndex(item => item.id === selected.id) + 1} of ${readingBooks.length}`;
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "›";
    next.setAttribute("aria-label", "Next currently reading book");
    next.addEventListener("click", () => cycle(1));
    controls.append(previous, position, next);
    details.append(controls);
    let start = null;
    stage.addEventListener("pointerdown", event => { start = { x: event.clientX, y: event.clientY }; });
    stage.addEventListener("pointerup", event => {
      if (!start) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
        swipedReading = true;
        cycle(dx < 0 ? 1 : -1);
      }
    });
    stage.addEventListener("pointercancel", () => { start = null; });
  }
}
let personalLibrarySession = null;
const personalShelves = createPersonalShelves({
  getBooks: () => currentLibraryBooks,
  getUid: () => currentUser?.uid,
  getSession: () => libraryArrangementSession?.current ?? null,
  getSavedArrangement: () => libraryArrangementSession?.saved ?? null,
  dimensions: dimensionsV4,
  renderSpine: renderLibrarySpine,
  saveArrangement: (uid, scene, session) =>
    libraryArrangementSession.save(session, scene, (owner, updater, options) =>
      runTransaction(ref(database, `users/${owner}/shelfArrangementV2`), updater, options))
});
libraryArrangementSession = createLibraryArrangementSession({
  getAuthUid: () => auth.currentUser?.uid,
  subscribe: (uid, callback, onError) => {
    let v2 = null, v1 = null, v2Ready = false, v1Ready = false, active = true;
    const publish = () => {
      if (active && v2Ready && v1Ready) callback({ val: () => ({ v2, v1 }) });
    };
    const stopV2 = onValue(ref(database, `users/${uid}/shelfArrangementV2`), snapshot => {
      v2 = snapshot.val() || null;
      v2Ready = true;
      publish();
    }, onError);
    const stopV1 = onValue(ref(database, `users/${uid}/shelfArrangementV1`), snapshot => {
      v1 = snapshot.val() || null;
      v1Ready = true;
      publish();
    }, onError);
    return () => {
      active = false;
      stopV2();
      stopV1();
    };
  },
  onSnapshot: () => {
    if (currentLibraryBooks.length) {
      renderMyLibrary();
      renderNookCollection();
    }
  },
  onReset: () => personalShelves.resetSession(),
  onError: () => showToast("Your bookshelf arrangement could not be loaded. Your existing book positions are unchanged.", "error")
});
personalLibrarySession = createPersonalLibrarySession({
  getAuthUid: () => auth.currentUser?.uid,
  subscribe: (uid, callback, onError) =>
    onValue(ref(database, `users/${uid}/library`), callback, onError),
  onReset: () => {
    currentLibraryBooks = [];
    currentLibrarySearch = "";
    const search = document.getElementById("librarySearchInput");
    if (search) search.value = "";
    const bookModal = document.getElementById("bookModal");
    if (bookModal && bookModal.dataset.circleView !== "true") {
      bookModal.style.display = "none";
      document.getElementById("bookModalBody")?.replaceChildren();
      delete bookModal.dataset.bookmarkView;
    }
    if (bookBeingEditedType === "library") closeEditBookModal();
    closeAddLibraryBookModal();
    personalShelves.resetSession();
    renderBookRandomizerShelf();
  },
  onError: () => showToast("Your library could not be loaded. Please sign in again.", "error"),
  onSnapshot: snapshot => {
    const books = snapshot.val() || {};

    currentLibraryBooks = Object.entries(books)
  .map(([id, value]) => ({
    id,
    ...value
  }))
  .sort((a, b) => {
    const orderA =
      Number.isFinite(Number(a.shelfOrder))
        ? Number(a.shelfOrder)
        : Number.MAX_SAFE_INTEGER;

    const orderB =
      Number.isFinite(Number(b.shelfOrder))
        ? Number(b.shelfOrder)
        : Number.MAX_SAFE_INTEGER;

    return orderA - orderB;
  });

    renderMyLibrary();
    renderNookCollection();
    renderBookRandomizerShelf();
  }
});
function listenToPersonalLibrary(session = personalLibrarySession.current) {
  personalLibrarySession.listen(session);
}
async function signOutWithLibraryCleanup() {
  const circleUser = auth.currentUser;
  const circleEnd = circleSession.end();
  const friendshipUser = auth.currentUser;
  const friendshipEnd = friendshipSession.end();
  personalLibrarySession.end();
  libraryArrangementSession.end();
  stopBookmarkListener();
  clearBookmarkDisplays();
  try {
    await signOut(auth);
  } catch (error) {
    // An unsuccessful sign-out must not revive the invalidated session.
    const user = auth.currentUser;
    if (personalLibrarySession.current === null &&
        user && user.emailVerified && currentUser?.uid === user.uid) {
      listenToPersonalLibrary(personalLibrarySession.begin(user.uid));
      const arrangement = libraryArrangementSession.begin(user.uid);
      if (arrangement) libraryArrangementSession.listen(arrangement);
      listenForBookmarks(personalLibrarySession.current);
    }
    if (user?.uid === friendshipUser?.uid && friendshipSession.canRecover(friendshipEnd, user)) {
      const recovered = friendshipSession.begin(user);
      if (FRIENDS_ACTIONS_ENABLED) {
        listenForFriendRequests(recovered);
        listenForFriends(recovered);
      }
    }
    if (user?.uid === circleUser?.uid && circleSession.canRecover(circleEnd, user)) {
      circleSession.begin(user);
      listenToUserClubs();
      // Do not silently reopen a private circle after a failed sign-out.
    }
    throw error;
  }
}
function listenToClubBooks(clubId) {
  onValue(ref(database, "clubs/" + clubId + "/books"), (snapshot) => {
    const books = snapshot.val() || {};
    currentClubBooks = Object.entries(books).map(([id, value]) => ({ id, ...value }));
    updateNookShelfPreview();
    renderBookRandomizerShelf();
    
    document.getElementById("bookCount").textContent =
      currentClubBooks.length + " book" + (currentClubBooks.length === 1 ? "" : "s");

    if (currentClubBooks.length === 0) {
      document.getElementById("libraryGrid").innerHTML =
        `<p class="status">Your circle is waiting for its first story.</p>`;
      return;
    }

    document.getElementById("libraryGrid").innerHTML = `
      <div class="bookshelf-row">
        ${currentClubBooks.slice(0, 4).map(book => renderLibrarySpine(book)).join("")}
        ${currentClubBooks.length < 4 ? `<button class="library-book-spine add-book-spine" onclick="document.getElementById('bookTitle').focus()"><div>＋</div><div>Add<br>Book</div></button>` : ""}
      </div>
      <div class="bookshelf-row">
        ${currentClubBooks.slice(4, 7).map(book => renderLibrarySpine(book)).join("")}
        <button class="library-book-spine add-book-spine" onclick="document.getElementById('bookTitle').focus()"><div>＋</div><div>Add<br>Book</div></button>
      </div>
      <div style="margin-top:14px;">
        ${currentClubBooks.map(book => renderBookCard(book, false)).join("")}
      </div>
    `;
  });
}
function listenToCollectionBooks(clubId) {
  listenCircle("collection", clubId, "collection",
    (snapshot) => {

      const books = snapshot.val() || {};

      currentCollectionBooks = Object.entries(books).map(
        ([id, value]) => ({
          id,
          ...value
        })
      );

      renderClubCollection();
      renderFateDecidesShelf();
    }
  );
}
function renderMyLibrary() {
  const library = document.getElementById("libraryGrid");
  if (!library) return;
  const filteredBooks = filterLibraryBooks(currentLibraryBooks, currentLibraryFilter, currentLibrarySearch);
  const counts = countLibraryBookStatuses(currentLibraryBooks);
  const totalCount = document.getElementById("phase3g-book-count");
  if (totalCount && !document.getElementById("bookmarksScreen")?.classList.contains("active")) totalCount.textContent = `${currentLibraryBooks.length} ${currentLibraryBooks.length === 1 ? "VOLUME" : "VOLUMES"}`;
  const collectionTabCount = document.getElementById("libraryCollectionTabCount");
  if (collectionTabCount) collectionTabCount.textContent = currentLibraryBooks.length;
  const statusSelect = document.getElementById("libraryStatusSelect");
  if (statusSelect) statusSelect.value = currentLibraryFilter;
  document.querySelectorAll("#collectionScreen [data-filter-count]").forEach((count) => {
    count.textContent = String(counts[count.dataset.filterCount] ?? 0);
  });
  const resultCount = document.getElementById("libraryResultCount");
  if (resultCount) {
    resultCount.textContent = `${filteredBooks.length} ${filteredBooks.length === 1 ? "book" : "books"} on your shelves`;
    const hint = document.createElement("span");
    hint.textContent = "Select a spine to open its details.";
    resultCount.append(hint);
  }
  const hasActiveSearch = currentLibrarySearch.trim().length > 0;
  const hasActiveFilter = currentLibraryFilter !== "All";
  personalShelves.render(library, "collection", filteredBooks, {
    emptyMessage: currentLibraryBooks.length && (hasActiveSearch || hasActiveFilter)
      ? "No books match these filters."
      : "Your collection is waiting for its books."
  });
}
window.setLibraryFilter = function (filter, button) {
  currentLibraryFilter = filter;

  document.querySelectorAll("#collectionScreen .phase3g-reading-filters button").forEach((tab) => {
    tab.classList.remove("active");
    tab.setAttribute("aria-pressed", "false");
  });

  if (button) {
    button.classList.add("active");
    button.setAttribute("aria-pressed", "true");
  }

  renderMyLibrary();
};
window.setLibrarySearch = function (query) {
  currentLibrarySearch = String(query || "");
  renderMyLibrary();
};
function renderSpineCard(book) {
  return `
    <div class="spine-card" title="${escapeAttr(book.title)}">
      <div class="spine-title">${escapeHTML(book.title)}</div>
      <div class="spine-author">${escapeHTML(book.author || "Unknown")}</div>
    </div>
  `;
}
function getBookSpineDimensions(book) {
  const count = Number(book.lengthCount);
  const type = book.lengthType || "pages";

  // Default size for books that don't have length information yet.
  if (!count || count <= 0) {
  const seed = String(book.id || book.title || "book")
    .split("")
    .reduce(
      (total, character) =>
        total + character.charCodeAt(0),
      0
    );

  const widthSeed = seed % 5;
  const heightSeed = Math.floor(seed / 5) % 5;

  const widths = [58, 66, 76, 88, 98];
  const heights = [172, 184, 196, 208, 220];

  return {
    width: widths[widthSeed],
    height: heights[heightSeed]
  };
}

  /*
    Convert chapters to an approximate page count ONLY for visual sizing.

    We're not changing the actual stored book information.
    This just gives chapter-based books reasonable dimensions.
  */
  const estimatedPages =
    type === "chapters"
      ? count * 12
      : count;

  /*
    THICKNESS
    Short books = thinner spine
    Long books = thicker spine

    Clamp prevents extremely thin or enormous books.
  */
  const width = Math.round(
    Math.max(
      58,
      Math.min(
        102,
        55 + estimatedPages * 0.075
      )
    )
  );

  /*
    HEIGHT
    Real books aren't taller simply because they have more pages,
    so page count does NOT directly determine height.

    Instead, each title gets a small, consistent variation.
  */
  const seed = String(book.id || book.title || "book")
    .split("")
    .reduce(
      (total, character) =>
        total + character.charCodeAt(0),
      0
    );

  const heightVariation = (seed % 27) - 13;

  const height = 196 + heightVariation;

  return {
    width,
    height
  };
}
function renderLibrarySpine(book, source = "library") {
  const dimensions = getBookSpineDimensions(book);
  const palettes = ["palette-olive", "palette-oxblood", "palette-blue", "palette-plum", "palette-umber", "palette-forest"];
  const paletteSeed = String(book.id || book.title || "book")
    .split("")
    .reduce((total, character) => total + character.charCodeAt(0), 0);
  const palette = palettes[paletteSeed % palettes.length];
  const titleClass = Array.from(String(book.title || "")).length > 22
    ? " library-spine-title--long"
    : "";

  return `
    <div
      class="library-book-spine ${palette}"
      title="${escapeAttr(book.title)}"
      onclick="openBookModal(${escapeInlineJson(book.id)}, ${escapeInlineJson(source)})"
      style="
        cursor:pointer;
        --book-height:${dimensions.height}px;
        width:${dimensions.width}px;
        height:${dimensions.height}px;
        flex:0 0 ${dimensions.width}px;
      "
    >
      <div class="library-spine-title${titleClass}">
        ${escapeHTML(book.title)}
      </div>

      <div class="library-spine-author">
        ${escapeHTML(book.author || "Unknown")}
      </div>

      <div class="library-spine-status">
        ${escapeHTML(book.category || "Want to Read")}
      </div>
    </div>
  `;
}

function renderBookCard(book, finished) {
  const canEdit =
    currentUser &&
    (
      currentClubOwner === currentUser.uid ||
      book.addedBy === currentUser.uid ||
      !book.addedBy
    );

  return `
    <div class="book-item">
      <div class="book-card-polished">
        ${
          safeImageSource(book.image)
            ? `<img class="book-mini-cover" src="${escapeAttr(safeImageSource(book.image))}" alt="Book cover">`
            : `<div class="book-mini-placeholder">S</div>`
        }

        <div class="book-info">
          <div class="item-title">${escapeHTML(book.title)}</div>

          ${
            book.author
              ? `<div class="small">by ${escapeHTML(book.author)}</div>`
              : ""
          }

          <div class="book-actions">
            ${
              finished
                ? `
                  <button
                    class="danger"
                    onclick="deleteFinishedBook(${escapeInlineJson(book.id)})"
                  >
                    Remove
                  </button>
                `
                : canEdit
                  ? `
                    <button
                      class="secondary"
                      onclick="editBook(${escapeInlineJson(book.id)})"
                    >
                      Edit Book
                    </button>

                    <button
                      class="danger"
                      onclick="deleteCollectionBook(${escapeInlineJson(book.id)})"
                    >
                      Delete Book
                    </button>
                  `
                  : ""
            }
          </div>
        </div>
      </div>
    </div>
  `;
}
function renderPersonalBookCard(book) {
  return `
    <div class="book-item">
      <div class="book-card-polished">
        ${
          safeImageSource(book.image)
            ? `<img class="book-mini-cover" src="${escapeAttr(safeImageSource(book.image))}" alt="Book cover">`
            : `<div class="book-mini-placeholder">S</div>`
        }

        <div class="book-info">
          <div class="item-title">${escapeHTML(book.title)}</div>

          ${
            book.author
              ? `<div class="small">by ${escapeHTML(book.author)}</div>`
              : ""
          }

          <div class="book-category">
  ${escapeHTML(book.category || "Uncategorized")}
</div>

<div style="margin-top:18px;">
  <select
    onchange="updateBookStatus(${escapeInlineJson(book.id)}, this.value)"
    class="modal-select"
  >
    <option value="Want to Read"
      ${(book.status || "Want to Read") === "Want to Read" ? "selected" : ""}>
      Want to Read
    </option>

    <option value="In Progress"
      ${book.status === "In Progress" ? "selected" : ""}>
      In Progress
    </option>

    <option value="Completed"
      ${book.status === "Completed" ? "selected" : ""}>
      Completed
    </option>
  </select>
</div>

          <div class="book-actions">
            <button
  class="secondary"
  onclick="event.stopPropagation(); openEditBookModal(${escapeInlineJson(book.id)}, 'library')"
>
  Edit Book
</button>

            <button class="danger" onclick="deletePersonalBook(${escapeInlineJson(book.id)})">
              Delete Book
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

window.openBookModal = function (bookId, source = "library") {
  const modal = document.getElementById("bookModal");
  const body = document.getElementById("bookModalBody");

  if (!modal || !body) return;

  const isBookmark = source === "bookmark";
  const book = isBookmark
    ? currentBookmarkBooks.find(b => b.id === bookId)
    : currentLibraryBooks.find(b => b.id === bookId) ||
      currentCollectionBooks.find(b => b.id === bookId);

  if (!book) {
    alert("Book not found.");
    return;
  }

  if (isBookmark) {
    openDiscoveryRecord(book.id);
    return;
  }

  const isCollectionBook =
    !isBookmark && currentCollectionBooks.some(b => b.id === bookId);
  modal.dataset.circleView = String(isCollectionBook);
  modal.dataset.bookmarkView = String(isBookmark);

  body.innerHTML = `
    <div class="book-detail-page">

      <div class="book-detail-topbar">
        <button class="book-back-btn" onclick="closeBookModal()">←</button>

        <button
          class="book-bookmark-btn"
          onclick="event.stopPropagation(); saveToBookmarks(${escapeInlineJson(book)})"
          title="Save to Dog-Eared Pages"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 3h12v18l-6-4-6 4V3z"></path>
          </svg>
        </button>
      </div>

      <div class="book-detail-hero">
        ${
          safeImageSource(book.image)
            ? `<img class="book-detail-cover" src="${escapeAttr(safeImageSource(book.image))}" alt="Book cover">`
            : `<div class="book-detail-placeholder">${escapeHTML((book.title || "S").charAt(0))}</div>`
        }

        <div class="book-detail-info">
          <h2>${escapeHTML(book.title || "Untitled Book")}</h2>

          ${
            book.author
              ? `<p class="book-detail-author">by ${escapeHTML(book.author)}</p>`
              : ""
          }

          <div class="book-detail-meta">
  ${escapeHTML(book.genre || book.category || "Genre Unknown")}
  ${
  book.lengthCount
    ? ` • ${escapeHTML(book.lengthCount)} ${book.lengthType === "chapters" ? "chapters" : "pages"}`
    : ""
}
</div>

<div class="book-detail-rating">
  ${
    book.rating
      ? `★★★★★ ${escapeHTML(book.rating)}`
      : ""
  }
</div>

         
        </div>
      </div>

      <div class="book-detail-divider"></div>

      <section class="book-detail-section">
        <h3>Synopsis</h3>
        <p>
  ${
    book.synopsis
      ? escapeHTML(book.synopsis)
      : "More book details coming soon."
  }
</p>
      </section>

      ${
        !isBookmark && canManageBook(book, isCollectionBook ? "collection" : "library")
          ? `
            <div class="book-actions">
              <button
                class="secondary"
                onclick="event.stopPropagation(); openEditBookModal(${escapeInlineJson(book.id)}, '${isCollectionBook ? "collection" : "library"}')"
              >
                Edit Book
              </button>

              <button
                class="danger"
                onclick="event.stopPropagation(); closeBookModal(); ${isCollectionBook ? `deleteCollectionBook(${escapeInlineJson(book.id)})` : `deletePersonalBook(${escapeInlineJson(book.id)})`}"
              >
                Delete Book
              </button>
            </div>
          `
          : ""
      }

    </div>
  `;

  modal.style.display = "flex";
};

window.closeBookModal = function () {
  const modal = document.getElementById("bookModal");
  if (modal) modal.style.display = "none";
};
window.openAddCollectionBookModal = function () {
  const modal = document.getElementById("addCollectionBookModal");

  if (modal) {
    document.querySelector(".phone-frame").classList.add("modal-open");
    modal.style.display = "flex";
  }
};

window.closeAddCollectionBookModal = function () {
  const modal = document.getElementById("addCollectionBookModal");

  if (modal) {
    document.querySelector(".phone-frame").classList.remove("modal-open");
    modal.style.display = "none";
  }
};
let bookBeingEditedId = null;
let bookBeingEditedType = null;
window.openAddLibraryBookModal = function () {

  const modal = document.getElementById("addLibraryBookModal");

  if (modal) {
    modal.style.display = "flex";
  }

};

window.closeAddLibraryBookModal = function () {

  const modal = document.getElementById("addLibraryBookModal");

  if (modal) {
    modal.style.display = "none";
  }

};

window.addBookToPersonalLibrary = async function () {

  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  const title =
    document.getElementById("libraryBookTitle").value.trim();

  const author =
    document.getElementById("libraryBookAuthor").value.trim();

  const category =
    document.getElementById("libraryBookCategory").value;

  const image =
    document.getElementById("libraryBookImage").value.trim();
const status =
  document.getElementById("libraryBookStatus").value;
  if (!title) {
    alert("Enter a book title.");
    return;
  }

  const bookRef = push(
    ref(database, "users/" + currentUser.uid + "/library")
  );

  await set(bookRef, {
  title,
  author,
  category,
  status,
  image,
  createdAt: Date.now()
});

  document.getElementById("libraryBookTitle").value = "";
  document.getElementById("libraryBookAuthor").value = "";
  document.getElementById("libraryBookImage").value = "";

  closeAddLibraryBookModal();

  alert("Book added to My Library.");
};
window.openEditBookModal = function (bookId, type) {
  bookBeingEditedId = bookId;
  bookBeingEditedType = type;

  const book =
    type === "collection"
      ? currentCollectionBooks.find(b => b.id === bookId)
      : currentLibraryBooks.find(b => b.id === bookId);

  if (!book) {
    alert("Book not found.");
    return;
  }

  document.getElementById("editBookTitle").value = book.title || "";
  document.getElementById("editBookAuthor").value = book.author || "";
  

document.getElementById("editBookGenre").value =
  book.genre || "";

document.getElementById("editBookLengthType").value =
  book.lengthType || "pages";

document.getElementById("editBookLengthCount").value =
  book.lengthCount || "";

document.getElementById("editBookSynopsis").value =
  book.synopsis || "";

document.getElementById("editBookImage").value =
  book.image || "";
  document.querySelector(".phone-frame").classList.add("modal-open");
  document.getElementById("editBookModal").style.display = "flex";
};

window.closeEditBookModal = function () {
  document.querySelector(".phone-frame").classList.remove("modal-open");
  document.getElementById("editBookModal").style.display = "none";
  bookBeingEditedId = null;
  bookBeingEditedType = null;
};
window.opencircleSettingsModal = function () {
  if (!window.currentClubId) {
    alert("Open a circle first.");
    return;
  }

  document.querySelector(".phone-frame").classList.add("modal-open");
  document.getElementById("circleSettingsModal").style.display = "flex";
};

window.closecircleSettingsModal = function () {
  document.querySelector(".phone-frame").classList.remove("modal-open");
  document.getElementById("circleSettingsModal").style.display = "none";
};

window.editCurrentcircleName = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");

  const [ownerSnapshot, nameSnapshot] = await Promise.all([
    circleStep(operation, () => get(ref(database, `clubs/${operation.clubId}/access/ownerUid`))),
    circleStep(operation, () => get(ref(database, `clubs/${operation.clubId}/name`)))
  ]);
  if (!nameSnapshot.exists()) return alert("Circle not found.");
  if (ownerSnapshot.val() !== operation.uid) {
    return alert("Only the circle creator can rename this circle.");
  }

  const newName = prompt("Edit circle name:", nameSnapshot.val() || "");
  if (newName === null) return;
  if (!newName.trim()) return alert("circle name cannot be blank.");

  await circleStep(operation, () => set(
    ref(database, `clubs/${operation.clubId}/name`),
    newName.trim()
  ));

  closecircleSettingsModal();
  showToast("circle updated.");
  });
};

window.copyCurrentCircleInvite = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");

  const inviteLink =
    window.location.origin + window.location.pathname + "?club=" + window.currentClubId;

  try {
    await circleStep(operation, () => navigator.clipboard.writeText(inviteLink));
    showToast("Invite link copied.");
  } catch (error) {
    if (!operation.valid()) return;
    prompt("Copy this invite link:", inviteLink);
  }
  });
};

function isCircleLeaveCurrent(state) {
  return circleLeaveState === state && circleSession.isCurrent(state.account) &&
    auth.currentUser?.uid === state.uid && currentUser?.uid === state.uid;
}

function showCircleLeaveStatus(state, message, retry = false) {
  if (!isCircleLeaveCurrent(state)) return;
  const status = document.getElementById("circleLeaveStatus");
  if (!status) return;
  const copy = document.createElement("p");
  copy.textContent = message;
  status.replaceChildren(copy);
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = "Retry leaving";
    button.addEventListener("click", () => leaveCircleMembership(state.clubId, state));
    status.append(button);
  }
  status.hidden = false;
  if (circleSession.isViewCurrent(state.view)) {
    if (retry) {
      closecircleSettingsModal();
      showScreen("nook");
    } else {
      showToast(message);
    }
  }
}

function closeCircleForLeave(state) {
  if (!isCircleLeaveCurrent(state) || !circleSession.isViewCurrent(state.view)) return;
  state.closingOwnView = true;
  try {
    circleSession.closeCircle(state.view);
  } finally {
    state.closingOwnView = false;
  }
  showScreen("nook");
}

async function removeCircleMemberAndIndex(state, navigationPaths, step) {
  const canonicalMemberPath =
    `readerCirclesV2/${state.clubId}/access/members/${state.uid}`;
  const canonicalRosterPath =
    `readerCirclesV2/${state.clubId}/access/roster/${state.uid}`;
  const memberIndexPath =
    `circleMembershipsV2/${state.uid}/${state.clubId}`;

  try {
    await step(() => set(ref(database, canonicalMemberPath), null));
  } catch (error) {
    if (error === CIRCLE_SESSION_ENDED || !circleSession.isCurrent(state.account)) {
      throw error;
    }
    const remainingMember = await step(() =>
      get(ref(database, `${canonicalMemberPath}/role`)));
    if (remainingMember.exists()) throw error;
  }

  const cleanupPaths = new Set([
    canonicalRosterPath,
    memberIndexPath,
    ...navigationPaths,
  ]);
  const patch = Object.fromEntries([...cleanupPaths].map(path => [path, null]));
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await step(() => update(ref(database), patch));
      return true;
    } catch (error) {
      if (error === CIRCLE_SESSION_ENDED || !circleSession.isCurrent(state.account)) {
        throw error;
      }
      const [roleSnapshot, ...remainingSnapshots] = await Promise.all([
        step(() => get(ref(database, `${canonicalMemberPath}/role`))),
        ...[...cleanupPaths].map(path => step(() => get(ref(database, path)))),
      ]);
      if (roleSnapshot.exists()) throw error;
      if (remainingSnapshots.every(snapshot => !snapshot.exists())) return true;
      if (attempt === 3) {
        throw error;
      }
    }
  }
  return false;
}

// Revoke canonical access first. Separate discovery cleanup remains safe to
// retry and cannot let a live Circle disappear from verified counts.
async function leaveCircleMembership(clubId, retryState = null) {
  const account = circleSession.current;
  const view = circleSession.view;
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true || currentUser?.uid !== user.uid ||
      !circleSession.isCurrent(account) || !/^[A-Za-z0-9_-]{1,128}$/.test(clubId || "")) return;
  if (retryState) {
    if (!isCircleLeaveCurrent(retryState) || retryState.busy) return;
  } else {
    if (!circleSession.isActive(view) || view.clubId !== clubId || circleLeaveState?.busy) return;
    if (!confirm("Leave this circle?")) return;
    if (!circleSession.isCurrent(account) || !circleSession.isActive(view)) return;
  }
  const state = retryState || {
    uid: user.uid, clubId, account, view, busy: false, submitted: false, closingOwnView: false
  };
  circleLeaveState = state;
  state.busy = true;
  state.submitted = false;
  const step = async action => {
    if (!isCircleLeaveCurrent(state)) throw CIRCLE_SESSION_ENDED;
    const result = await action();
    if (!isCircleLeaveCurrent(state)) throw CIRCLE_SESSION_ENDED;
    return result;
  };
  showCircleLeaveStatus(state, "Checking whether this membership can safely leave.");
  try {
    const indexSnapshot = await step(() => get(ref(
      database, `circleMembershipsV2/${state.uid}/${state.clubId}`
    )));
    const indexEntry = indexSnapshot.val();
    if (!indexSnapshot.exists() || indexEntry?.status !== "active" ||
        !["owner", "member"].includes(indexEntry?.role)) {
      showCircleLeaveStatus(state,
        "No active canonical membership was found. No records were changed; verification is required before cleanup.");
      return;
    }
    const canonicalMemberFields = await step(() =>
      readOwnCanonicalMemberFields(state.clubId, state.uid));
    const memberRole = canonicalMemberFields.role;
    if (!canonicalMemberFields.exists && memberRole === null) {
      if (!retryState || indexEntry.role !== "member") {
        closeCircleForLeave(state);
        showCircleLeaveStatus(state,
          "This membership has already ended. No further records were changed; the Circle list will verify and clear any stale entry.");
        return;
      }
      state.submitted = true;
      showCircleLeaveStatus(state,
        "Your membership has ended. Finishing cleanup of its personal Circle entries.");
      const navigationPaths = await step(() =>
        circleNavigationPathsForLeave(state.uid, state.clubId, step));
      await removeCircleMemberAndIndex(state, navigationPaths, step);
      closeCircleForLeave(state);
      showCircleLeaveStatus(state, "You left the circle. Its books and shared records were preserved.");
      showToast("You left the circle.");
      return;
    }
    if (!canonicalMemberFields.exists || memberRole !== indexEntry.role ||
        (canonicalMemberFields.invitationId ?? null) !==
          (indexEntry.invitationId ?? null)) {
      const navigation = await step(() =>
        get(ref(database, `users/${state.uid}/clubs/${state.clubId}`)));
      closeCircleForLeave(state);
      showCircleLeaveStatus(state, navigation.exists()
        ? "Canonical membership could not be verified. No records were changed; the remaining list entry was not removed."
        : "Your canonical membership could not be verified. No further records were changed.");
      return;
    }
    if (memberRole === "owner") {
      showCircleLeaveStatus(state, "The circle owner cannot leave. Ownership transfer is not available.");
      return;
    }
    if (memberRole !== "member") {
      showCircleLeaveStatus(state, "This membership cannot be left under the current policy. No records were changed.");
      return;
    }
    const ownerSnapshot = await step(() =>
      get(ref(database, `clubs/${state.clubId}/access/ownerUid`)));
    const ownerUid = ownerSnapshot.val();
    if (typeof ownerUid !== "string" || !ownerUid || ownerUid === state.uid) {
      showCircleLeaveStatus(state, "Leaving is unavailable because canonical ownership is not confirmed.");
      return;
    }
    if (indexEntry.invitationId !== undefined) {
      if (typeof indexEntry.invitationId !== "string" ||
          !/^[A-Za-z0-9_-]{8,64}$/.test(indexEntry.invitationId)) {
        showCircleLeaveStatus(state,
          "This membership has a malformed invitation reference. No records were changed.");
        return;
      }
      const invitation = await step(() => get(ref(database,
        `circleInvitations/${state.uid}/${state.clubId}/${indexEntry.invitationId}`)));
      if (invitation.val()?.clubId !== state.clubId ||
          invitation.val()?.issuedBy !== ownerUid || invitation.val()?.status !== "consumed") {
        showCircleLeaveStatus(state,
          "Leaving is unavailable until the existing invitation is finalized. No records were changed.");
        return;
      }
    }
    const navigationPaths = await circleNavigationPathsForLeave(
      state.uid,
      state.clubId,
      step,
    );
    state.submitted = true;
    showCircleLeaveStatus(state, "Leaving is pending. Waiting for server acknowledgement; no success is assumed.");
    await removeCircleMemberAndIndex(state, navigationPaths, step);
    closeCircleForLeave(state);
    showCircleLeaveStatus(state, "You left the circle. Its books and shared records were preserved.");
    showToast("You left the circle.");
  } catch (error) {
    if (error === CIRCLE_SESSION_ENDED || !isCircleLeaveCurrent(state)) return;
    const denied = isFriendshipPermissionDenied(error);
    showCircleLeaveStatus(state, denied
      ? "Leaving was denied. No successful leave acknowledgement was received. Recheck your membership and retry."
      : "Leaving was not confirmed. Check your connection and retry; no success is assumed.", true);
  } finally {
    state.busy = false;
  }
}

window.leaveCurrentcircle = function () {
  return leaveCircleMembership(window.currentClubId);
};

function circleDeletionUnavailable() {
  showToast("Circle deletion is temporarily unavailable. No records were changed.", "error");
}

window.deleteCurrentcircle = circleDeletionUnavailable;
window.saveEditedBook = async function () {
  if (bookBeingEditedType === "collection") {
    return runCircleOperation(operation => saveEditedBookForSession(operation));
  }
  return saveEditedBookForSession(null);
};
async function saveEditedBookForSession(operation) {
  if (!bookBeingEditedId || !bookBeingEditedType) {
    alert("No book selected.");
    return;
  }

  const title = document.getElementById("editBookTitle").value.trim();
  const author = document.getElementById("editBookAuthor").value.trim();
  const genre = document.getElementById("editBookGenre").value.trim();
  const lengthType = document.getElementById("editBookLengthType").value;
  const lengthCount = document.getElementById("editBookLengthCount").value.trim();
  const synopsis = document.getElementById("editBookSynopsis").value.trim();
  const image = document.getElementById("editBookImage").value.trim();

  if (!title) {
    alert("Enter a book title.");
    return;
  }

  const path =
    bookBeingEditedType === "collection"
      ? "clubs/" + window.currentClubId + "/collection/" + bookBeingEditedId
      : "users/" + currentUser.uid + "/library/" + bookBeingEditedId;

  const save = () => update(ref(database, path), {
    title,
    author,
    genre,
    lengthType,
    lengthCount,
    synopsis,
    image,
    updatedAt: Date.now()
  });
  if (operation) await circleStep(operation, save);
  else await save();

  closeEditBookModal();
  closeBookModal();

  showToast("Book updated.");
}

window.updateBookStatus = async function (
  bookId,
  typeOrStatus,
  optionalStatus
) {
  if (!currentUser) {
    showToast("Please sign in first.", "error");
    return;
  }

  const isThreeArgumentCall =
    typeof optionalStatus !== "undefined";

  const type = isThreeArgumentCall
    ? typeOrStatus
    : "library";

  const status = isThreeArgumentCall
    ? optionalStatus
    : typeOrStatus;

  if (!bookId || !status) {
    showToast("Could not update the book status.", "error");
    return;
  }

  if (type === "collection" && !window.currentClubId) {
    showToast("Open a reading circle first.", "error");
    return;
  }

  const path =
    type === "collection"
      ? `clubs/${window.currentClubId}/collection/${bookId}`
      : `users/${currentUser.uid}/library/${bookId}`;
  const operation = type === "collection" ? circleSession.capture() : null;
  if (type === "collection" && !operation) return;

  try {
    const save = () => update(ref(database, path), {
      status,
      updatedAt: Date.now()
    });
    if (operation) await circleStep(operation, save);
    else await save();

    const modal = document.getElementById("bookModal");

    if (modal && modal.style.display === "flex") {
      closeBookModal();
    }

    showToast(`Book moved to ${status}.`);
  } catch (error) {
    if (operation) {
      if (error !== CIRCLE_SESSION_ENDED) {
        if (operation.valid()) circleUnavailable(operation.view, error);
      }
      return;
    }
    console.error("Book status update failed:", error);
    showToast("The book status could not be updated.", "error");
  }
};
function listenToNextRead(clubId) {
  listenCircle("next-read", clubId, "nextRead", (snapshot) => {
    const nextRead = snapshot.val();
window.currentNextRead = nextRead;
    updateNookNextRead(nextRead);

    const marginaliaTitle = document.getElementById("marginaliaBookTitle");
    const marginaliaAuthor = document.getElementById("marginaliaBookAuthor");
    const area = document.getElementById("nextReadArea");

    if (!area) return;

    if (!nextRead) {
      window.currentNextRead = null;
      area.innerHTML = `<p class="status">No next read set yet.</p>`;

      if (marginaliaTitle) marginaliaTitle.textContent = "Current Read";
      if (marginaliaAuthor) marginaliaAuthor.textContent = "Open a shelf to see notes.";

      return;
    }

    if (marginaliaTitle) marginaliaTitle.textContent = nextRead.title || "Current Read";
    if (marginaliaAuthor) marginaliaAuthor.textContent = nextRead.author || "";

    area.innerHTML = `
      <div class="club-current-read">
      <div class="club-hero-heading">
  <h1>Current Read</h1>
  <p>Reading together as a club</p>
</div>
        <div class="club-current-top">

  <div class="club-current-cover">
    ${
      safeImageSource(nextRead.image)
        ? `<img src="${escapeAttr(safeImageSource(nextRead.image))}" alt="Book cover">`
        : `<div class="cover-placeholder">S</div>`
    }
  </div>

  <div class="club-current-info">

    <h2>${escapeHTML(nextRead.title)}</h2>

    ${
      nextRead.author
        ? `<p class="club-current-author">by ${escapeHTML(nextRead.author)}</p>`
        : ""
    }
    <div class="book-category">
  ${escapeHTML(nextRead.category || "Featured Volume")}
</div>
<div class="club-reading-together">

  <div id="featuredReaderRow" class="featured-reader-row">
    <div class="featured-reader-avatar">✦</div>
  </div>
  <div id="featuredReaderCount" class="featured-reader-count">
  Loading readers...
</div>
</div>
  </div>
            
        </div>

        <div class="club-progress-box new-club-progress">

  <div class="club-progress-head">
    <h3>Reading Goal</h3>
  </div>

  <div class="reading-goal-summary goal-combined-panel">

    <div>
      <p class="mini-label">Current Goal</p>
      <strong id="readingGoalDisplay">Chapters 1–5</strong>
    </div>

    <div>
      <p class="mini-label">Due</p>
      <strong id="readingDueDisplay">May 30</strong>
      <div id="readingDueCountdown" class="due-countdown">
  —
</div>
    </div>

  </div>

  <div class="goal-bar-row">
    <div class="progress-bar-shell">
      <div id="clubProgressFill" class="progress-bar-fill"></div>
    </div>

    <strong id="goalProgressPercent">0%</strong>
  </div>

  <div class="goal-card-footer">
    <span id="goalProgressMessage">Most are on track! ✨</span>

    <button class="goal-details-btn" onclick="openReadingGoalModal()">
      View Details ›
    </button>
  </div>

</div>


<div class="club-progress-card">

  <div class="club-progress-head">
    <h3>Club Progress</h3>
    <span class="chapter-pill">46 Chapters</span>
  </div>

  <div id="clubProgressContent" class="club-progress-grid">

  <div>
    <p class="mini-label">Club Completion</p>
    <strong id="clubProgressPercentText">0%</strong>
  </div>

  <div>
    <p class="mini-label">Status</p>
    <p id="chapterCountText">No progress yet.</p>
  </div>

</div>

</div>


<div class="checked-in-card">

  <div id="memberCheckinsList" class="reader-checkin-row"></div>

  <div class="progress-actions">

    <button class="secondary" onclick="checkInForBook()">
  Check In for Goal
</button>

    <button id="finishedBookBtn" onclick="finishFeaturedBook()" disabled>
      Finished Book 🔒
    </button>

  </div>

  <p id="finishLockText" class="helper">
    Everyone must check in before finishing this book.
  </p>

</div>
      </div>
    `;
  });
}
function listenToBooksRead(clubId) {
  listenCircle("books-read", clubId, "booksRead", (snapshot) => {
    const booksRead = snapshot.val() || {};
    const finishedBooks = Object.entries(booksRead).map(([id, value]) => ({ id, ...value }));

    document.getElementById("booksReadCount").textContent = finishedBooks.length + " read";

    if (finishedBooks.length === 0) {
      document.getElementById("booksReadList").innerHTML =
        `<p class="status">No finished reads yet. Your club history will live here.</p>`;
      return;
    }

    document.getElementById("booksReadList").innerHTML =
  finishedBooks.map(book => `
    <div onclick="openFinishedBookDetails(${escapeInlineJson(book)})">
      ${renderBookCard(book, true)}
    </div>
  `).join("");
  });
}

function listenToMembers(clubId) {
  const memberCount = document.getElementById("clubHeroMemberCount");
  const preview = document.getElementById("clubMemberPreview");
  const modalList = document.getElementById("membersModalList");

  const view = circleSession.view;
  listenCircle("members", clubId, "access/roster", async (snapshot, valid) => {
    if (!valid()) return;
    const members = snapshot.val() || {};
    const ownRosterEntry = members[view.session.uid];
    const expectedMembership = currentCircleMembership;
    const ownRosterMatchesCanonical = expectedMembership &&
      ownRosterEntry?.role === expectedMembership.role &&
      ownRosterEntry?.joinedAt === expectedMembership.joinedAt &&
      Object.keys(ownRosterEntry || {}).every(key => ["role", "joinedAt"].includes(key));
    if (!ownRosterMatchesCanonical) {
      // The roster is a privacy-safe display projection, not an authorization
      // source. A missing projection must not revoke a verified membership.
      // Recheck only this Reader's canonical role before keeping the room open.
      try {
        const [roleSnapshot, joinedAtSnapshot, ownerSnapshot] = await Promise.all([
          get(ref(database, `clubs/${clubId}/access/members/${view.session.uid}/role`)),
          get(ref(database, `clubs/${clubId}/access/members/${view.session.uid}/joinedAt`)),
          get(ref(database, `clubs/${clubId}/access/ownerUid`)),
        ]);
        if (!valid()) return;
        const canonicalRole = roleSnapshot.val();
        const canonicalJoinedAt = joinedAtSnapshot.val();
        const canonicalOwnerUid = ownerSnapshot.val();
        if (!["owner", "member"].includes(canonicalRole) ||
            typeof canonicalOwnerUid !== "string" ||
            (canonicalRole === "owner") !== (canonicalOwnerUid === view.session.uid)) {
          circleUnavailable(view);
          return;
        }
        currentClubOwner = canonicalOwnerUid;
        currentCircleMembership = {
          role: canonicalRole,
          ...(Number.isFinite(canonicalJoinedAt) ? { joinedAt: canonicalJoinedAt } : {}),
        };
        if (canonicalRole !== "owner" || canonicalOwnerUid !== view.session.uid) {
          document.getElementById("circleOwnerBadge")?.remove();
        }
        currentMemberAvatarsHTML = "";
        if (memberCount) memberCount.textContent = "Member list unavailable";
        if (preview) preview.innerHTML = "";
        if (modalList) {
          modalList.innerHTML =
            `<p class="status">The member list is incomplete. Your Circle access remains verified.</p>`;
        }
        const featuredReaderRow = document.getElementById("featuredReaderRow");
        if (featuredReaderRow) featuredReaderRow.innerHTML = "";
        const featuredReaderCount = document.getElementById("featuredReaderCount");
        if (featuredReaderCount) featuredReaderCount.textContent = "Member list unavailable";
        return;
      } catch (error) {
        circleUnavailable(view, error);
        return;
      }
    }
    const ownerUid = currentClubOwner;
    if (ownRosterEntry?.role !== "owner" ||
      ownerUid !== view.session.uid) {
      document.getElementById("circleOwnerBadge")?.remove();
    }
    const memberIds = Object.keys(members).filter(uid =>
      ["owner", "member"].includes(members[uid]?.role)
    );

    if (memberCount) {
      memberCount.textContent = "Member count unavailable";
    }

    if (memberIds.length === 0) {
      if (preview) preview.innerHTML = "";
      if (modalList) modalList.innerHTML = `<p class="status">No members yet.</p>`;
      return;
    }

    const canonicalOwnerUid = typeof ownerUid === "string" &&
      members[ownerUid]?.role === "owner" ? ownerUid : null;
    const modalMemberIds = [...memberIds].sort((left, right) => {
      const leftIsOwner = left === canonicalOwnerUid;
      const rightIsOwner = right === canonicalOwnerUid;
      if (leftIsOwner !== rightIsOwner) return leftIsOwner ? -1 : 1;
      return left < right ? -1 : left > right ? 1 : 0;
    });
    const visibleMemberIds = memberIds.slice(0, 4);
    const profiles = new Map();

    for (const uid of new Set([...visibleMemberIds, ...modalMemberIds])) {
      const userData = await readPublicProfile(uid);
      if (!valid()) return;

      const displayName = publicDisplayName(userData.username);
      const avatarPhoto = profilePhotoForDisplay(userData);
      const avatarValue = userData.avatar || "📚";
      const avatarHTML = avatarValue === "photo" && avatarPhoto
        ? `<img src="${escapeAttr(avatarPhoto)}"
            style="
              width:100%;
              height:100%;
              border-radius:50%;
              object-fit:cover;
              display:block;
            ">`
        : escapeHTML(avatarValue === "photo"
          ? initialsForReader(displayName)
          : avatarValue);

      profiles.set(uid, {displayName, avatarHTML});
    }

    let previewHTML = "";
    let modalHTML = "";

    for (const uid of visibleMemberIds) {
      const {avatarHTML} = profiles.get(uid);
      previewHTML += `
        <div onclick="openMembersModal()" style="
          width:38px;
          height:38px;
          border-radius:50%;
          display:flex;
          align-items:center;
          justify-content:center;
          background:linear-gradient(145deg,var(--gold-soft),var(--gold));
          color:#120b06;
          font-weight:700;
          font-size:.9rem;
        ">
          ${avatarHTML}
        </div>
      `;
    }

    for (const uid of modalMemberIds) {
      const {displayName, avatarHTML} = profiles.get(uid);
      const role = members[uid]?.role;
      const isCanonicalOwner = uid === canonicalOwnerUid && role === "owner";
      const roleHTML = isCanonicalOwner
        ? `<span class="circle-owner-badge member-owner-badge">
            <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d="M2 5.1 6.1 8l2.9-5.2L11.9 8 16 5.1l-1.5 9.2h-11L2 5.1Z"></path>
              <path d="M4 16h10"></path>
            </svg>
            <span>Owner</span>
          </span>`
        : role === "member"
          ? `<span class="circle-member-role">Member</span>`
          : `<span class="circle-member-role member-role-unavailable">Role unavailable</span>`;

      modalHTML += `
        <div class="book-item member-roster-row">
          <div class="item-title member-roster-title">
            ${avatarHTML}
            <span class="member-roster-name">${escapeHTML(displayName)}</span>
            ${roleHTML}
          </div>
          <button class="secondary" onclick="openReaderProfile(${escapeInlineJson(uid)})">
            View Profile
          </button>
        </div>
      `;
    }

    currentMemberAvatarsHTML = previewHTML;

    if (preview) preview.innerHTML = previewHTML;
    if (modalList) modalList.innerHTML = modalHTML;

    const featuredReaderRow =
      document.getElementById("featuredReaderRow");

    if (featuredReaderRow) {
      featuredReaderRow.innerHTML = previewHTML;
    }
    const featuredReaderCount =
      document.getElementById("featuredReaderCount");

    if (featuredReaderCount) {
      featuredReaderCount.textContent = "Member count unavailable";
    }
  });
}

function listenToDiscussion(clubId) {
  listenCircle("discussion", clubId, "discussion", (snapshot) => {
    const discussion = snapshot.val() || {};

    const comments = Object.entries(discussion)
      .map(([id, value]) => ({ id, ...value }))
      .sort((a, b) => a.createdAt - b.createdAt);

    const lists = [
      document.getElementById("discussionList"),
      document.getElementById("discussionListClub")
    ].filter(Boolean);

    if (lists.length === 0) return;

    if (comments.length === 0) {
      lists.forEach(list => {
        list.innerHTML = `<p class="status">No notes yet. Start the conversation.</p>`;
      });
      return;
    }

    const discussionHTML = comments.map(comment => {
      const rawLegacyPhoto = typeof comment.authorAvatarPhoto === "string"
        ? comment.authorAvatarPhoto : "";
      const legacyPhoto = /^users\//u.test(rawLegacyPhoto)
        ? "" : safeImageSource(rawLegacyPhoto);
      const fallbackAvatar = escapeHTML(
        comment.authorAvatar && comment.authorAvatar !== "photo"
          ? comment.authorAvatar
          : (comment.authorAlias || "R").charAt(0).toUpperCase()
      );
      const avatarMarkup = comment.authorAvatar === "photo" && legacyPhoto
        ? `<img src="${escapeAttr(legacyPhoto)}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`
        : comment.authorAvatar === "photo" && comment.authorId
          ? `<span data-reader-avatar-fallback>${fallbackAvatar}</span>
             <img data-reader-avatar-uid="${escapeAttr(comment.authorId)}"
               alt="" hidden style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`
          : fallbackAvatar;
      return `
      <div class="note-card" onclick="toggleReactionPicker(${escapeInlineJson(comment.id)})">
        <div class="comment-row">
          <div class="comment-avatar">
            ${avatarMarkup}
</div>

          <div class="comment-content">
            <div class="comment-alias">
              ${escapeHTML(comment.authorAlias || "Reader")}
            </div>

            <div class="note-message">
              ${escapeHTML(comment.message)}
            </div>

            <div class="comment-time">
              ${formatTimeAgo(comment.createdAt)}${comment.editedAt ? " · edited" : ""}
            </div>

            ${currentUser && comment.authorId === currentUser.uid ? `
              <div class="book-actions">
                <button
                  class="secondary"
                  onclick="event.stopPropagation(); window.editDiscussionComment(${escapeInlineJson(comment.id)})"
                >
                  Edit Note
                </button>

                <button
                  class="danger"
                  onclick="event.stopPropagation(); window.deleteDiscussionComment(${escapeInlineJson(comment.id)})"
                >
                  Delete Note
                </button>
              </div>
            ` : ""}

            <div class="reaction-summary">
              ❤️ ${escapeHTML(comment.reactions?.heart || 0)}
              📚 ${escapeHTML(comment.reactions?.book || 0)}
              👀 ${escapeHTML(comment.reactions?.eyes || 0)}
              😭 ${escapeHTML(comment.reactions?.cry || 0)}
            </div>

            <div id="reactionPicker-${escapeAttr(comment.id)}" class="reaction-picker">
              <button onclick="event.stopPropagation(); reactToComment(${escapeInlineJson(comment.id)}, 'heart')">❤️</button>
              <button onclick="event.stopPropagation(); reactToComment(${escapeInlineJson(comment.id)}, 'book')">📚</button>
              <button onclick="event.stopPropagation(); reactToComment(${escapeInlineJson(comment.id)}, 'eyes')">👀</button>
              <button onclick="event.stopPropagation(); reactToComment(${escapeInlineJson(comment.id)}, 'cry')">😭</button>
            </div>
          </div>
        </div>
      </div>
    `;
    }).join("");

    lists.forEach(list => {
      list.innerHTML = discussionHTML;
      hydrateDiscussionPhotos(list);
    });
  });
}

function hydrateDiscussionPhotos(list) {
  const sessionGenerationAtStart = readerAccountGeneration;
  list.querySelectorAll("img[data-reader-avatar-uid]").forEach(image => {
    const uid = image.dataset.readerAvatarUid;
    if (!uid || currentUser?.emailVerified !== true) return;
    let photoPromise = discussionProfilePhotoCache.get(uid);
    if (!photoPromise) {
      photoPromise = Promise.all([
        get(ref(database, `users/${uid}/avatar`)),
        get(ref(database, `users/${uid}/avatarPhoto`)),
      ]).then(([avatarSnapshot, photoSnapshot]) => {
        if (avatarSnapshot.val() !== "photo") return "";
        return safeImageSource(photoSnapshot.val()) || "";
      }).catch(() => "");
      discussionProfilePhotoCache.set(uid, photoPromise);
    }
    void photoPromise.then(source => {
      if (!source || !image.isConnected ||
          sessionGenerationAtStart !== readerAccountGeneration ||
          image.dataset.readerAvatarUid !== uid) return;
      image.src = source;
      image.hidden = false;
      const fallback = image.parentElement?.querySelector("[data-reader-avatar-fallback]");
      if (fallback) fallback.hidden = true;
    }).catch(() => {});
  });
}

function clearActiveCircleRitual() {
  circleSession.stop("ritual-prompt");
  circleSession.stop("ritual-responses");
  currentCircleRitualId = null;
  currentCircleRitualResponses = {};
  currentCircleRitualPrompt = null;
  for (const id of ["ritualActiveContent", "ritualResponsesList"]) {
    document.getElementById(id)?.replaceChildren();
  }
  const response = document.getElementById("ritualResponseInput");
  if (response) response.value = "";
  for (const id of ["ritualParticipation", "closeCircleRitualButton"]) {
    const element = document.getElementById(id);
    if (element) element.hidden = true;
  }
}

function resumeCircleRitualRead(state, pending) {
  if (circleRitualListenerState !== state || state.recovery !== pending ||
      !pending.operation.valid() || !pending.confirmed || !pending.hasNext ||
      pending.nextId === pending.ritualId) return;
  state.recovery = null;
  const status = document.getElementById("ritualStatus");
  status?.replaceChildren();
  if (status) status.hidden = true;
  try {
    state.render(pending.nextId);
  } catch (error) {
    if (pending.operation.valid() && circleRitualListenerState === state)
      circleUnavailable(state.view, error);
  }
}

function recoverCircleRitualRead(error, {owner, key, valid}) {
  const state = circleRitualListenerState;
  if (!valid() || !isFriendshipPermissionDenied(error) ||
      !["ritual-prompt", "ritual-responses"].includes(key) ||
      state?.view !== owner || !/^v2_[A-Za-z0-9_-]{1,124}$/.test(owner.clubId) ||
      !currentCircleRitualId) return false;
  const operation = circleSession.capture();
  if (!operation || operation.view !== owner) return false;
  const pending = {
    operation, ritualId:currentCircleRitualId, confirmed:false, hasNext:false
  };
  state.recovery = pending;
  // A closing ritual can revoke these reads before the active-pointer event
  // arrives. Quarantine old content immediately; keep canonical access watched.
  clearActiveCircleRitual();
  showCircleRitualStatus("Checking access to the current ritual…");
  const current = () => operation.valid() &&
    circleRitualListenerState === state && state.recovery === pending;
  Promise.resolve().then(async () => {
    const membership = await circleStep(operation, () => get(ref(
      database, `circleMembershipsV2/${operation.uid}/${operation.clubId}`
    )));
    if (!current()) return;
    const ownerSnapshot = await circleStep(operation, () => get(ref(
      database, `clubs/${operation.clubId}/access/ownerUid`
    )));
    if (!current()) return;
    const role = membership.val()?.role;
    const ownerUid = ownerSnapshot.val();
    if (membership.val()?.status !== "active" ||
        !["owner", "member"].includes(role) ||
        typeof ownerUid !== "string" || !ownerUid ||
        (role === "owner" && ownerUid !== operation.uid)) {
      circleUnavailable(owner);
      return;
    }
    pending.confirmed = true;
    // Do not infer closure from get(activeRitualId): SDK get() can return the
    // existing listen cache before its pointer event. Wait for that listener.
    showCircleRitualStatus(
      "Ritual content is temporarily unavailable. Reopen this circle to retry if it does not update."
    );
    resumeCircleRitualRead(state, pending);
  }).catch(failure => {
    if (current()) circleUnavailable(owner, failure);
  });
  return true;
}

function clearCircleRitualUI() {
  circleRitualListenerState = null;
  clearActiveCircleRitual();
  currentCircleRitualSuggestions = {};
  circleRitualInFlight = null;
  pendingCircleRitualPublish = null;
  pendingCircleRitualSuggestion = null;
  for (const id of ["ritualActiveContent", "ritualSuggestionList", "ritualStatus"]) {
    document.getElementById(id)?.replaceChildren();
  }
  const status = document.getElementById("ritualStatus");
  if (status) status.hidden = true;
  const pill = document.getElementById("ritualStatusPill");
  if (pill) pill.textContent = "No active ritual";
  const participation = document.getElementById("ritualParticipation");
  if (participation) participation.hidden = true;
  const ownerControls = document.getElementById("ritualOwnerControls");
  if (ownerControls) ownerControls.hidden = true;
  const ownerSuggestions = document.getElementById("ritualOwnerSuggestions");
  if (ownerSuggestions) ownerSuggestions.hidden = true;
  const closeButton = document.getElementById("closeCircleRitualButton");
  if (closeButton) closeButton.hidden = true;
  for (const id of ["ritualResponseInput", "ritualPromptInput", "ritualSuggestionInput"]) {
    const input = document.getElementById(id);
    if (input) input.value = "";
  }
}

function showCircleRitualStatus(message, actionLabel = "", action = null) {
  const status = document.getElementById("ritualStatus");
  if (!status) return;
  status.replaceChildren();
  const copy = document.createElement("p");
  copy.textContent = message;
  status.append(copy);
  if (actionLabel && typeof action === "function") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = actionLabel;
    button.addEventListener("click", action);
    status.append(button);
  }
  status.hidden = false;
}

function ritualTypeLabel(type) {
  return type === "sunday-bookmark"
    ? "The Sunday Bookmark"
    : type === "between-the-lines" ? "Between the Lines" : "Circle Ritual";
}

function safeCircleRitualAttributionName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || name.length > 80 || /[@<>\u0000-\u001f\u007f]/u.test(name)) return null;
  return name;
}

function circleRitualAttributionText(prompt, name) {
  if (!prompt || typeof prompt.sourceSuggestionId !== "string" ||
      !/^[A-Za-z0-9_-]{8,64}$/.test(prompt.sourceSuggestionId) ||
      typeof prompt.sourceSuggestionAuthorUid !== "string" ||
      !prompt.sourceSuggestionAuthorUid || prompt.sourceSuggestionAuthorUid.length > 128) {
    return null;
  }
  return `A little inspiration from ${safeCircleRitualAttributionName(name) || "a fellow reader"}`;
}

async function resolveCircleRitualAttribution(prompt, operation) {
  const fallback = circleRitualAttributionText(prompt, null);
  if (!fallback || !operation?.valid()) return null;
  let name = null;
  try {
    const profile = await circleStep(operation, () => get(ref(
      database, `users/${prompt.sourceSuggestionAuthorUid}/username`
    )));
    if (!operation.valid()) return null;
    name = profile.val();
  } catch {
    if (!operation.valid()) return null;
  }
  return circleRitualAttributionText(prompt, name);
}

function updateCircleRitualResponseButton(response) {
  const button = document.getElementById("ritualResponseSaveButton");
  if (!button) return;
  button.textContent = response && typeof response.text === "string"
    ? "Update My Response"
    : "Save My Response";
}

function renderCircleRitualResponses() {
  const list = document.getElementById("ritualResponsesList");
  if (!list) return;
  list.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = "Circle responses";
  list.append(heading);
  const entries = Object.entries(currentCircleRitualResponses || {});
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "helper";
    empty.textContent = "No responses yet. Add a few lines when you’re ready.";
    list.append(empty);
    return;
  }
  for (const [, response] of entries) {
    if (!response || typeof response.text !== "string") continue;
    const card = document.createElement("article");
    card.className = "ritual-response";
    const author = document.createElement("strong");
    author.textContent = response.memberUid === currentUser?.uid ? "Your response" : "Circle member";
    const text = document.createElement("p");
    text.textContent = response.text;
    card.append(author, text);
    list.append(card);
  }
}

function renderCircleRitualPrompt(ritualId, prompt) {
  const content = document.getElementById("ritualActiveContent");
  if (!content) return false;
  content.replaceChildren();
  if (!prompt || prompt.ritualId !== ritualId ||
      !["sunday-bookmark", "between-the-lines"].includes(prompt.type) ||
      typeof prompt.prompt !== "string" || prompt.spoilerSafe !== true) {
    return false;
  }
  const label = document.createElement("div");
  label.className = "ritual-type-label";
  label.textContent = ritualTypeLabel(prompt.type);
  const text = document.createElement("p");
  text.className = "ritual-prompt";
  text.textContent = prompt.prompt;
  if (circleRitualAttributionText(prompt, null)) {
    const attribution = document.createElement("p");
    attribution.id = "ritualPromptAttribution";
    attribution.className = "helper ritual-attribution";
    attribution.hidden = true;
    content.append(label, text, attribution);
  } else {
    content.append(label, text);
  }
  const responses = document.createElement("div");
  responses.id = "ritualResponsesList";
  responses.className = "ritual-responses-list";
  content.append(responses);
  renderCircleRitualResponses();
  document.getElementById("ritualStatusPill").textContent = "Now active";
  document.getElementById("ritualParticipation").hidden = false;
  document.getElementById("closeCircleRitualButton").hidden = !currentCircleRitualOwner;
  const response = currentCircleRitualResponses?.[currentUser?.uid];
  const input = document.getElementById("ritualResponseInput");
  if (input) input.value = typeof response?.text === "string" ? response.text : "";
  updateCircleRitualResponseButton(response);
  return true;
}

function renderCircleRitualSuggestions(suggestions) {
  const list = document.getElementById("ritualSuggestionList");
  if (!list) return;
  list.replaceChildren();
  const entries = [];
  for (const [authorUid, byId] of Object.entries(suggestions || {})) {
    for (const [suggestionId, suggestion] of Object.entries(byId || {})) {
      if (suggestion && typeof suggestion === "object") {
        entries.push({authorUid, suggestionId, suggestion});
      }
    }
  }
  entries.sort((left, right) =>
    (Number(left.suggestion.createdAt) || 0) - (Number(right.suggestion.createdAt) || 0)
  );
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "status";
    empty.textContent = "No suggestions yet.";
    list.append(empty);
    return;
  }
  for (const {authorUid, suggestionId, suggestion} of entries) {
    const article = document.createElement("article");
    article.className = "ritual-suggestion";
    const type = document.createElement("div");
    type.className = "ritual-type-label";
    type.textContent = `${ritualTypeLabel(suggestion.type)} · ${suggestion.status || "pending"}`;
    const prompt = document.createElement("p");
    prompt.textContent = suggestion.prompt || "";
    article.append(type, prompt);
    if (suggestion.status === "pending") {
      const actions = document.createElement("div");
      actions.className = "ritual-suggestion-actions";
      const alreadyActive = currentCircleRitualPrompt?.sourceSuggestionAuthorUid === authorUid &&
        currentCircleRitualPrompt?.sourceSuggestionId === suggestionId;
      const use = document.createElement("button");
      use.type = "button";
      use.className = "primary";
      use.textContent = alreadyActive ? "Confirm selected" : "Publish this prompt";
      use.disabled = !alreadyActive && !!currentCircleRitualId;
      use.addEventListener("click", () => alreadyActive
        ? reviewCircleRitualSuggestion(authorUid, suggestionId, "selected")
        : publishCircleRitual(suggestion.type, suggestion.prompt, {authorUid, suggestionId})
      );
      const decline = document.createElement("button");
      decline.type = "button";
      decline.className = "secondary";
      decline.textContent = "Decline";
      decline.addEventListener("click", () =>
        reviewCircleRitualSuggestion(authorUid, suggestionId, "declined")
      );
      actions.append(use, decline);
      article.append(actions);
    }
    list.append(article);
  }
}

function listenToCircleRituals(clubId) {
  const view = circleSession.view;
  const state = {view, recovery:null, render:null};
  circleRitualListenerState = state;
  const ownerControls = document.getElementById("ritualOwnerControls");
  const ownerSuggestions = document.getElementById("ritualOwnerSuggestions");
  if (ownerControls) ownerControls.hidden = !currentCircleRitualOwner;
  if (ownerSuggestions) ownerSuggestions.hidden = !currentCircleRitualOwner;
  if (currentCircleRitualOwner) {
    listenCircle("ritual-suggestions", clubId, "rituals/suggestions", snapshot => {
      currentCircleRitualSuggestions = snapshot.val() || {};
      renderCircleRitualSuggestions(currentCircleRitualSuggestions);
    });
  }
  state.render = ritualId => {
    if (circleRitualListenerState !== state || !circleSession.isActive(view)) return;
    clearActiveCircleRitual();
    const content = document.getElementById("ritualActiveContent");
    content?.replaceChildren();
    const participation = document.getElementById("ritualParticipation");
    if (participation) participation.hidden = true;
    const closeButton = document.getElementById("closeCircleRitualButton");
    if (closeButton) closeButton.hidden = true;
    if (ritualId === null) {
      const pill = document.getElementById("ritualStatusPill");
      if (pill) pill.textContent = "No active ritual";
      renderCircleRitualSuggestions(currentCircleRitualSuggestions);
      const empty = document.createElement("p");
      empty.className = "status";
      empty.textContent = "No active ritual right now.";
      content?.append(empty);
      return;
    }
    if (typeof ritualId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(ritualId)) {
      circleUnavailable(view);
      return;
    }
    currentCircleRitualId = ritualId;
    renderCircleRitualSuggestions(currentCircleRitualSuggestions);
    const pill = document.getElementById("ritualStatusPill");
    if (pill) pill.textContent = "Loading ritual…";
    listenCircle("ritual-prompt", clubId, `rituals/prompts/${ritualId}`, (promptSnapshot, valid) => {
      if (!valid()) return;
      if (!promptSnapshot.exists()) {
        circleUnavailable(view);
        return;
      }
      currentCircleRitualPrompt = promptSnapshot.val();
      if (!renderCircleRitualPrompt(ritualId, currentCircleRitualPrompt)) {
        circleUnavailable(view);
        return;
      }
      if (circleRitualAttributionText(currentCircleRitualPrompt, null)) {
        const prompt = currentCircleRitualPrompt;
        const operation = circleSession.capture();
        resolveCircleRitualAttribution(prompt, operation).then(attribution => {
          if (!attribution || !valid() || circleRitualListenerState !== state ||
              currentCircleRitualId !== ritualId || currentCircleRitualPrompt !== prompt) return;
          const credit = document.getElementById("ritualPromptAttribution");
          if (!credit) return;
          credit.textContent = attribution;
          credit.hidden = false;
        });
      }
      renderCircleRitualSuggestions(currentCircleRitualSuggestions);
    });
    listenCircle("ritual-responses", clubId, `rituals/responses/${ritualId}`, (responseSnapshot, valid) => {
      if (!valid()) return;
      currentCircleRitualResponses = responseSnapshot.val() || {};
      renderCircleRitualResponses();
      const ownResponse = currentCircleRitualResponses[currentUser?.uid];
      const input = document.getElementById("ritualResponseInput");
      if (input && typeof ownResponse?.text === "string") input.value = ownResponse.text;
      updateCircleRitualResponseButton(ownResponse);
    });
  };
  listenCircle("ritual-active", clubId, "rituals/activeRitualId", (snapshot, valid) => {
    if (!valid() || circleRitualListenerState !== state) return;
    const pending = state.recovery;
    if (pending) {
      pending.hasNext = true;
      pending.nextId = snapshot.val();
      resumeCircleRitualRead(state, pending);
    } else state.render(snapshot.val());
  });
}

function ritualOperation(action) {
  if (circleRitualListenerState?.recovery) {
    showCircleRitualStatus("Please wait for ritual access to be confirmed, or reopen this circle to retry.");
    return Promise.resolve();
  }
  const operation = circleSession.capture();
  if (!operation || currentUser?.uid !== operation.uid) return Promise.resolve();
  if (circleRitualInFlight?.operation.valid()) {
    showCircleRitualStatus("A ritual change is still awaiting confirmation. Please wait before trying another change.");
    return circleRitualInFlight.promise;
  }
  const pending = {operation,promise:null};
  circleRitualInFlight = pending;
  pending.promise = Promise.resolve().then(() =>
    operation.valid() ? action(operation) : undefined
  ).catch(error => {
    if (error === CIRCLE_SESSION_ENDED || !operation.valid()) return;
    if (isFriendshipPermissionDenied(error)) {
      circleUnavailable(operation.view, error);
      return;
    }
    showCircleRitualStatus(
      "That change could not be fully confirmed. Some steps may already be saved; retry to safely continue.",
      "Retry",
      () => {
        if (operation.valid()) return ritualOperation(action);
      }
    );
  }).finally(() => {
    if (circleRitualInFlight === pending) circleRitualInFlight = null;
  });
  return pending.promise;
}

function ritualPromptMatches(actual, expected) {
  if (!actual || typeof actual !== "object") return false;
  const keys = Object.keys(expected).sort();
  return Object.keys(actual).sort().join("|") === keys.join("|") &&
    keys.every(key => actual[key] === expected[key]);
}

async function publishCircleRitual(type, promptText, sourceSuggestion = null) {
  return ritualOperation(async operation => {
    const prompt = String(promptText || "").trim();
    if (!currentCircleRitualOwner || !["sunday-bookmark", "between-the-lines"].includes(type) ||
        !prompt || prompt.length > 600) {
      showCircleRitualStatus("Choose a ritual type and enter a prompt of 600 characters or fewer.");
      return;
    }
    const pending = pendingCircleRitualPublish;
    if (pending && (pending.clubId !== operation.clubId || pending.uid !== operation.uid ||
        pending.type !== type || pending.prompt !== prompt ||
        pending.sourceSuggestionId !== (sourceSuggestion?.suggestionId || null) ||
        pending.sourceAuthorUid !== (sourceSuggestion?.authorUid || null))) {
      showCircleRitualStatus("Retry or finish the pending publish before preparing another ritual.");
      return;
    }
    const state = pending || {
      clubId:operation.clubId,
      uid:operation.uid,
      ritualId:push(ref(database, `clubs/${operation.clubId}/rituals/prompts`)).key,
      type,
      prompt,
      sourceSuggestionId:sourceSuggestion?.suggestionId || null,
      sourceAuthorUid:sourceSuggestion?.authorUid || null,
      publishedAt:Date.now()
    };
    if (!state.ritualId || !/^[A-Za-z0-9_-]{8,64}$/.test(state.ritualId)) {
      throw new Error("Could not create a valid ritual identifier.");
    }
    pendingCircleRitualPublish = state;
    const record = {
      ritualId:state.ritualId,
      type:state.type,
      prompt:state.prompt,
      spoilerSafe:true,
      publishedBy:state.uid,
      publishedAt:state.publishedAt,
      ...(state.sourceSuggestionId ? {
        sourceSuggestionId:state.sourceSuggestionId,
        sourceSuggestionAuthorUid:state.sourceAuthorUid
      } : {})
    };
    const promptPath = `clubs/${state.clubId}/rituals/prompts/${state.ritualId}`;
    const existing = await circleStep(operation, () => get(ref(database, promptPath)));
    if (existing.exists()) {
      if (!ritualPromptMatches(existing.val(), record)) {
        throw new Error("The pending ritual ID belongs to a different record.");
      }
    } else {
      await circleStep(operation, () => set(ref(database, promptPath), record));
    }
    const activePath = `clubs/${state.clubId}/rituals/activeRitualId`;
    const active = await circleStep(operation, () => get(ref(database, activePath)));
    if (active.val() !== state.ritualId) {
      if (active.exists()) {
        showCircleRitualStatus("Close the current ritual before publishing another one.");
        return;
      }
      const result = await circleStep(operation, () => runTransaction(
        ref(database, activePath),
        value => operation.valid() && value === null ? state.ritualId : undefined,
        {applyLocally:false}
      ));
      if (!result.committed) {
        const confirmed = await circleStep(operation, () => get(ref(database, activePath)));
        if (confirmed.val() !== state.ritualId) {
          showCircleRitualStatus("Another ritual became active first. Review it before retrying.");
          return;
        }
      }
    }
    let reviewConfirmed = true;
    if (state.sourceSuggestionId && state.sourceAuthorUid) {
      reviewConfirmed = await confirmCircleRitualSuggestionReview(
        operation, state.sourceAuthorUid, state.sourceSuggestionId, "selected"
      );
    }
    pendingCircleRitualPublish = null;
    const promptInput = document.getElementById("ritualPromptInput");
    if (promptInput) promptInput.value = "";
    showCircleRitualStatus(reviewConfirmed
      ? "Your ritual is active. Members can now respond."
      : "Your ritual is active, but the suggestion was already reviewed differently. Its original record was preserved.");
  });
}

window.publishCircleRitualFromForm = function () {
  return publishCircleRitual(
    document.getElementById("ritualTypeSelect")?.value,
    document.getElementById("ritualPromptInput")?.value
  );
};

window.closeActiveCircleRitual = function () {
  return ritualOperation(async operation => {
    const expectedId = currentCircleRitualId;
    if (!currentCircleRitualOwner || !expectedId) return;
    const path = `clubs/${operation.clubId}/rituals/activeRitualId`;
    const result = await circleStep(operation, () => runTransaction(
      ref(database, path),
      value => operation.valid() && value === expectedId ? null : undefined,
      {applyLocally:false}
    ));
    if (!result.committed) {
      const current = await circleStep(operation, () => get(ref(database, path)));
      if (current.exists()) {
        showCircleRitualStatus("The active ritual changed before it could be closed. Refresh and review it.");
        return;
      }
    }
    showCircleRitualStatus("Ritual closed. Its prompt and responses remain preserved.");
  });
};

window.saveCircleRitualResponse = function () {
  return ritualOperation(async operation => {
    const ritualId = currentCircleRitualId;
    const input = document.getElementById("ritualResponseInput");
    const text = input?.value.trim() || "";
    if (!ritualId || !text || text.length > 2400) {
      showCircleRitualStatus("Write a response of up to 2,400 characters.");
      return;
    }
    const path = `clubs/${operation.clubId}/rituals/responses/${ritualId}/${operation.uid}`;
    const result = await circleStep(operation, () => runTransaction(
      ref(database, path),
      existing => {
        if (!operation.valid()) return undefined;
        const createdAt = existing?.createdAt ?? Date.now();
        return {
          memberUid:operation.uid,
          text,
          createdAt,
          updatedAt:Math.max(Date.now(), createdAt)
        };
      },
      {applyLocally:false}
    ));
    if (!result.committed) throw new Error("Response was not acknowledged.");
    const savedResponse = result.snapshot?.val?.();
    if (savedResponse && operation.valid() && currentCircleRitualId === ritualId) {
      currentCircleRitualResponses = {
        ...currentCircleRitualResponses,
        [operation.uid]:savedResponse
      };
      updateCircleRitualResponseButton(savedResponse);
    }
    showCircleRitualStatus("Your response is saved for this circle.");
  });
};

window.submitCircleRitualSuggestion = function () {
  return ritualOperation(async operation => {
    const type = document.getElementById("ritualSuggestionType")?.value;
    const input = document.getElementById("ritualSuggestionInput");
    const prompt = input?.value.trim() || "";
    if (!["sunday-bookmark", "between-the-lines"].includes(type) || !prompt || prompt.length > 600) {
      showCircleRitualStatus("Choose a ritual type and enter an idea of 600 characters or fewer.");
      return;
    }
    let state = pendingCircleRitualSuggestion;
    if (state && (state.clubId !== operation.clubId || state.uid !== operation.uid ||
        state.type !== type || state.prompt !== prompt)) {
      showCircleRitualStatus("Retry your pending suggestion before sending another one.");
      return;
    }
    if (!state) {
      state = {
        clubId:operation.clubId,
        uid:operation.uid,
        suggestionId:push(ref(
          database, `clubs/${operation.clubId}/rituals/suggestions/${operation.uid}`
        )).key,
        type,
        prompt,
        createdAt:Date.now()
      };
      pendingCircleRitualSuggestion = state;
    }
    const value = {
      authorUid:state.uid,
      type:state.type,
      prompt:state.prompt,
      createdAt:state.createdAt,
      status:"pending"
    };
    const path = `clubs/${state.clubId}/rituals/suggestions/${state.uid}/${state.suggestionId}`;
    const existing = await circleStep(operation, () => get(ref(database, path)));
    if (existing.exists()) {
      if (!ritualPromptMatches(existing.val(), value)) {
        throw new Error("The pending suggestion ID belongs to a different record.");
      }
    } else {
      await circleStep(operation, () => set(ref(database, path), value));
    }
    pendingCircleRitualSuggestion = null;
    input.value = "";
    showCircleRitualStatus("Your suggestion was sent privately to the Circle Owner.");
  });
};

async function confirmCircleRitualSuggestionReview(operation, authorUid, suggestionId, status) {
  const path = `clubs/${operation.clubId}/rituals/suggestions/${authorUid}/${suggestionId}`;
  const existing = await circleStep(operation, () => get(ref(database, path)));
  if (!existing.exists()) return false;
  if (existing.val().status === status) return true;
  if (existing.val().status !== "pending") return false;
  await circleStep(operation, () => set(ref(database, `${path}/status`), status));
  return true;
}

async function reviewCircleRitualSuggestion(authorUid, suggestionId, status) {
  return ritualOperation(async operation => {
    if (!currentCircleRitualOwner ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(authorUid || "") ||
        !/^[A-Za-z0-9_-]{8,64}$/.test(suggestionId || "") ||
        !["selected", "declined"].includes(status)) return;
    const confirmed = await confirmCircleRitualSuggestionReview(operation, authorUid, suggestionId, status);
    showCircleRitualStatus(!confirmed
      ? "This suggestion was already reviewed differently. Its saved record was preserved."
      : status === "selected"
      ? "Suggestion marked as selected."
      : "Suggestion declined.");
  });
}

window.addBookToClub = async function () {
  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  const title = document.getElementById("bookTitle").value.trim();
  const author = document.getElementById("bookAuthor").value.trim();
  const category = document.getElementById("bookCategory").value;
  const image = document.getElementById("bookImage").value.trim();

  if (!title) {
    alert("Enter a book title.");
    return;
  }

  const bookRef = push(
    ref(database, "users/" + currentUser.uid + "/library")
  );

  await set(bookRef, {
    title,
    author,
    category,
    image,
    createdAt: Date.now()
  });

  document.getElementById("bookTitle").value = "";
  document.getElementById("bookAuthor").value = "";
  document.getElementById("bookImage").value = "";

  alert("Book added to My Library.");
};
window.addBookToClubCollection = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a society first.");
    return;
  }

  const title = document.getElementById("bookTitleClub").value.trim();
  const author = document.getElementById("bookAuthorClub").value.trim();
  const category = document.getElementById("bookCategoryClub").value;
  const image = document.getElementById("bookImageClub").value.trim();
const genre =
  document.getElementById("bookGenreClub").value.trim();

const lengthType =
  document.getElementById("bookLengthTypeClub").value;

const lengthCount =
  document.getElementById("bookLengthCountClub").value.trim();

const synopsis =
  document.getElementById("bookSynopsisClub").value.trim();
  if (!title) {
    alert("Enter a book title.");
    return;
  }

  const bookRef = push(
    ref(database, "clubs/" + operation.clubId + "/collection")
  );

  await circleStep(operation, () => set(bookRef, {
  title,
  author,
  
  image,

  genre,
  lengthType,
  lengthCount,
  synopsis,

  addedBy: currentUser.uid,
  createdAt: Date.now()
}));

  document.getElementById("bookTitleClub").value = "";
document.getElementById("bookAuthorClub").value = "";
document.getElementById("bookImageClub").value = "";

document.getElementById("bookGenreClub").value = "";
document.getElementById("bookLengthTypeClub").value = "pages";
document.getElementById("bookLengthCountClub").value = "";
document.getElementById("bookSynopsisClub").value = "";
closeAddCollectionBookModal();
  showToast("Added to The Collection.");
  });
};

window.spinBook = function () {
  if (!window.currentClubId) return alert("Open a circle first.");

  if (!currentLibraryBooks || currentLibraryBooks.length === 0) {
    document.getElementById("winner").innerHTML =
      "Add books to your Library first.";
    return;
  }

  const selectedCategory = document.getElementById("spinCategory").value;

  const filteredBooks =
    selectedCategory === "All Books"
      ? currentLibraryBooks
      : currentLibraryBooks.filter(book => book.category === selectedCategory);

  if (filteredBooks.length === 0) {
    document.getElementById("winner").innerHTML =
      "No books in this category yet.";
    return;
  }

  const spinButton = document.getElementById("spinButton");
  const winner = document.getElementById("winner");

  spinButton.disabled = true;
  winner.innerHTML = "Choosing...";

  let count = 0;
  const maxCount = 18;

  const interval = setInterval(() => {
    document.querySelectorAll("#randomizerBooks .randomizer-spine")
      .forEach(book => book.classList.remove("active"));

    const randomBook =
      filteredBooks[Math.floor(Math.random() * filteredBooks.length)];

    const activeBook =
      document.getElementById("libraryRandomizerBook-" + randomBook.id);

    if (activeBook) activeBook.classList.add("active");

    count++;

    if (count >= maxCount) {
      clearInterval(interval);

      const finalBook =
        filteredBooks[Math.floor(Math.random() * filteredBooks.length)];

      document.querySelectorAll("#randomizerBooks .randomizer-spine")
        .forEach(book => book.classList.remove("active"));

      const finalElement =
        document.getElementById("libraryRandomizerBook-" + finalBook.id);

      if (finalElement) finalElement.classList.add("active");

      winner.innerHTML = `
        <h3>${escapeHTML(finalBook.title)}</h3>
        ${finalBook.author ? `<div class="small">by ${escapeHTML(finalBook.author)}</div>` : ""}
      `;

      spinButton.disabled = false;
    }
  }, 120);
};

window.spinBookFromClub = function () {
  const operation = circleSession.capture();
  if (!operation) return;
  if (!window.currentClubId) return alert("Open a society first.");

  if (!currentCollectionBooks || currentCollectionBooks.length === 0) {
    document.getElementById("winnerClub").innerHTML =
      "Add books to The Collection first.";
    return;
  }

  const selectedCategory = document.getElementById("spinCategoryClub").value;

  const filteredBooks =
    selectedCategory === "All Books"
      ? currentCollectionBooks
      : currentCollectionBooks.filter(book => book.category === selectedCategory);

  if (filteredBooks.length === 0) {
    document.getElementById("winnerClub").innerHTML =
      "No books in this category yet.";
    return;
  }

  const spinButton = document.getElementById("spinButtonClub");
  const winner = document.getElementById("winnerClub");

  spinButton.disabled = true;
  winner.innerHTML = "Fate is deciding...";

  let count = 0;
  const maxCount = 18;

  const interval = setInterval(() => {
    if (!operation.valid()) { clearInterval(interval); return; }
    document.querySelectorAll("#randomizerBooksClub .randomizer-spine")
      .forEach(book => book.classList.remove("active"));

    const randomBook =
      filteredBooks[Math.floor(Math.random() * filteredBooks.length)];

    const activeBook =
      document.getElementById("collectionRandomizerBook-" + randomBook.id);

    if (activeBook) activeBook.classList.add("active");

    count++;

    if (count >= maxCount) {
      clearInterval(interval);

      const finalBook =
        filteredBooks[Math.floor(Math.random() * filteredBooks.length)];

      window.lastPick = finalBook;

      document.querySelectorAll("#randomizerBooksClub .randomizer-spine")
        .forEach(book => book.classList.remove("active"));

      const finalElement =
        document.getElementById("collectionRandomizerBook-" + finalBook.id);

      if (finalElement) finalElement.classList.add("active");

      winner.innerHTML = `
  <div class="fate-result-card">

    <div class="fate-result-kicker">
      Fate has chosen
    </div>

    <div class="fate-result-title">
      ${escapeHTML(finalBook.title)}
    </div>

    ${
      finalBook.author
        ? `<div class="small">by ${escapeHTML(finalBook.author)}</div>`
        : ""
    }

    <button onclick="setNextRead()">
      Set as Featured Volume
    </button>

  </div>
`;

      spinButton.disabled = false;
    }
  }, 120);
};

window.setNextRead = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a society first.");
  if (!window.lastPick) return alert("Let Fate Decides choose a book first.");
  const pick = window.lastPick;

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/nextRead"), {
    title: pick.title || "",
    author: pick.author || "",
    category: pick.category || "",
    image: pick.image || "",
    ...(Number.isFinite(Number(pick.lengthCount)) && Number(pick.lengthCount) > 0
      ? {
          lengthCount: Number(pick.lengthCount),
          lengthType: pick.lengthType === "chapters" ? "chapters" : "pages"
        }
      : {}),
    sourceCollectionBookId: pick.id,
    setAt: Date.now()
  }));

  await circleStep(operation, () => set(
    ref(database, "clubs/" + operation.clubId + "/collection/" + pick.id),
    null
  ));

  window.lastPick = null;

  document.getElementById("winnerClub").innerHTML =
    "Featured Volume has been set.";

  showToast("Featured Volume set!");
  });
}; 

window.markNextReadFinished = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");

  const nextReadSnapshot = await circleStep(operation, () => get(ref(database, "clubs/" + operation.clubId + "/nextRead")));
  const nextRead = nextReadSnapshot.val();

  if (!nextRead) return alert("No next read to finish.");

  const finishedRef = push(ref(database, "clubs/" + operation.clubId + "/booksRead"));

  await circleStep(operation, () => set(finishedRef, {
    title: nextRead.title || "",
    author: nextRead.author || "",
    category: nextRead.category || "",
    image: nextRead.image || "",
    ...(Number.isFinite(Number(nextRead.startedAt || nextRead.setAt))
      ? { startedAt: Number(nextRead.startedAt || nextRead.setAt) }
      : {}),
    ...(nextRead.sourceSocietyNominationId
      ? { sourceSocietyNominationId: nextRead.sourceSocietyNominationId }
      : {}),
    finishedAt: Date.now(),
    finishedBy: operation.uid
  }));

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/nextRead"), null));
  alert("Moved to Finished Reads!");
  });
};
window.updateClubProgress = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a society first.");
    return;
  }

  const progress = prompt("Where is the club currently reading? Example: Chapters 21–36");

  if (!progress) return;

  await circleStep(operation, () => update(ref(database, "clubs/" + operation.clubId + "/nextRead"), {
    progress,
    updatedAt: Date.now()
  }));

  alert("Club progress updated.");
  });
};
window.postDiscussionComment = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    return alert("Open a circle first.");
  }

  if (!currentUser) {
    return alert("Please log in first.");
  }

  const input = document.getElementById("discussionInput");

  if (!input) {
    return alert("Discussion input could not be found.");
  }

  const message = input.value.trim();

  if (!message) {
    return alert("Write a note first.");
  }

    const userData = await circleStep(operation, () => readPublicProfile(operation.uid));

    const commentRef = push(
      ref(
        database,
        "clubs/" + operation.clubId + "/discussion"
      )
    );

    await circleStep(operation, () => set(commentRef, {
      message,
      authorId: operation.uid,
      authorAlias: userData.username,
      authorAvatar: userData.avatar || "📚",
      createdAt: Date.now()
    }));

    input.value = "";
    showToast("Note posted.");
  });
};
window.sendReadingCheckIn = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a circle first.");
    return;
  }

  const input = document.getElementById("checkInAmount");
  const amount = input.value.trim();

  if (!amount) {
    alert("Enter what you finished reading.");
    return;
  }

  const nextReadSnapshot = await circleStep(operation, () => get(
    ref(database, "clubs/" + operation.clubId + "/nextRead")
  ));

  const nextRead = nextReadSnapshot.val();

  if (!nextRead) {
    alert("Set a Featured Volume first so your check-in knows which book you mean.");
    return;
  }

  const userData = await circleStep(operation, () => readPublicProfile(operation.uid));

  const name = userData.username;
  const avatar = userData.avatar || "📚";
  const bookTitle = nextRead.title || "the current read";
  const bookAuthor = nextRead.author ? " by " + nextRead.author : "";

  const message = `
<div class="checkin-label">🕯️ Reading Check-In</div>

<div class="checkin-text">
  Finished ${amount} of
</div>

<div class="checkin-book">
  ${bookTitle}${bookAuthor} ✨
</div>
`;

  
await circleStep(operation, () => set(
  ref(database, "clubs/" + operation.clubId + "/checkIns/" + operation.uid),
  {
    name,
    avatar,
    amount,
    bookTitle,
    checkedInAt: Date.now()
  }
));
  input.value = "";
  alert("Your reading circle has been notified!");
  });
};
window.undoReadingCheckIn = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a circle first.");
    return;
  }

  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  await circleStep(operation, () => set(
    ref(database, "clubs/" + operation.clubId + "/checkIns/" + operation.uid),
    null
  ));

  alert("Your check-in was removed.");
  });
};
window.postDiscussionCommentFromClub = async function () {
  return runCircleOperation(async operation => {
  const input = document.getElementById("discussionInputClub");
  if (!input) return;
  const message = input.value.trim();
  if (!window.currentClubId) return alert("Open a circle first.");
  if (!message) return alert("Write a note first.");
  const userData = await circleStep(operation, () => readPublicProfile(operation.uid));
  const commentRef = push(ref(database, "clubs/" + operation.clubId + "/discussion"));
  await circleStep(operation, () => set(commentRef, {
  message,
  authorId: operation.uid,
  authorAlias: userData.username,
  authorAvatar: userData.avatar || "📚",
createdAt: Date.now()
}));
  input.value = "";
  });
};

window.deleteFinishedBook = async function (bookId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");
  if (!confirm("Remove this finished read?")) return;

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/booksRead/" + bookId), null));
  alert("Finished read removed.");
  });
};

window.deleteBook = async function (bookId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");
  if (!confirm("Delete this book from the circle?")) return;

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/books/" + bookId), null));
  showToast("Book deleted.");
  });
};

window.editBook = async function (bookId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");

  const book = currentClubBooks.find(b => b.id === bookId);
  if (!book) return alert("Book not found.");

  const newTitle = prompt("Edit book title:", book.title || "");
  if (newTitle === null) return;

  const newAuthor = prompt("Edit author name:", book.author || "");
  if (newAuthor === null) return;

  const newCategory = prompt("Edit category:", book.category || "Book Club Pick");
  if (newCategory === null) return;

  const newImage = prompt("Edit cover image URL:", book.image || "");
  if (newImage === null) return;

  await circleStep(operation, () => update(ref(database, "clubs/" + operation.clubId + "/books/" + bookId), {
    title: newTitle.trim(),
    author: newAuthor.trim(),
    category: newCategory.trim(),
    image: newImage.trim(),
    updatedAt: Date.now()
  }));

  showToast("Book updated.");
  });
};
window.deleteCollectionBook = async function (bookId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a society first.");
  if (!confirm("Delete this book from The Collection?")) return;

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/collection/" + bookId), null));
  alert("Book deleted from The Collection.");
  });
};
window.deletePersonalBook = async function (bookId) {
  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  if (!confirm("Delete this book from My Library?")) return;

  const uid = currentUser.uid;
  await deletePersonalBookSafely({
    uid,
    bookId,
    runTransaction,
    ref: path => ref(database, path),
    set,
  });

  alert("Book deleted from My Library.");
};
window.editPersonalBook = async function (bookId) {
  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  const book = currentLibraryBooks.find(b => b.id === bookId);
  if (!book) return alert("Book not found.");

  const newTitle = prompt("Edit book title:", book.title || "");
  if (newTitle === null) return;

  const newAuthor = prompt("Edit author name:", book.author || "");
  if (newAuthor === null) return;

  const newCategory = prompt("Edit category:", book.category || "Book Club Pick");
  if (newCategory === null) return;

  const newImage = prompt("Edit cover image URL:", book.image || "");
  if (newImage === null) return;

  await update(ref(database, "users/" + currentUser.uid + "/library/" + bookId), {
    title: newTitle.trim(),
    author: newAuthor.trim(),
    category: newCategory.trim(),
    image: newImage.trim(),
    updatedAt: Date.now()
  });

  alert("Book updated in My Library.");
};
window.editCollectionBook = async function (bookId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a society first.");

  const book = currentCollectionBooks.find(b => b.id === bookId);
  if (!book) return alert("Book not found.");

  const newTitle = prompt("Edit book title:", book.title || "");
  if (newTitle === null) return;

  const newAuthor = prompt("Edit author name:", book.author || "");
  if (newAuthor === null) return;

  const newCategory = prompt("Edit category:", book.category || "Book Club Pick");
  if (newCategory === null) return;

  const newImage = prompt("Edit cover image URL:", book.image || "");
  if (newImage === null) return;

  await circleStep(operation, () => update(ref(database, "clubs/" + operation.clubId + "/collection/" + bookId), {
    title: newTitle.trim(),
    author: newAuthor.trim(),
    category: newCategory.trim(),
    image: newImage.trim(),
    updatedAt: Date.now()
  }));

  alert("Collection book updated.");
  });
};
window.togglePasswordVisibility = function () {
  const passwordInput = document.getElementById("loginPassword");
  const toggleButton = document.getElementById("passwordToggle");

  if (!passwordInput || !toggleButton) return;

  const isHidden = passwordInput.type === "password";

  passwordInput.type = isHidden ? "text" : "password";

  toggleButton.classList.toggle("open", isHidden);

  toggleButton.setAttribute(
    "aria-label",
    isHidden ? "Hide password" : "Show password"
  );

  toggleButton.setAttribute(
    "aria-pressed",
    String(isHidden)
  );
};
window.openMembersModal = function () {
  const modal = document.getElementById("membersModal");
  const modalList = document.getElementById("membersModalList");

  if (!modal || !modalList) {
    alert("Members modal is missing.");
    return;
  }
document.querySelector(".phone-frame").classList.add("modal-open");
  modal.style.display = "flex";

  if (!window.currentClubId) {
    modalList.innerHTML = `<p class="status">No club selected.</p>`;
    return;
  }

  if (!modalList.innerHTML.trim()) {
    modalList.innerHTML = `<p class="status">Loading members...</p>`;
  }
};

window.closeMembersModal = function () {
  const modal = document.getElementById("membersModal");
  document.querySelector(".phone-frame").classList.remove("modal-open");
  if (modal) modal.style.display = "none";
};

window.removeClub = async function (clubId) {
  return runCircleOperation(async operation => {
  if (!currentUser) return alert("Please log in first.");
  if (!confirm("Remove this circle from your list?")) return;

  await circleStep(operation, () => set(ref(database, "users/" + operation.uid + "/clubs/" + clubId), null));
  if (circleSession.view?.clubId === clubId) circleSession.closeCircle();
  alert("Circle removed from your list.");
  }, true);
};
window.editcircleName = async function (clubId) {
  return runCircleOperation(async operation => {
  if (!currentUser) return alert("Please log in first.");

  if (clubId !== operation.clubId) return;
  const [ownerSnapshot, nameSnapshot] = await Promise.all([
    circleStep(operation, () => get(ref(database, `clubs/${clubId}/access/ownerUid`))),
    circleStep(operation, () => get(ref(database, `clubs/${clubId}/name`)))
  ]);
  if (!nameSnapshot.exists()) return alert("Circle not found.");
  if (ownerSnapshot.val() !== operation.uid) {
    return alert("Only the circle creator can rename this circle.");
  }

  const newName = prompt("Edit circle name:", nameSnapshot.val() || "");

  if (newName === null) return;
  if (!newName.trim()) return alert("Circle name cannot be blank.");

  await circleStep(operation, () => set(
    ref(database, `clubs/${clubId}/name`),
    newName.trim()
  ));

  showToast("Circle updated.");
  }, true);
};

window.deleteCircle = circleDeletionUnavailable;
function formatTimeAgo(timestamp) {
  if (!timestamp) return "Just now";
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + "m ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  return days + "d ago";
}

window.reactToComment = async function (commentId, reactionType) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(reactionType)) return;

  const commentRef = ref(database, "clubs/" + operation.clubId + "/discussion/" + commentId);
  const snapshot = await circleStep(operation, () => get(commentRef));
  const comment = snapshot.val();
  if (!comment) return;

  await circleStep(operation, () => runTransaction(
    ref(database, `clubs/${operation.clubId}/discussion/${commentId}/reactions/${reactionType}`),
    count => (Number(count) || 0) + 1
  ));
  });
};

window.toggleReactionPicker = function (commentId) {
  const picker = document.getElementById("reactionPicker-" + commentId);
  if (!picker) return;
  picker.classList.toggle("show");
};

window.editDiscussionComment = async function (commentId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");

  const commentRef = ref(database, "clubs/" + operation.clubId + "/discussion/" + commentId);
  const snapshot = await circleStep(operation, () => get(commentRef));
  const comment = snapshot.val();

  if (!comment) return alert("Note not found.");

  const updatedMessage = prompt("Edit your Marginalia note:", comment.message || "");
  if (updatedMessage === null) return;

  if (!updatedMessage.trim()) return alert("Note cannot be blank.");

  await circleStep(operation, () => update(commentRef, {
    message: updatedMessage.trim(),
    editedAt: Date.now()
  }));

  showToast("Note updated.");
  });
};

window.deleteDiscussionComment = async function (commentId) {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) return alert("Open a circle first.");
  if (!confirm("Delete this Marginalia note?")) return;

  await circleStep(operation, () => set(ref(database, "clubs/" + operation.clubId + "/discussion/" + commentId), null));
  alert("Note deleted.");
  });
};

function buildInviteText(clubId, clubName) {
  const inviteLink = window.location.origin + window.location.pathname + "?club=" + clubId;

  return {
    inviteLink,
    inviteText: "Join my Spine Society Circle: " + clubName + "\n" + inviteLink
  };
}

window.textCurrentClubInvite = function (clubId, clubName) {
  const invite = buildInviteText(clubId, clubName);
  window.location.href = "sms:?&body=" + encodeURIComponent(invite.inviteText);
};

window.emailCurrentClubInvite = function (clubId, clubName) {
  const invite = buildInviteText(clubId, clubName);
  const subject = "Join my Spine Society circle: " + clubName;

  window.location.href =
    "mailto:?subject=" + encodeURIComponent(subject) +
    "&body=" + encodeURIComponent(invite.inviteText);
};

window.copyCurrentClubInvite = async function (clubId, clubName) {
  return runCircleOperation(async operation => {
  const invite = buildInviteText(clubId, clubName);

  try {
    await circleStep(operation, () => navigator.clipboard.writeText(invite.inviteText));
    alert("Invite copied.");
  } catch (error) {
    if (!operation.valid()) return;
    prompt("Copy this invite:", invite.inviteText);
  }
  }, true);
};

function restoreCircleInviteNavigation(event) {
  if (event?.type === "pageshow" && event.persisted !== true) return;
  if (!auth.currentUser || auth.currentUser.emailVerified !== true ||
      currentUser?.uid !== auth.currentUser.uid) return;
  handleInviteLink();
}
window.addEventListener("popstate", restoreCircleInviteNavigation);
window.addEventListener("pageshow", restoreCircleInviteNavigation);

function handleInviteLink() {
  const input = document.getElementById("joinClubId");
  if (!input) return;
  const navigation = resolveCircleInviteNavigation({
    href: window.location.href,
    historyState: window.history.state,
  });
  if (navigation.replace) {
    window.history.replaceState(
      navigation.historyState,
      "",
      `${new URL(navigation.href).pathname}${new URL(navigation.href).search}${new URL(navigation.href).hash}`
    );
  }
  if (navigation.kind !== "invite") {
    if (pendingCircleInviteNavigation &&
        !getNookCircleDialogController()?.isOpen()) {
      pendingCircleInviteNavigation = null;
      pendingCircleAccessClubId = null;
      setCircleInviteReviewAction(false);
    }
    return;
  }

  const rawValue = navigation.rawValue;
  const clubId = extractClubId(rawValue);
  pendingCircleInviteNavigation = { rawValue, clubId };
  input.value = rawValue;
  showScreen("societyLounge");
  setCircleInviteReviewAction(true);
  pendingCircleAccessClubId =
    typeof clubId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(clubId)
      ? clubId
      : null;
  showCircleAccessStatus(
    "Circle link detected. Check access to open the circle or request access; nothing is submitted automatically."
  );
}
function getAuthErrorMessage(error) {
  switch (error.code) {
    case "auth/invalid-email":
      return "That email doesn’t look quite right.";

    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Email or password doesn’t match our records.";

    case "auth/email-already-in-use":
      return "An account already exists with this email.";

    case "auth/weak-password":
      return "Password should be at least 6 characters.";

    case "auth/popup-closed-by-user":
      return "Google sign-in was closed before finishing.";

    case "auth/network-request-failed":
      return "Network issue. Check your connection and try again.";

    default:
      return "Something went wrong. Please try again.";
  }
}
function showLibraryLoader() {
  const loader = document.getElementById("libraryLoader");
  const loaderText = document.getElementById("loaderText");

  if (loaderText) {
    loaderText.textContent =
      loadingMessages[
        Math.floor(Math.random() * loadingMessages.length)
      ];
  }

  if (loader) {
    loader.classList.add("show");
  }
}

function hideLibraryLoader() {
  const loader = document.getElementById("libraryLoader");

  if (loader) {
    loader.classList.remove("show");
  }
}
function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function showToast(message, type = "success") {
  const toast = document.getElementById("toast");

  if (!toast) return;

  toast.textContent = message;

  toast.className = "";
  toast.classList.add("show", type);

  clearTimeout(window.toastTimeout);

  window.toastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 4000);
}
let friendsModalReturnFocus = null;
window.openFriendsModal = function () {
  if (!FRIENDS_ACTIONS_ENABLED) {
    showToast("Friends are coming soon.", "info");
    return;
  }
  if (!currentUser?.uid || currentUser.emailVerified !== true) {
    showToast("Sign in to open Friends.", "info");
    return;
  }
  const modal = document.getElementById("friendsModal");
  if (!modal) return;
  friendsModalReturnFocus = document.activeElement;
  modal.style.display = "flex";
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("friends-modal-open");
  modal.querySelector('[aria-label="Close Friends"]')?.focus({ preventScroll: true });
};
window.closeFriendsModal = function ({ restoreFocus = true } = {}) {
  const modal = document.getElementById("friendsModal");
  if (!modal) return;
  modal.style.display = "none";
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("friends-modal-open");
  if (restoreFocus) {
    const roomButton = document.getElementById("goldenReaderHost")
      ?.shadowRoot?.querySelector('[data-action="friends"]');
    const prior = friendsModalReturnFocus instanceof HTMLElement &&
      friendsModalReturnFocus.isConnected
      ? friendsModalReturnFocus
      : roomButton;
    prior?.focus({ preventScroll: true });
  }
  friendsModalReturnFocus = null;
};
const friendsModalElement = document.getElementById("friendsModal");
friendsModalElement?.addEventListener("click", event => {
  if (event.target === friendsModalElement) window.closeFriendsModal();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && friendsModalElement?.style.display === "flex") {
    window.closeFriendsModal();
  }
});
onAuthStateChanged(auth, async (user) => {
  readerAccountGeneration++;
  libraryViewportInitialized = new WeakSet();
  discussionProfilePhotoCache.clear();
  nookCircleDialogController?.close();
  readerRoom.clear();
  window.closeFriendsModal({ restoreFocus: false });
  circleSession.begin(user);
  const friendship = friendshipSession.begin(user);
  const session = personalLibrarySession.begin(user?.uid ?? null);
  const arrangement = libraryArrangementSession.begin(user?.uid ?? null);
  stopBookmarkListener();
  clearBookmarkDisplays();
  const authScreen = document.getElementById("authScreen");
  const mainApp = document.getElementById("mainApp");
  const mainNav = document.getElementById("mainNav");

  if (!user) {
    currentUser = null;
    authScreen.style.display = "block";
    mainApp.style.display = "none";
    mainNav.style.display = "none";
    hideLibraryLoader();
    return;
  }

  try {
  const signedInUid = user.uid;
  await refreshVerifiedCircleUser(user);
  if (auth.currentUser?.uid !== signedInUid) return;
  user = auth.currentUser;
  circleSession.begin(user);

  if (!user.emailVerified) {
  currentUser = null;
  window.currentClubId = null;
  window.currentNextRead = null;

  authScreen.style.display = "block";
  mainApp.style.display = "none";
  mainNav.style.display = "none";

  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.remove("active");
  });

  showToast(
  "Please verify your email before entering Spine Society.",
  "error"
);

const resendBtn = document.getElementById("resendVerificationBtn");

if (resendBtn) {
  resendBtn.style.display = "block";
}

hideLibraryLoader();

return;
}
if (!personalLibrarySession.isCurrent(session)) return;

hideLibraryLoader();

currentUser = user;

authScreen.style.display = "none";
mainApp.style.display = "block";
mainNav.style.display = "grid";

    document.getElementById("accountEmail").textContent =
      "Signed in as " + (user.email || "Google user");

    await ensureUserRecord(user);
    if (!personalLibrarySession.isCurrent(session)) return;

    const userData = await readPublicProfile(user.uid);
    if (!personalLibrarySession.isCurrent(session)) return;
    const currentPhotoSource = profilePhotoForDisplay(userData);
    if (!personalLibrarySession.isCurrent(session)) return;
    await readerRoom.bind(user);

    document.getElementById("usernameInput").value =
      userData.username === "Reader" ? "" : userData.username;
    document.getElementById("currentUsername").textContent =
      "Reader Alias: " + userData.username;
    document.getElementById("nookReaderName").textContent = userData.displayName;

    if (userData.avatar === "photo") {
      const avatar = document.getElementById("profileAvatar");

      if (avatar) {
        if (currentPhotoSource) avatar.src = currentPhotoSource;
        else avatar.removeAttribute("src");
        avatar.style.display = currentPhotoSource ? "block" : "none";
      }

      document.getElementById("currentAvatar").textContent =
        "Current Avatar: Photo";
    } else if (userData.avatar) {
      const avatarInput = document.getElementById("avatarInput");

      if (avatarInput) avatarInput.value = userData.avatar;

      document.getElementById("currentAvatar").textContent =
        "Current Avatar: " + userData.avatar;
    }

listenToUserClubs();
listenForCircleInvitations(circleSession.current);
listenToPersonalLibrary(session);
if (user.emailVerified && arrangement) libraryArrangementSession.listen(arrangement);
if (FRIENDS_ACTIONS_ENABLED) {
  listenForFriendRequests(friendship);
  listenForFriends(friendship);
}
listenForBookmarks(session);
showScreen("nook");
handleInviteLink();

  } catch (error) {
    if (!personalLibrarySession.isCurrent(session)) return;
    console.error("Login load error:", error);
    alert("You signed in, but something failed while loading your profile: " + error.message);
  }
});

window.finishFeaturedBook = async function () {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  const clubId = operation.clubId;
  const nextRead = window.currentNextRead;

  if (!user) return alert("Please log in first.");
  if (!clubId) return alert("Open a club first.");
  if (!nextRead) return alert("No featured volume selected.");

  const confirmFinish = confirm(
    `Move "${nextRead.title}" to Finished Reads and clear the current reading goal?`
  );

  if (!confirmFinish) return;

  const finishedAt = Date.now();
  const finishedId = push(ref(database, `clubs/${clubId}/booksRead`)).key;
  const changes = {
    [`booksRead/${finishedId}`]: {
      ...nextRead,
      finishedAt,
      finishedBy: user.uid
    },
    "nextRead": null,
    "featuredVolume/currentGoal": "Set your next reading goal",
    "featuredVolume/dueDateLabel": "No due date",
    "featuredVolume/dueDate": null,
    "featuredVolume/totalChapters": null,
    "featuredVolume/updatedAt": finishedAt,
    // Check-ins belong to their reader. Finishing a shared volume must not
    // erase another member's progress or historical root-level check-ins.
    [`featuredVolume/checkins/${operation.uid}`]: null
  };
  await circleStep(operation, () => update(ref(database, `clubs/${clubId}`), changes));

  window.currentNextRead = null;

  const modal = document.getElementById("readingGoalModal");
  if (modal) modal.style.display = "none";

  

  showToast("Book moved to Finished Reads.");
  showClubRoomTab("current");
  });
};
window.saveTotalChapters = async function () {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  const clubId = operation.clubId;
  const input = document.getElementById("totalChaptersInput");

  if (!user) return alert("Please log in first.");
  if (!clubId) return alert("Open a club first.");
  if (!input.value) return alert("Enter the total number of chapters.");

  await circleStep(operation, () => set(ref(database, `clubs/${clubId}/featuredVolume/totalChapters`), Number(input.value)));

  alert("Chapter count saved!");
  });
};

window.checkInForBook = async function () {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  const clubId = operation.clubId;

  if (!user) return alert("Please log in first.");
  if (!clubId) return alert("Open a club first.");

  const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
  await circleStep(operation, () => set(ref(database, `clubs/${clubId}/featuredVolume/checkins/${operation.uid}`), {
    name: profile.username || "Reader",
    checkedIn: true,
    checkedInAt: Date.now()
  }));
  });
};
function getDaysLeftText(dueDate) {
  if (!dueDate) return "";

  const [year, month, day] = dueDate.split("-").map(Number);

  const due = new Date(year, month - 1, day);
  const today = new Date();

  due.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  const daysLeft =
    (due.getTime() - today.getTime()) / 86400000;

  if (daysLeft > 1) return `(${daysLeft} days left)`;
  if (daysLeft === 1) return "(1 day left)";
  if (daysLeft === 0) return "(Due today)";
  return "(Past due)";
}
function listenToFeaturedVolumeProgress(clubId) {
  let data = {};
  const renderProgress = () => {

const totalChapters = data.totalChapters || null;
const checkins = data.checkins || {};

    const currentGoal = data.currentGoal || "Chapters 1–5";
    const dueDateLabel = data.dueDateLabel || "May 30";
    const dueDate = data.dueDate || null;
    const input = document.getElementById("totalChaptersInput");
    const chapterText = document.getElementById("chapterCountText");
    const readingGoalDisplay = document.getElementById("readingGoalDisplay");
    const modalGoalDisplay = document.getElementById("modalGoalDisplay");
    const readingDueDisplay = document.getElementById("readingDueDisplay");
    const modalDueDisplay = document.getElementById("modalDueDisplay");
    if (readingGoalDisplay) readingGoalDisplay.textContent = currentGoal;
if (modalGoalDisplay) modalGoalDisplay.textContent = currentGoal;

if (readingDueDisplay) readingDueDisplay.textContent = dueDateLabel;
if (modalDueDisplay) modalDueDisplay.textContent = dueDateLabel;
const readingDueCountdown =
  document.getElementById("readingDueCountdown");

const modalDueCountdown =
  document.getElementById("modalDueCountdown");

const countdownText = getDaysLeftText(dueDate);

if (readingDueCountdown) {
  readingDueCountdown.textContent = countdownText;
}

if (modalDueCountdown) {
  modalDueCountdown.textContent = countdownText;
}

    const checkinsList = document.getElementById("memberCheckinsList");
    const finishedBtn = document.getElementById("finishedBookBtn");
    const lockText = document.getElementById("finishLockText");
    const fill = document.getElementById("clubProgressFill");
    const goalPercent = document.getElementById("goalProgressPercent");
    const goalMessage = document.getElementById("goalProgressMessage");

    const checkedInCount = Object.keys(checkins).length;
    const visibleMemberCount =
  document.querySelectorAll(".featured-reader-avatar").length;

// The safe roster is a UI projection, not an authoritative aggregate. Do not
// infer a complete Circle total from it or unlock completion with a partial list.
const totalMembers = null;
const progressCountAvailable = false;
window.currentClubMemberCount = null;

    const percent = progressCountAvailable
      ? Math.min(Math.round((checkedInCount / totalMembers) * 100), 100)
      : null;
    const everyoneCheckedIn = progressCountAvailable &&
      checkedInCount === totalMembers;

    if (input && totalChapters) input.value = totalChapters;

    const clubProgressPercentText =
  document.getElementById("clubProgressPercentText");

if (clubProgressPercentText) {
  clubProgressPercentText.textContent = `${percent}%`;
}

if (chapterText) {
  chapterText.textContent = !progressCountAvailable
    ? "Reader count unavailable."
    : everyoneCheckedIn
      ? "All caught up! 📚"
      : `${totalMembers - checkedInCount} reader${(totalMembers - checkedInCount) === 1 ? "" : "s"} still catching up`;
}

    if (checkinsList) {
  checkinsList.innerHTML = Object.values(checkins).map(member => `
    <div class="checkin-row">
      <span>${escapeHTML(member.name)}</span>
      <span>✅ Goal complete</span>
    </div>
  `).join("");
}
const modalCheckinsPreview =
  document.getElementById("modalCheckinsPreview");

if (modalCheckinsPreview) {
  const checkedMembers = Object.values(checkins);

  modalCheckinsPreview.innerHTML = checkedMembers.length
  ? checkedMembers.map(member => `
      <div class="modal-checkin-row">
        <span class="modal-checkin-name">${escapeHTML(member.name)}</span>
        <span class="modal-checkin-status">✅ Goal Complete</span>
      </div>
    `).join("")
  : `<div class="checkin-loading">No one has completed this goal yet.</div>`;
}
    if (fill) fill.style.width = `${percent ?? 0}%`;

    if (goalPercent) {
      goalPercent.textContent = percent === null ? "—" : `${percent}%`;
    }

    if (goalMessage) {
  goalMessage.textContent = !progressCountAvailable
    ? "Circle progress is unavailable until the member count is verified."
    : everyoneCheckedIn
      ? "Everyone's in! 🎉"
      : "Most are on track! ✨";
}
const modalClubStatus =
  document.getElementById("modalClubStatus");

const modalClubStatusPercent =
  document.getElementById("modalClubStatusPercent");

if (modalClubStatus) {
  modalClubStatus.textContent =
    progressCountAvailable
      ? `${checkedInCount} of ${totalMembers} checked in`
      : "Member count unavailable";
}

if (modalClubStatusPercent) {
  modalClubStatusPercent.textContent =
    percent === null ? "—" : `${percent}% complete`;
}
    const isOwner = auth.currentUser?.uid === currentClubOwner;

if (finishedBtn) {
  finishedBtn.disabled = !progressCountAvailable || !everyoneCheckedIn || !isOwner;

  if (!progressCountAvailable) {
    finishedBtn.textContent = "Member count unavailable";
  } else if (!isOwner) {
    finishedBtn.textContent = "Owner Only 🔒";
  } else {
    finishedBtn.textContent = everyoneCheckedIn
      ? "Finished Book ✅"
      : "Finished Book 🔒";
  }
}

if (lockText) {
  if (!progressCountAvailable) {
    lockText.textContent =
      "The member count could not be verified. Circle completion is unavailable.";
  } else if (!isOwner) {
    lockText.textContent =
      `${checkedInCount}/${totalMembers} members checked in. Only the club owner can finish the book.`;
  } else {
    lockText.textContent = everyoneCheckedIn
      ? "Everyone has checked in. You can finish the book."
      : `${checkedInCount}/${totalMembers} members checked in.`;
  }
}
  };
  listenCircle("featured-progress", clubId, "featuredVolume", snapshot => {
    data = snapshot.val() || {};
    renderProgress();
  });
}
function openReadingGoalModal() {
  alert("Reading Goal Details Modal Coming Next!");
}
window.openReadingGoalModal = function () {
  const modal = document.getElementById("readingGoalModal");
  if (modal) modal.style.display = "flex";
};

window.closeReadingGoalModal = function () {
  const modal = document.getElementById("readingGoalModal");
  if (modal) modal.style.display = "none";
};
window.toggleGoalEditor = function () {
  const editor = document.getElementById("goalEditor");

  if (!editor) return;

  editor.style.display =
    editor.style.display === "none"
      ? "block"
      : "none";
};
window.loadFinishedBookReviews = function (book) {
  const clubId = window.currentClubId;
  const reviewsList =
    document.getElementById("finishedBookReviewsList");

  if (!clubId || !book || !book.title || !reviewsList) return;

  listenCircle("finished-reviews", clubId, `finishedBookReviews/${book.title}`,
    (snapshot) => {

      const reviews = snapshot.val() || {};

      const cards = Object.values(reviews).map(review => {
        const card = document.createElement("div");
        card.className = "finished-review-card";
        const name = document.createElement("div");
        name.className = "finished-review-name";
        name.textContent = review.name || "Reader";
        const stars = document.createElement("div");
        stars.className = "finished-review-stars";
        const rating = Math.min(5, Math.max(0, Math.trunc(Number(review.rating) || 0)));
        stars.textContent = "★".repeat(rating) + "☆".repeat(5 - rating);
        const text = document.createElement("p");
        text.className = "finished-review-text";
        text.textContent = review.text || "";
        const date = document.createElement("div");
        date.className = "finished-review-date";
        date.textContent = new Date(review.createdAt || Date.now()).toLocaleDateString(
          "en-US", { month: "long", day: "numeric", year: "numeric" }
        );
        card.append(name, stars, text, date);
        return card;
      });
      if (!cards.length) {
        const empty = document.createElement("p");
        empty.className = "helper";
        empty.textContent = "No reviews yet. Be the first to share your thoughts.";
        cards.push(empty);
      }
      reviewsList.replaceChildren(...cards);
    }
  );
};
window.saveFinishedBookReview = async function (book) {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  const clubId = operation.clubId;
  const input = document.getElementById("finishedBookReviewInput");
const ratingInput = document.getElementById("finishedBookReviewRating");
const rating = Number(ratingInput?.value || 0);
  if (!user) return alert("Please log in first.");
  if (!clubId) return alert("Open a club first.");
  if (!book || !book.title) return alert("Book not found.");
  if (!input || !input.value.trim()) return alert("Write a review first.");
if (!rating) return alert("Choose a star rating first.");
  const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
  const reviewRef = ref(
  database,
  `clubs/${clubId}/finishedBookReviews/${book.title}/${user.uid}`
);

  await circleStep(operation, () => set(reviewRef, {
  userId: user.uid,
  name: profile.username || "Reader",
  rating,
  text: input.value.trim(),
  createdAt: Date.now()
}));

  const reviewText = input.value.trim();

input.value = "";

const reviewsList = document.getElementById("finishedBookReviewsList");

if (reviewsList) {
  const card = document.createElement("div");
  card.className = "finished-review-card";
  const name = document.createElement("strong");
  name.textContent = profile.username || "Reader";
  const text = document.createElement("p");
  text.textContent = reviewText;
  card.append(name, text);
  reviewsList.replaceChildren(card);
} else {
  alert("Reviews list not found.");
}

showToast("Review posted!");
  });
};
window.openReaderProfile = async function (uid, source = "") {
  if (source === "friends" && !FRIENDS_ACTIONS_ENABLED) {
    showToast("Friends are coming soon.", "info");
    return;
  }
  const modal = document.getElementById("readerProfileModal");
  const content = document.getElementById("readerProfileContent");

  if (!modal || !content) return;
  const view = friendshipSession.beginView(uid);
  if (!view) return;
  const valid = () => friendshipSession.isViewCurrent(view) &&
    content.isConnected && document.getElementById("readerProfileContent") === content;
  content.replaceChildren();
  modal.style.display = "none";

  let userData;
  try {
    userData = await readPublicProfile(uid);
  } catch (error) {
    if (valid() || !isFriendshipPermissionDenied(error)) reportFriendshipFailure("profile-read", error);
    if (valid()) {
      friendshipMessage(content, "This reader's profile could not be loaded.");
      modal.style.display = "flex";
    }
    return;
  }
  if (!valid()) return;
  const displayName = userData.username;

  const avatar = userData.avatar || "📚";

  content.innerHTML = `
    <div class="finished-detail-card">

      <div class="finished-detail-hero">
        <div class="finished-detail-placeholder"></div>

        <div>
          <p class="mini-label">Reader Profile</p>
          <h2></h2>
          <p class="helper">Spine Society reader</p>
        </div>
      </div>

      <section class="finished-detail-section">
  <h3>Friend Status</h3>

  <div id="readerFriendStatus">
    <p class="helper">Checking friend status...</p>
  </div>
</section>

      <section class="finished-detail-section">
        <h3>Stacks</h3>
        <p class="helper">Public stacks will appear here.</p>

        <button
  class="secondary"
  onclick="openReaderStacks(${escapeInlineJson(uid)})">
  View Stacks
</button>
      </section>

      <section class="finished-detail-section">
        <h3>Library</h3>
        <p class="helper">Personal libraries are private and are not available from reader profiles.</p>

        <button class="secondary" type="button" disabled aria-disabled="true"
          title="Personal libraries are private">
          View Library
        </button>
      </section>

    </div>
  `;
  content.querySelector(".finished-detail-placeholder").textContent = avatar;
  content.querySelector("h2").textContent = displayName;
loadReaderFriendStatus(uid, view);
  modal.style.display = "flex";
};
window.openReaderStacks = async function (uid) {
  const modal = document.getElementById("readerStacksModal");
  const content = document.getElementById("readerStacksContent");

  if (!modal || !content) return;

  content.innerHTML = `
    <div class="finished-detail-card">
      <section class="finished-detail-section">
        <h3>Public Stacks</h3>
        <p class="helper">This reader's public stacks will appear here.</p>
      </section>

      <section class="finished-detail-section">
        <h3>Recent Reviews</h3>
        <p class="helper">Reviews and ratings from finished books will appear here.</p>
      </section>

      <section class="finished-detail-section">
        <h3>Suggested Reads</h3>
        <p class="helper">Book suggestions from this reader will appear here.</p>
      </section>
    </div>
  `;

  modal.style.display = "flex";
};

window.closeReaderStacks = function () {
  const modal = document.getElementById("readerStacksModal");
  if (modal) modal.style.display = "none";
};
window.closeReaderProfileModal = function () {
  friendshipSession.closeView();
  const modal = document.getElementById("readerProfileModal");
  if (modal) modal.style.display = "none";
};

window.sendFriendRequest = async function (uid) {
  if (!FRIENDS_ACTIONS_ENABLED) {
    showToast("Friends are coming soon.", "info");
    return;
  }
  const user = auth.currentUser;
  const session = friendshipSession.current;

  if (!user) return alert("Please log in first.");
  if (!uid) return alert("Reader not found.");
  if (uid === user.uid) return alert("You can't add yourself.");
  if (!friendshipSession.isCurrent(session)) return;

  try {
    await set(ref(database, `users/${uid}/friendRequests/${user.uid}`), {
      from: user.uid,
      email: user.email || "",
      createdAt: Date.now()
    });
    if (friendshipSession.isCurrent(session)) showToast("Friend request sent!");
  } catch (error) {
    const current = friendshipSession.isCurrent(session);
    if (current || !isFriendshipPermissionDenied(error)) reportFriendshipFailure("send-request", error);
    if (current) showToast("Friend request could not be sent.", "error");
  }
};
window.listenForFriendRequests = function (session = friendshipSession.current) {
  if (!FRIENDS_ACTIONS_ENABLED) return;
  if (!friendshipSession.isCurrent(session)) return;

  const container =
    document.getElementById("friendRequestsList");

  if (!container) return;

  const live = valid => valid() && container.isConnected &&
    document.getElementById("friendRequestsList") === container;
  friendshipSession.listen("requests", session,
    (next, fail) => onValue(ref(database, `users/${session.uid}/friendRequests`), next, fail),
    (snapshot, valid) => {
      if (!live(valid)) return;

      const requests = snapshot.val() || {};

      const requestIds = Object.keys(requests);

      if (!requestIds.length) {
        container.innerHTML =
          `<p class="status">No friend requests yet.</p>`;
        return;
      }

      container.innerHTML =
        requestIds.map(uid => `
          <div class="book-item">

            <div class="item-title">
              ${escapeHTML(requests[uid].email || "Reader")}
            </div>

            <button onclick="acceptFriendRequest(${escapeInlineJson(uid)})"
              ${FRIENDS_ACTIONS_ENABLED ? "" : 'disabled aria-disabled="true" title="Disabled in this isolated security review"'}>
              Accept
            </button>

          </div>
        `).join("");
    },
    (error, valid) => friendshipReadFailure("requests-list", error, () => live(valid),
      container, "Friend requests could not be loaded.")
  );
};
window.acceptFriendRequest = async function (uid) {
  if (!FRIENDS_ACTIONS_ENABLED) {
    showToast("Friends are coming soon.", "info");
    return;
  }
  const user = auth.currentUser;
  const session = friendshipSession.current;

  if (!user || !uid || !friendshipSession.isCurrent(session)) return;
  let acknowledged = 0;
  const current = () => friendshipSession.isCurrent(session);
  const stopIfObsolete = () => {
    if (current()) return false;
    if (acknowledged > 0 && acknowledged < 3) {
      reportFriendshipFailure("accept-request", "session-ended", acknowledged);
    }
    return true;
  };
  try {

  await set(
    ref(database, `users/${user.uid}/friends/${uid}`),
    true
  );
  acknowledged = 1;
  if (stopIfObsolete()) return;

  await set(
    ref(database, `users/${uid}/friends/${user.uid}`),
    true
  );
  acknowledged = 2;
  if (stopIfObsolete()) return;

  await remove(
    ref(database, `users/${user.uid}/friendRequests/${uid}`)
  );
  acknowledged = 3;

  if (current()) showToast("Friend added!");
  } catch (error) {
    if (current() || acknowledged > 0 || !isFriendshipPermissionDenied(error)) {
      reportFriendshipFailure("accept-request", error, acknowledged);
    }
    if (current()) showToast(acknowledged > 0
      ? "Friendship acceptance partially completed. No automatic repairs were made."
      : "Friend request could not be accepted.", "error");
  }
};
window.listenForFriends = function (session = friendshipSession.current) {
  if (!FRIENDS_ACTIONS_ENABLED) return;
  if (!friendshipSession.isCurrent(session)) return;

  const container = document.getElementById("friendsList");

  if (!container) return;

  const live = valid => valid() && container.isConnected &&
    document.getElementById("friendsList") === container;
  friendshipSession.listen("friends", session,
    (next, fail) => onValue(ref(database, `users/${session.uid}/friends`), next, fail),
    async (snapshot, valid) => {
      if (!live(valid)) return;
      const friends = snapshot.val() || {};
      const friendIds = Object.keys(friends);

      if (!friendIds.length) {
        container.innerHTML =
          `<p class="status">No friends yet.</p>`;
        return;
      }

      let html = "";

      for (const uid of friendIds) {
        if (!live(valid)) return;
        let userData;
        try {
          userData = await readPublicProfile(uid);
        } catch (error) {
          if (!isFriendshipPermissionDenied(error)) throw error;
          if (!live(valid)) return;
          reportFriendshipFailure("friend-profile-read", error);
          html += `<div class="book-item"><div class="item-title">Profile unavailable</div></div>`;
          continue;
        }
        if (!live(valid)) return;

        const displayName = userData.username;

        html += `
          <div class="book-item">
            <div class="item-title">
              ${escapeHTML(displayName)}
            </div>

            <button
              class="secondary"
              onclick="openReaderProfile(${escapeInlineJson(uid)}, 'friends')"
              ${FRIENDS_ACTIONS_ENABLED ? "" : 'disabled aria-disabled="true" title="Disabled in this isolated security review"'}>
              View Profile
            </button>
          </div>
        `;
      }

      if (live(valid)) container.innerHTML = html;
    },
    (error, valid) => friendshipReadFailure("friends-list", error, () => live(valid),
      container, "Friends could not be loaded.")
  );
};
function clearBookmarkDisplays() {
  currentBookmarkBooks = [];
  closeDiscoveryDialog({ restoreFocus: false });
  discoveryLedgeLimit = DISCOVERY_INITIAL_LEDGE_COUNT;
  document.getElementById("libraryBookmarksTabCount")?.replaceChildren();
  const savedCount = document.getElementById("phase3g-bookmark-count");
  if (savedCount) savedCount.textContent = "0";
  if (document.getElementById("bookmarksScreen")?.classList.contains("active")) {
    const topCount = document.getElementById("phase3g-book-count");
    if (topCount) setSavedDiscoveryCount(topCount, 0);
  }
  document.getElementById("phase4d-discovery-results")?.replaceChildren();
  const search = document.getElementById("phase4d-bookmark-search");
  if (search) search.value = "";
  const filter = document.getElementById("phase4d-bookmark-filter");
  if (filter) filter.value = "all";
  const modal = document.getElementById("bookModal");
  if (modal?.dataset.bookmarkView === "true") {
    modal.style.display = "none";
    document.getElementById("bookModalBody")?.replaceChildren();
    delete modal.dataset.bookmarkView;
  }
  document.getElementById("bookmarksList")?.replaceChildren();
  document.getElementById("discoveryRecord")?.replaceChildren();
  document.getElementById("nookDogEaredShelf")?.replaceChildren();
}

function stopBookmarkListener() {
  bookmarksSessionToken += 1;
  const unsubscribe = bookmarksUnsubscribe;
  bookmarksUnsubscribe = null;
  unsubscribe?.();
}

function filteredDiscoveryBooks() {
  const search = document.getElementById("phase4d-bookmark-search")?.value.trim() || "";
  const filter = document.getElementById("phase4d-bookmark-filter")?.value || "all";
  return filterDiscoveryBooks(currentBookmarkBooks, search, filter);
}

function setSavedDiscoveryCount(element, count) {
  element.innerHTML = `<strong>${Number(count) || 0}</strong> <small>Saved ${Number(count) === 1 ? "Discovery" : "Discoveries"}</small>`;
}

const DISCOVERY_COVERS = ["#284536", "#66242b", "#223a52", "#6b4a26", "#4b2942", "#1f4447", "#55552d", "#70392a"];

function renderDiscoverySpine(book, index) {
  const { width, height } = getDiscoverySpineMetrics(index);
  const ornaments = ["❧", "✦", "✥", "❦"];
  const title = book.title || "Untitled book";
  const author = book.author || "Unknown author";
  return `
    <button
      type="button"
      class="dr-book dr-book--${index % 8}"
      data-book-id="${escapeAttr(book.id)}"
      style="--cover:${DISCOVERY_COVERS[index % DISCOVERY_COVERS.length]};--spine-width:${width}px;--book-height:${height}px"
      title="${escapeAttr(title)}"
      aria-label="Open ${escapeAttr(title)} by ${escapeAttr(author)}, saved discovery"
      aria-haspopup="dialog"
      onclick="openBookModal(${escapeInlineJson(book.id)}, 'bookmark')"
    >
      <span class="dr-spine-grain" aria-hidden="true"></span>
      <span class="dr-ribbon" aria-hidden="true"></span>
      <span class="dr-spine-band dr-spine-band--top" aria-hidden="true"></span>
      <span class="dr-spine-copy">
        <span class="dr-spine-title">${escapeHTML(title)}</span>
        <span class="dr-spine-author">${escapeHTML(author)}</span>
      </span>
      <span class="dr-spine-ornament" aria-hidden="true">${ornaments[index % ornaments.length]}</span>
      <span class="dr-spine-band dr-spine-band--bottom" aria-hidden="true"></span>
    </button>
  `;
}

function renderDiscoveryRecord(book) {
  const target = document.getElementById("discoveryRecord");
  if (!target) return;
  if (!book) {
    target.replaceChildren();
    return;
  }

  const discoveredThrough = book.sourceReaderName || book.sourceReader || "";
  const detailText = book.note || book.synopsis || book.description || "";
  const length = book.lengthCount
    ? `${book.lengthCount} ${String(book.lengthType).toLowerCase() === "chapters" ? "chapters" : "pages"}`
    : "";
  const savedAt = Number(book.savedAt);
  const savedDate = savedAt > 946684800000
    ? new Date(savedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : "";
  const detail = (label, value) => value ? `<div><dt>${label}</dt><dd>${escapeHTML(value)}</dd></div>` : "";
  const isAdding = bookmarkAddInFlight.has(`${currentUser?.uid}:${book.id}`);
  target.innerHTML = `
    <article class="dr-record dr-spread">
      <button type="button" class="dr-close" aria-label="Close and return the book to its shelf" onclick="closeDiscoveryRecord()">×</button>
      <div class="dr-spread-page dr-spread-page--left">
        <span class="dr-record-kicker">THE DISCOVERY RECORD</span>
        <h2 id="dr-record-title">${escapeHTML(book.title || "Untitled Book")}</h2>
        <p class="dr-record-author">by ${escapeHTML(book.author || "Unknown author")}</p>
        ${discoveredThrough ? `<p class="dr-record-source dr-reader"><strong>Found in</strong>${escapeHTML(discoveredThrough)}</p>` : ""}
        <p class="dr-record-note">${detailText ? escapeHTML(detailText) : "No note was saved with this discovery."}</p>
      </div>
      <div class="dr-spread-page">
        <dl class="dr-record-details">
          ${detail("Category", book.category || "Saved discovery")}
          ${detail("Length", length)}
          ${detail("Saved", savedDate)}
          ${detail("Kept in", "Saved to Dog-Eared Pages")}
        </dl>
        <div class="dr-record-actions">
          <button type="button" class="primary" ${isAdding ? "disabled" : ""} onclick="addBookmarkToCollection(${escapeInlineJson(book.id)})">${isAdding ? "Adding…" : "Add to My Collection"}</button>
          <button type="button" class="dr-remove" onclick="removeBookmarkFromLibrary(${escapeInlineJson(book.id)})">Remove from Dog-Eared Pages</button>
        </div>
        <p class="dr-record-status" role="status">${escapeHTML(discoveryRecordStatus)}</p>
      </div>
    </article>
  `;
}

function setDiscoveryRecordStatus(message) {
  discoveryRecordStatus = message;
  const status = document.querySelector("#discoveryRecord .dr-record-status");
  if (status) status.textContent = message;
}

function discoverySpineElement(bookId) {
  return [...document.querySelectorAll("#bookmarksList .dr-book")]
    .find(element => element.dataset.bookId === String(bookId));
}

function clearDiscoveryOpeningTimers() {
  discoveryOpeningTimers.forEach(clearTimeout);
  discoveryOpeningTimers = [];
}

function openDiscoveryRecord(bookId) {
  const dialog = document.getElementById("discoveryRecordDialog");
  const book = currentBookmarkBooks.find(item => item.id === bookId);
  if (!dialog || !book || dialog.open || selectedDiscoveryBookId) return;
  selectedDiscoveryBookId = bookId;
  discoveryRecordStatus = "";
  const spine = discoverySpineElement(bookId);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = () => {
    dialog.showModal();
    dialog.querySelector(".dr-close")?.focus();
  };
  if (reduced) {
    dialog.dataset.phase = "open";
    renderDiscoveryRecord(book);
    show();
    return;
  }
  spine?.classList.add("is-opening");
  discoveryOpeningTimers.push(setTimeout(() => {
    dialog.dataset.phase = "opening";
    renderDiscoveryRecord(book);
    const stage = document.getElementById("discoveryOpeningBook");
    stage.style.setProperty("--cover", spine?.style.getPropertyValue("--cover") || DISCOVERY_COVERS[0]);
    stage.querySelector("strong").textContent = book.title || "Untitled book";
    stage.querySelector("small").textContent = book.author || "Unknown author";
    show();
    discoveryOpeningTimers.push(setTimeout(() => { dialog.dataset.phase = "open"; }, 1250));
  }, 380));
}

function closeDiscoveryDialog({ restoreFocus = true } = {}) {
  const dialog = document.getElementById("discoveryRecordDialog");
  const bookId = selectedDiscoveryBookId;
  clearDiscoveryOpeningTimers();
  selectedDiscoveryBookId = null;
  discoveryRecordStatus = "";
  if (dialog?.open) dialog.close();
  if (dialog) delete dialog.dataset.phase;
  renderDiscoveryRecord(null);
  const spine = bookId ? discoverySpineElement(bookId) : null;
  spine?.classList.remove("is-opening");
  if (spine && restoreFocus) {
    spine.focus({ preventScroll: true });
    spine.classList.add("is-returning");
    spine.addEventListener("animationend", () => spine.classList.remove("is-returning"), { once: true });
  }
}

function measureDiscoveryCapacity(container) {
  const width = container.clientWidth || Math.max(220, Math.min(window.innerWidth, 920) - 90);
  return getDiscoveryBooksPerLedge(width);
}

function refreshDiscoveryLayout() {
  const container = document.getElementById("bookmarksList");
  if (!container?.clientWidth) return;
  if (measureDiscoveryCapacity(container) !== discoveryBooksPerLedge) renderDiscoveryRoom();
}

function renderDiscoveryRoom() {
  const container = document.getElementById("bookmarksList");
  const count = document.getElementById("phase3g-bookmark-count");
  const tabCount = document.getElementById("libraryBookmarksTabCount");
  const results = document.getElementById("phase4d-discovery-results");
  if (!container) return;

  if (count) count.textContent = String(currentBookmarkBooks.length);
  if (tabCount) tabCount.textContent = String(currentBookmarkBooks.length);
  if (document.getElementById("bookmarksScreen")?.classList.contains("active")) {
    const topCount = document.getElementById("phase3g-book-count");
    if (topCount) setSavedDiscoveryCount(topCount, currentBookmarkBooks.length);
  }
  const books = filteredDiscoveryBooks();
  if (results) {
    const noun = books.length === 1 ? "discovery" : "discoveries";
    results.innerHTML = books.length
      ? `<span>${books.length} ${noun} on display</span><span>Tap a spine to open its Discovery Record.</span>`
      : "";
  }

  if (selectedDiscoveryBookId) {
    const selected = books.find(book => book.id === selectedDiscoveryBookId);
    if (!selected) closeDiscoveryDialog({ restoreFocus: false });
    else if (document.getElementById("discoveryRecordDialog")?.open) renderDiscoveryRecord(selected);
  }

  discoveryBooksPerLedge = measureDiscoveryCapacity(container);
  const focusedId = document.activeElement?.closest?.("#bookmarksList .dr-book")?.dataset.bookId;

  if (!books.length) {
    container.innerHTML = `<p class="phase4d-empty">${currentBookmarkBooks.length ? "No saved books match. Try another search or filter." : "No dog-eared pages yet."}</p>`;
    return;
  }

  const spineIndex = new Map(currentBookmarkBooks.map((book, index) => [book.id, index]));
  const ledges = groupDiscoveryBooks(books, discoveryBooksPerLedge);
  const visible = ledges.slice(0, discoveryLedgeLimit);
  const remaining = books.length - visible.reduce((total, ledge) => total + ledge.length, 0);
  container.innerHTML = visible.map((shelfBooks, ledgeIndex) => `
    <section class="antiquarian-book-row" aria-label="Shelf ${ledgeIndex + 1} of ${ledges.length}">
      <div class="antiquarian-shelf-unit">
        <div class="antiquarian-row-books">
          ${shelfBooks.map(book => renderDiscoverySpine(book, spineIndex.get(book.id))).join("")}
        </div>
        <span class="antiquarian-shelf-art" aria-hidden="true"></span>
      </div>
    </section>
  `).join("") + (remaining
    ? `<div class="dr-load-more-wrap"><button type="button" class="dr-load-more" onclick="showMoreDiscoveries()">Show more shelves (${remaining} more ${remaining === 1 ? "book" : "books"})</button></div>`
    : "");
  if (focusedId) discoverySpineElement(focusedId)?.focus({ preventScroll: true });
}

window.showMoreDiscoveries = function () {
  const shown = document.querySelectorAll("#bookmarksList .dr-book").length;
  const batch = getDiscoveryBatchSize(discoveryBooksPerLedge);
  discoveryLedgeLimit += Math.max(DISCOVERY_LEDGE_BATCH_COUNT, batch / discoveryBooksPerLedge);
  renderDiscoveryRoom();
  document.querySelectorAll("#bookmarksList .dr-book")[shown]?.focus({ preventScroll: true });
};

window.closeDiscoveryRecord = function () {
  closeDiscoveryDialog();
};

window.addBookmarkToCollection = async function (bookmarkId) {
  const user = auth.currentUser;
  const session = personalLibrarySession.current;
  const operationKey = `${user?.uid || ""}:${bookmarkId}`;
  const book = currentBookmarkBooks.find(item => item.id === bookmarkId);
  const isCurrent = () => user?.emailVerified === true &&
    auth.currentUser?.uid === user.uid &&
    currentUser?.uid === user.uid &&
    personalLibrarySession.isCurrent(session);

  if (!isCurrent() || !book) return showToast("This saved book is no longer available.", "error");
  if (bookmarkAddInFlight.has(operationKey)) return;
  bookmarkAddInFlight.add(operationKey);
  renderDiscoveryRoom();

  try {
    const libraryPath = `users/${user.uid}/library`;
    const librarySnapshot = await get(ref(database, libraryPath));
    if (!isCurrent()) return;
    const library = librarySnapshot.val() || {};
    const normalizedTitle = String(book.title || "").trim().toLowerCase();
    const normalizedAuthor = String(book.author || "").trim().toLowerCase();
    const alreadyPresent = Object.values(library).some(item =>
      String(item?.title || "").trim().toLowerCase() === normalizedTitle &&
      String(item?.author || "").trim().toLowerCase() === normalizedAuthor
    );
    if (alreadyPresent) {
      setDiscoveryRecordStatus("This book is already in My Collection.");
      showToast("This book is already in My Collection.");
      return;
    }

    const record = toPersonalLibraryRecord(book, Object.keys(library).length);
    const safeBookmarkId = String(bookmarkId).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 110);
    const newBookRef = ref(database, `${libraryPath}/discovery_${safeBookmarkId}`);
    if (!isCurrent()) return;
    const result = await runTransaction(newBookRef, existing => {
      if (existing !== null) return;
      return record;
    });
    if (!isCurrent()) return;
    if (result.committed) {
      setDiscoveryRecordStatus("Added to My Collection.");
      showToast("Added to My Collection.");
      return;
    }
    const existing = result.snapshot.val();
    if (existing &&
        String(existing.title || "").trim().toLowerCase() === normalizedTitle &&
        String(existing.author || "").trim().toLowerCase() === normalizedAuthor) {
      setDiscoveryRecordStatus("This book is already in My Collection.");
      showToast("This book is already in My Collection.");
    } else {
      setDiscoveryRecordStatus("This book could not be added without replacing an existing record.");
      showToast("This book could not be added without replacing an existing record.", "error");
    }
  } catch (error) {
    if (isCurrent()) {
      console.error("Discovery Room add-to-collection failed", error);
      setDiscoveryRecordStatus("This book could not be added.");
      showToast("This book could not be added.", "error");
    }
  } finally {
    bookmarkAddInFlight.delete(operationKey);
    if (isCurrent()) renderDiscoveryRoom();
  }
};

window.removeBookmarkFromLibrary = async function (bookmarkId) {
  const user = auth.currentUser;
  const session = personalLibrarySession.current;
  const exists = currentBookmarkBooks.some(book => book.id === bookmarkId);
  const isCurrent = () => user?.emailVerified === true &&
    auth.currentUser?.uid === user.uid &&
    currentUser?.uid === user.uid &&
    personalLibrarySession.isCurrent(session);

  if (!isCurrent() || !exists) return showToast("This saved book is no longer available.", "error");
  try {
    await remove(ref(database, `users/${user.uid}/bookmarks/${bookmarkId}`));
    if (isCurrent()) {
      closeDiscoveryDialog({ restoreFocus: false });
      showToast("Removed from Dog-Eared Pages.");
      renderDiscoveryRoom();
    }
  } catch (error) {
    if (isCurrent()) {
      console.error("Discovery Room remove-bookmark failed", error);
      setDiscoveryRecordStatus("This saved book could not be removed.");
      showToast("This saved book could not be removed.", "error");
    }
  }
};

window.saveToBookmarks = async function (book) {
  const user = auth.currentUser;
  const session = personalLibrarySession.current;

  if (!user) return alert("Please log in first.");
  const isCurrent = () => user.emailVerified === true &&
    auth.currentUser?.uid === user.uid &&
    currentUser?.uid === user.uid &&
    personalLibrarySession.isCurrent(session);
  if (!isCurrent()) return alert("Please log in first.");
  if (!book || !book.title) return alert("Book not found.");

  const bookmarksRef = ref(database, `users/${user.uid}/bookmarks`);
  const snapshot = await get(bookmarksRef);
  if (!isCurrent()) return;
  const existingBookmarks = snapshot.val() || {};
  const alreadySaved = Object.values(existingBookmarks).some(savedBook =>
    (savedBook.title || "").toLowerCase() === (book.title || "").toLowerCase() &&
    (savedBook.author || "").toLowerCase() === (book.author || "").toLowerCase()
  );

  if (alreadySaved) {
    showToast("Already in Dog-Eared Pages 🔖");
    return;
  }

  const bookmarkRef = push(bookmarksRef);
  if (!isCurrent()) return;
  await set(bookmarkRef, {
    sourceBookId: book.id || "",
    title: book.title || "",
    author: book.author || "",
    image: book.image || "",
    category: book.category || "",
    // Preserve the original length choice.
    lengthType: book.lengthType || "",
    lengthCount: book.lengthCount || "",
    savedAt: Date.now()
  });
  if (isCurrent()) showToast("Saved to Dog-Eared Pages 🔖");
};

window.listenForBookmarks = function (session = personalLibrarySession.current) {
  stopBookmarkListener();
  const user = auth.currentUser;
  if (!user || user.emailVerified !== true ||
      !personalLibrarySession.isCurrent(session) || session.uid !== user.uid ||
      currentUser?.uid !== user.uid) {
    clearBookmarkDisplays();
    return;
  }
  const uid = user.uid;
  const token = bookmarksSessionToken;
  const isCurrent = () => bookmarksSessionToken === token &&
    auth.currentUser?.uid === uid && currentUser?.uid === uid &&
    personalLibrarySession.isCurrent(session);
  const container = document.getElementById("bookmarksList");
  const nookContainer = document.getElementById("nookDogEaredShelf");
  if (!container && !nookContainer) return;

  const unsubscribe = onValue(ref(database, `users/${uid}/bookmarks`), snapshot => {
    if (!isCurrent()) return;
    const bookmarks = snapshot.val() || {};
    const bookmarkIds = Object.keys(bookmarks);
    currentBookmarkBooks = bookmarkIds.map(id => ({...bookmarks[id], id}));
    const renderBookmark = id => renderLibrarySpine({...bookmarks[id], id}, "bookmark");
    renderDiscoveryRoom();
    if (nookContainer) {
      nookContainer.innerHTML = bookmarkIds.length
        ? bookmarkIds.slice(0, 6).map(renderBookmark).join("")
        : `<p class="status">No dog-eared pages yet.</p>`;
    }
  }, () => {
    if (!isCurrent()) return;
    stopBookmarkListener();
    clearBookmarkDisplays();
    showToast("Dog-Eared Pages could not be loaded.", "error");
  });
  if (isCurrent()) bookmarksUnsubscribe = unsubscribe;
  else unsubscribe();
};
window.openBookmarksPage = function () {
  window.showLibraryView("bookmarks");
};
function resetDiscoveryResults() {
  discoveryLedgeLimit = DISCOVERY_INITIAL_LEDGE_COUNT;
  renderDiscoveryRoom();
}
document.getElementById("phase4d-bookmark-search")?.addEventListener("input", resetDiscoveryResults);
document.getElementById("phase4d-bookmark-filter")?.addEventListener("change", resetDiscoveryResults);
document.getElementById("discoveryRecordDialog")?.addEventListener("cancel", event => {
  event.preventDefault();
  closeDiscoveryDialog();
});
document.getElementById("discoveryRecordDialog")?.addEventListener("click", event => {
  if (event.target === event.currentTarget) closeDiscoveryDialog();
});
window.addEventListener("resize", refreshDiscoveryLayout, { passive: true });
window.loadReaderFriendStatus = function (uid, view = friendshipSession.view) {
  if (!FRIENDS_ACTIONS_ENABLED) {
    friendshipSession.stop("profile-status");
    const unavailable = document.getElementById("readerFriendStatus");
    if (unavailable) unavailable.textContent = "Friends are coming soon.";
    return;
  }
  const statusBox = document.getElementById("readerFriendStatus");

  if (!uid || !statusBox || !friendshipSession.isViewCurrent(view) || view.uid !== uid) return;
  friendshipSession.stop("profile-status");
  const live = () => friendshipSession.isViewCurrent(view) && statusBox.isConnected &&
    document.getElementById("readerFriendStatus") === statusBox;

  if (uid === view.session.uid) {
    statusBox.innerHTML = `<p class="helper">This is your profile.</p>`;
    return;
  }

  friendshipSession.listen("profile-status", view.session,
    (next, fail) => onValue(ref(database, `users/${view.session.uid}/friends/${uid}`), next, fail),
    (snapshot, valid) => {
    if (!live() || !valid()) return;
    if (snapshot.exists()) {
      statusBox.innerHTML = `<p class="helper">✓ Friends</p>`;
    } else {
      statusBox.innerHTML = `
        <p class="helper">Not friends yet.</p>
        <button onclick="sendFriendRequest(${escapeInlineJson(uid)})"
          ${FRIENDS_ACTIONS_ENABLED ? "" : 'disabled aria-disabled="true" title="Disabled in this isolated security review"'}>
          Add Friend
        </button>
      `;
    }
  },
    (error, valid) => friendshipReadFailure("profile-status", error, () => live() && valid(),
      statusBox, "Friend status could not be checked.")
  );
};
window.setReviewRating = function (rating) {
  const input =
    document.getElementById("finishedBookReviewRating");

  if (input) {
    input.value = rating;
  }

  const label =
    document.getElementById("selectedReviewRatingText");

  if (label) {
    label.textContent =
      `Your Rating: ${"★".repeat(rating)}${"☆".repeat(5-rating)}`;
  }
};
window.saveFinishedBookRating = async function (book, rating) {
  return runCircleOperation(async operation => {
  const user = auth.currentUser;
  const clubId = operation.clubId;

  if (!user) return alert("Please log in first.");
  if (!clubId) return alert("Open a club first.");
  if (!book || !book.title) return alert("Book not found.");

  const profile = await circleStep(operation, () => readPublicProfile(operation.uid));
  await circleStep(operation, () => set(
    ref(database, `clubs/${clubId}/finishedBookRatings/${book.title}/${user.uid}`),
    {
      userId: user.uid,
      name: profile.username || "Reader",
      rating,
      createdAt: Date.now()
    }
  ));

  loadFinishedBookRatings(book);
showToast(`Rated ${rating} stars!`);
  });
};
window.loadFinishedBookRatings = function (book) {
  const clubId = window.currentClubId;
  const summary = document.getElementById("finishedBookRatingSummary");

  if (!clubId || !book || !book.title || !summary) return;

  listenCircle("finished-ratings", clubId, `finishedBookRatings/${book.title}`,
    (snapshot) => {
      const ratings = snapshot.val() || {};
      const ratingArray = Object.values(ratings);

      if (!ratingArray.length) {
        summary.textContent = "No ratings yet.";
        return;
      }

      const total = ratingArray.reduce((sum, item) => {
        return sum + Number(item.rating || 0);
      }, 0);

      const average = (total / ratingArray.length).toFixed(1);

      summary.textContent =
        `Club Rating: ${average} ★ · Based on ${ratingArray.length} rating${ratingArray.length === 1 ? "" : "s"}`;
    }
  );
};
window.saveGoalEditor = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a club first.");
    return;
  }

  const start = document.getElementById("goalStartChapter").value.trim();
  const end = document.getElementById("goalEndChapter").value.trim();

  if (!start || !end) {
    alert("Enter both a start and end chapter.");
    return;
  }

  const goalText = `Chapters ${start}–${end}`;

  await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}/featuredVolume`), {
  currentGoal: goalText,
  goalStart: start,
  goalEnd: end,
  updatedAt: Date.now()
}));

  document.getElementById("readingGoalDisplay").textContent = goalText;
  document.getElementById("modalGoalDisplay").textContent = goalText;

  showToast("Reading goal updated.");
  });
};
window.toggleDueDateEditor = function () {
  const editor = document.getElementById("dueDateEditor");
  if (!editor) return;

  editor.style.display =
    editor.style.display === "none" ? "block" : "none";
};

window.saveDueDateEditor = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a club first.");
    return;
  }

  const dueDate = document.getElementById("goalDueDateInput").value;

  if (!dueDate) {
    alert("Choose a due date.");
    return;
  }

  const formattedDate = new Date(dueDate + "T00:00:00").toLocaleDateString([], {
    month: "short",
    day: "numeric"
  });

  await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}/featuredVolume`), {
    dueDate,
    dueDateLabel: formattedDate,
    updatedAt: Date.now()
  }));

  document.getElementById("readingDueDisplay").textContent = formattedDate;
  document.getElementById("modalDueDisplay").textContent = formattedDate;

  showToast("Due date updated.");
  });
};
window.toggleTotalChaptersEditor = function () {
  const editor = document.getElementById("totalChaptersEditor");
  if (!editor) return;

  editor.style.display =
    editor.style.display === "none" ? "block" : "none";
};

window.saveTotalChaptersEditor = async function () {
  return runCircleOperation(async operation => {
  if (!window.currentClubId) {
    alert("Open a club first.");
    return;
  }

  const totalChapters =
    document.getElementById("modalTotalChaptersInput").value.trim();

  if (!totalChapters) {
    alert("Enter total chapters.");
    return;
  }

  await circleStep(operation, () => update(ref(database, `clubs/${operation.clubId}/featuredVolume`), {
    totalChapters: Number(totalChapters),
    updatedAt: Date.now()
  }));

  const modalTotal =
    document.getElementById("modalTotalChapterDisplay");

  if (modalTotal) {
    modalTotal.textContent = totalChapters;
  }

  const mainInput =
    document.getElementById("totalChaptersInput");

  if (mainInput) {
    mainInput.value = totalChapters;
  }

  showToast("Total chapters updated.");
  });
};
window.openFinishedBookDetails = function (book) {
  if (!circleSession.isActive(circleSession.view)) return;
  const modal = document.getElementById("finishedBookModal");
  const content = document.getElementById("finishedBookModalContent");

  if (!modal || !content) return;

  content.innerHTML = `
    <div class="finished-detail-card">

      <div class="finished-detail-hero">
        ${
          safeImageSource(book.image)
            ? `<img src="${escapeAttr(safeImageSource(book.image))}" class="finished-detail-cover">`
            : `<div class="finished-detail-placeholder">📚</div>`
        }

        <div>
          <p class="mini-label">Finished Read</p>
          <h2>${escapeHTML(book.title || "Untitled Book")}</h2>
          <p class="helper">by ${escapeHTML(book.author || "Unknown Author")}</p>
        </div>
      </div>

      <section class="finished-detail-section">
  <h3>Club Rating</h3>

  <div class="rating-picker">
    <button onclick="saveFinishedBookRating(${escapeInlineJson(book)}, 1)">★</button>
    <button onclick="saveFinishedBookRating(${escapeInlineJson(book)}, 2)">★</button>
    <button onclick="saveFinishedBookRating(${escapeInlineJson(book)}, 3)">★</button>
    <button onclick="saveFinishedBookRating(${escapeInlineJson(book)}, 4)">★</button>
    <button onclick="saveFinishedBookRating(${escapeInlineJson(book)}, 5)">★</button>
  </div>

  <p id="finishedBookRatingSummary" class="helper">
    No ratings yet.
  </p>
</section>

      <section class="finished-detail-section">
  <h3>Reader Reviews</h3>
<div class="review-rating-picker">

  <span onclick="setReviewRating(1)">★</span>
  <span onclick="setReviewRating(2)">★</span>
  <span onclick="setReviewRating(3)">★</span>
  <span onclick="setReviewRating(4)">★</span>
  <span onclick="setReviewRating(5)">★</span>

</div>

<div id="selectedReviewRatingText" class="helper">
  No rating selected.
</div>

<input type="hidden" id="finishedBookReviewRating" value="">
  <textarea
    id="finishedBookReviewInput"
    placeholder="Share your thoughts about this book..."
    style="width:100%; min-height:90px; margin-top:10px;"
  ></textarea>

  <button onclick="saveFinishedBookReview(${escapeInlineJson(book)})">
    Post Review
  </button>

  <div id="finishedBookReviewsList">
    <p class="helper">Reviews will appear here after members share their thoughts.</p>
  </div>
</section>

      <section class="finished-detail-section">
        <h3>Suggested Next Reads</h3>
        <p class="helper">Members will be able to suggest similar books here.</p>
      </section>

    </div>
  `;
loadFinishedBookReviews(book);
loadFinishedBookRatings(book);

modal.style.display = "flex";
};

window.closeFinishedBookModal = function () {
  circleSession.stop("finished-reviews");
  circleSession.stop("finished-ratings");
  const modal =
    document.getElementById("finishedBookModal");

  if (modal) {
    modal.style.display = "none";
  }
};

const pageLayer = document.getElementById("floatingPages");
const authScreen = document.getElementById("authScreen");

const DAY_MAX_ACTIVE_PAGES = 5;
const NIGHT_MAX_ACTIVE_PAGES = 3;

const DAY_SPAWN_DELAY = 3600;
const NIGHT_SPAWN_DELAY = 5600;

let floatingPageTimer = null;

const bookTextSnippets = [
  "The lamp burned low beside the shelves as the readers gathered quietly between chapters. Some stories felt like secrets, others like doors waiting to be opened.",
  "A page turned softly in the dark, carrying with it the scent of dust, ink, and old paper. The room listened as if every book had something left to say.",
  "They came for the story, but stayed for the conversation. Between the margins, friendships formed in small notes, shared glances, and favorite lines.",
  "The chapter ended, but the thought remained. Somewhere in the hush of the room, another reader reached the same sentence and smiled.",
  "Books have a way of finding the people who need them. One page, one passage, one quiet evening can change the shape of a memory."
];

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function libraryIsInNightMode() {
  return authScreen?.classList.contains("lamp-is-off") ?? false;
}

function createFloatingPage() {
  if (!pageLayer) return;

  const nightMode = libraryIsInNightMode();

  const maxActivePages = nightMode
    ? NIGHT_MAX_ACTIVE_PAGES
    : DAY_MAX_ACTIVE_PAGES;

  const activePages =
    pageLayer.querySelectorAll(".floating-page").length;

  if (activePages >= maxActivePages) {
    return;
  }

  const page = document.createElement("div");
  page.className = "floating-page";

  const text = document.createElement("span");
  text.className = "page-text";

  const randomText =
    bookTextSnippets[Math.floor(Math.random() * bookTextSnippets.length)] +
    " " +
    bookTextSnippets[Math.floor(Math.random() * bookTextSnippets.length)];

  text.textContent = randomText;
  page.appendChild(text);

  const size = nightMode
    ? randomBetween(58, 96)
    : randomBetween(52, 104);

  const startX = randomBetween(-6, 96);

  const opacity = nightMode
    ? randomBetween(0.16, 0.32)
    : randomBetween(0.24, 0.52);

  const sizeRatio = (size - 52) / (104 - 52);

  const duration = nightMode
    ? 25 - sizeRatio * 5
    : 18 - sizeRatio * 6;

  const sway = nightMode
    ? randomBetween(-42, 42)
    : randomBetween(-70, 70);

  const rotate = nightMode
    ? randomBetween(-9, 9)
    : randomBetween(-18, 18);

  const shadowX = randomBetween(-12, 12);

  page.style.left = `${startX}vw`;
  page.style.setProperty("--page-width", `${size}px`);
  page.style.setProperty("--page-opacity", opacity);
  page.style.setProperty("--fall-duration", `${duration}s`);
  page.style.setProperty("--sway", `${sway}px`);
  page.style.setProperty("--start-rotate", `${rotate}deg`);
  page.style.setProperty("--shadow-x", `${shadowX}px`);

  pageLayer.appendChild(page);

  window.setTimeout(() => {
    page.remove();
  }, duration * 1000);
}

function scheduleNextFloatingPage() {
  const delay = libraryIsInNightMode()
    ? NIGHT_SPAWN_DELAY
    : DAY_SPAWN_DELAY;

  floatingPageTimer = window.setTimeout(() => {
    createFloatingPage();
    scheduleNextFloatingPage();
  }, delay);
}

function startFloatingPages() {
  if (!pageLayer) return;

  createFloatingPage();
  scheduleNextFloatingPage();
}

startFloatingPages();

/* ==========================================
   PREMIUM DAILY NOTE ROTATION
========================================== */

const premiumDailyNotes = [
  {
    day: "Monday",
    icon: "📖",
    title: "Librarian’s Note",
    prompt: "Which character would you invite to your reading circle?",
    secondary: "Leave your answer in today’s discussion.",
    theme: "note-theme-librarian",
    showReaders: false
  },
  {
    day: "Tuesday",
    icon: "☕",
    title: "Café Recommendation",
    prompt: "Brew a cup and begin the chapter you keep putting off.",
    secondary: "Ten quiet pages still count as a reading night.",
    theme: "note-theme-cafe",
    showReaders: false
  },
  {
    day: "Wednesday",
    icon: "💬",
    title: "Readers Are Discussing",
    prompt: "“I did not see that twist coming.”",
    secondary: "The latest conversation is waiting inside your circle.",
    theme: "note-theme-discussion",
    showReaders: true,
    readerText: "3 readers joined the conversation"
  },
  {
    day: "Thursday",
    icon: "📚",
    title: "Hidden Gem",
    prompt: "Love a tense, unreliable narrator?",
    secondary: "Choose a lesser-known thriller from your collection tonight.",
    theme: "note-theme-hidden-gem",
    showReaders: false
  },
  {
    day: "Friday",
    icon: "🎲",
    title: "Weekend Challenge",
    prompt: "Read somewhere you have never opened a book before.",
    secondary: "Bonus points for fresh air, rain, or a warm drink.",
    theme: "note-theme-challenge",
    showReaders: false
  },
  {
    day: "Saturday",
    icon: "✨",
    title: "Literary Fortune",
    prompt: "The next book you open may surprise you.",
    secondary: "Trust the shelf that catches your attention first.",
    theme: "note-theme-fortune",
    showReaders: false
  },
  {
    day: "Sunday",
    icon: "🕯️",
    title: "Cozy Ritual",
    prompt: "Light a candle. Put your phone away. Read one chapter.",
    secondary: "Let the week end somewhere between the pages.",
    theme: "note-theme-ritual",
    showReaders: false
  }
];

let dailyNoteIndex = new Date().getDay() - 1;
let dailyNoteTimer = null;
let dailyNoteIsAnimating = false;

if (dailyNoteIndex < 0) {
  dailyNoteIndex = 6;
}

function updateDailyNoteDots() {
  const dotsContainer = document.getElementById("dailyNoteDots");

  if (!dotsContainer) return;

  dotsContainer.innerHTML = premiumDailyNotes
    .map((note, index) => {
      const activeClass =
        index === dailyNoteIndex
          ? " daily-note-dot-active"
          : "";

      return `
        <button
          type="button"
          class="daily-note-dot${activeClass}"
          aria-label="Show ${note.day} note"
          onclick="showPremiumDailyNote(${index})"
        ></button>
      `;
    })
    .join("");
}

function applyDailyNoteContent(note, index) {
  const card = document.getElementById("dailyNoteCard");
  const icon = document.getElementById("dailyNoteIcon");
  const eyebrow = document.getElementById("dailyNoteEyebrow");
  const title = document.getElementById("dailyNoteTitle");
  const number = document.getElementById("dailyNoteNumber");
  const prompt = document.getElementById("dailyNotePrompt");
  const secondary = document.getElementById("dailyNoteSecondary");
  const readers = document.getElementById("dailyNoteReaders");
  const readerText = document.getElementById("dailyNoteReaderText");

  if (
    !card ||
    !icon ||
    !eyebrow ||
    !title ||
    !number ||
    !prompt ||
    !secondary ||
    !readers
  ) {
    return;
  }

  card.className = `daily-note-card ${note.theme}`;

  icon.textContent = note.icon;
  eyebrow.textContent = note.day;
  title.textContent = note.title;
  number.textContent = String(index + 1).padStart(2, "0");
  prompt.textContent = note.prompt;
  secondary.textContent = note.secondary;

  readers.hidden = !note.showReaders;

  if (note.showReaders && readerText) {
    readerText.textContent =
      note.readerText || "Readers are talking about this.";
  }

  updateDailyNoteDots();
}

function animateDailyNoteChange(index) {
  const paper = document.getElementById("dailyNotePaper");

  if (!paper || dailyNoteIsAnimating) return;

  dailyNoteIsAnimating = true;

  paper.classList.remove(
    "note-paper-enter",
    "note-paper-leave"
  );

  paper.classList.add("note-paper-leave");

  window.setTimeout(() => {
    dailyNoteIndex =
      (index + premiumDailyNotes.length) %
      premiumDailyNotes.length;

    applyDailyNoteContent(
      premiumDailyNotes[dailyNoteIndex],
      dailyNoteIndex
    );

    paper.classList.remove("note-paper-leave");

    void paper.offsetWidth;

    paper.classList.add("note-paper-enter");

    window.setTimeout(() => {
      paper.classList.remove("note-paper-enter");
      dailyNoteIsAnimating = false;
    }, 720);
  }, 520);
}

window.showPremiumDailyNote = function (index) {
  animateDailyNoteChange(index);
  restartPremiumDailyNoteTimer();
};

function rotatePremiumDailyNote() {
  animateDailyNoteChange(dailyNoteIndex + 1);
}


function restartPremiumDailyNoteTimer() {
  clearInterval(dailyNoteTimer);

  dailyNoteTimer = setInterval(() => {
    rotatePremiumDailyNote();
  }, 10000); // Rotate every 10 seconds
}

function initializePremiumDailyNote() {
  applyDailyNoteContent(
    premiumDailyNotes[dailyNoteIndex],
    dailyNoteIndex
  );

  restartPremiumDailyNoteTimer();
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializePremiumDailyNote,
    { once: true }
  );
} else {
  initializePremiumDailyNote();
}
/* ==========================================
   Ambient Library Steam
========================================== */

function createLibrarySteam() {
  const container = document.getElementById("librarySteam");

  if (!container) return;

  container.innerHTML = "";

  const nightMode = document
    .getElementById("authScreen")
    ?.classList.contains("lamp-is-off");

  const steamCount = 3;

  for (let i = 0; i < steamCount; i++) {
  const steam = document.createElement("span");
  steam.className = "steam";

  steam.style.setProperty(
    "--steam-duration",
    `${20 + Math.random() * 8}s`
  );

    steam.style.setProperty(
      "--steam-delay",
      `${Math.random() * -24}s`
    );

    steam.style.setProperty(
      "--steam-drift",
      `${-45 + Math.random() * 90}px`
    );

    steam.style.setProperty(
      "--steam-scale",
      `${0.7 + Math.random() * 0.45}`
    );

    steam.style.setProperty(
  "--steam-opacity",
  "0.85"
);

    container.appendChild(steam);
  }
}

function watchLibraryLampForSteam() {
  const authScreen = document.getElementById("authScreen");

  if (!authScreen) return;

  const lampObserver = new MutationObserver((mutations) => {
    const lampModeChanged = mutations.some(
      mutation =>
        mutation.type === "attributes" &&
        mutation.attributeName === "class"
    );

    if (lampModeChanged) {
      createLibrarySteam();
    }
  });

  lampObserver.observe(authScreen, {
    attributes: true,
    attributeFilter: ["class"]
  });
}

function initializeLibrarySteam() {
  createLibrarySteam();
  watchLibraryLampForSteam();
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeLibrarySteam,
    { once: true }
  );
} else {
  initializeLibrarySteam();
}
/* ==========================================
   Floating Library Dust
========================================== */

function createLibraryDust() {
  const container = document.getElementById("dustParticles");

  if (!container) return;

  container.innerHTML = "";

  const nightMode = document
  .getElementById("authScreen")
  ?.classList.contains("lamp-is-off");

const particleCount = nightMode ? 16 : 35;
const glintIndex = Math.floor(Math.random() * particleCount);
for (let i = 0; i < particleCount; i++) {

    const dust = document.createElement("span");
    dust.className = "dust-particle";

    // Keep most particles inside the lamp beam
const top = 5 + Math.random() * 85;

// As the particle gets lower, allow the beam to widen.
const spread = 8 + (top * 0.22);

dust.style.left = `${
  18 + (Math.random() - 0.5) * spread
}%`;

dust.style.top = `${top}%`;
// Fade particles as they move farther from the lamp
const visibility = Math.max(
  0.05,
  0.28 - (top * 0.0024)
);

dust.style.setProperty(
  "--dust-opacity",
  visibility.toFixed(2)
);
    dust.style.setProperty(
      "--dust-size",
      `${1 + Math.random() * 2}px`
    );



    // Give each particle its own personality
const personality = Math.random();

let duration;
let drift;

if (personality < 0.70) {

  // Gentle drift
  duration = 28 + Math.random() * 18;
  drift = -18 + Math.random() * 36;

} else if (personality < 0.90) {

  // Almost hovering
  duration = 48 + Math.random() * 22;
  drift = -8 + Math.random() * 16;

} else {

  // Light breeze
  duration = 18 + Math.random() * 10;
  drift = -45 + Math.random() * 90;

}

dust.style.setProperty(
  "--dust-duration",
  `${duration}s`
);

dust.style.setProperty(
  "--dust-drift",
  `${drift}px`
);

    dust.style.setProperty(
      "--dust-delay",
      `${Math.random() * -30}s`
    );

    dust.style.setProperty(
      "--dust-fade-duration",
      `${6 + Math.random() * 6}s`
    );

    dust.style.setProperty(
      "--dust-fade-delay",
      `${Math.random() * -8}s`
    );

if (i === glintIndex) {
  dust.classList.add("dust-glint");
}
    container.appendChild(dust);
    
  }
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    createLibraryDust,
    { once: true }
  );
} else {
  createLibraryDust();
}

/* Rebuild dust whenever the lamp mode changes */

function watchLibraryLampForDust() {
  const authScreen = document.getElementById("authScreen");

  if (!authScreen) return;

  const lampObserver = new MutationObserver((mutations) => {
    const lampModeChanged = mutations.some(
      mutation =>
        mutation.type === "attributes" &&
        mutation.attributeName === "class"
    );

    if (lampModeChanged) {
      createLibraryDust();
    }
  });

  lampObserver.observe(authScreen, {
    attributes: true,
    attributeFilter: ["class"]
  });
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    watchLibraryLampForDust,
    { once: true }
  );
} else {
  watchLibraryLampForDust();
}
