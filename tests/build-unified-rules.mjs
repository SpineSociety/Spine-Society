// Reproducible, narrowly scoped candidate. The previously reviewed file stays frozen.
import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const rules = JSON.parse(await readFile(new URL("rules/reader-release-1-3-circle-of-fate-candidate.json", root), "utf8"));
const circle = rules.rules.readerCirclesV2.$clubId;
const society = circle.societyRoom;
const fate = society.circleOfFate;
const C = "root.child('readerCirclesV2').child($clubId)";
const F = `${C}.child('societyRoom').child('circleOfFate')`;
const role = `${C}.child('access').child('members').child(auth.uid).child('role').val()`;
const member = `auth != null && auth.token.email_verified === true && ${role}.matches(/^(owner|member)$/)`;
const owner = `(${C}.child('access').child('ownerUid').val() === auth.uid && ${role} === 'owner')`;
const permission = action => `(${owner} || (${role} === 'member' && ${F}.child('permissions').child('${action}').val() === 'allMembers'))`;
const n = "newData";
const child = (v, k) => `${v}.child('${k}')`;
const val = (v, k) => `${child(v, k)}.val()`;
const ancestor = levels => n + ".parent()".repeat(levels);
function identity(v) {
  const part = key => {
    let expr = `${child(v, key)}.val().toLowerCase()`;
    for (const ch of [" ", "\t", "\r", "\n"]) expr += `.replace(${JSON.stringify(ch)}, '')`;
    for (const ch of ["%", ".", "$", "#", "[", "]", "/", "|"]) {
      expr += `.replace('${ch}', '%${ch.charCodeAt(0).toString(16)}')`;
    }
    return expr;
  };
  return `${part("title")} + '|' + ${part("author")}`;
}
function source(v) {
  const shared = `${C}.child('societyRoom').child('nominations').child(${val(v, "sourceNominationId")})`;
  const legacy = `${F}.child('nominations').child(${val(v, "sourceCircleFateNominationBookId")})`;
  const collection = `${C}.child('collection').child(${val(v, "sourceCollectionBookId")})`;
  const equal = (a, b, key) => `${val(a, key)} === ${val(b, key)}`;
  return `((${child(v, "sourceNominationId")}.isString() && !${child(v, "sourceCollectionBookId")}.exists() && !${child(v, "sourceCircleFateNominationBookId")}.exists() && ${val(v, "bookId")} === 'shared_' + ${val(v, "sourceNominationId")} && ${shared}.exists() && ${equal(v, shared, "title")} && ${equal(v, shared, "author")} && ${val(v, "nominatedByUid")} === ${val(shared, "nominatedBy")} && ${equal(v, shared, "nominatedByName")}) || (!${child(v, "sourceNominationId")}.exists() && ${child(v, "sourceCollectionBookId")}.isString() && ${val(v, "bookId")} === ${val(v, "sourceCollectionBookId")} && ${val(v, "sourceCircleFateNominationBookId")} === ${val(v, "bookId")} && ${legacy}.exists() && ${collection}.exists() && ${equal(v, collection, "title")} && ${equal(v, collection, "author")} && ${equal(v, collection, "addedBy")} && ${equal(v, legacy, "nominatedByUid")} && ${equal(v, legacy, "nominatedByName")}))`;
}
function basic(v) {
  return `${child(v, "bookId")}.isString() && ${child(v, "title")}.isString() && ${child(v, "author")}.isString() && ${val(v, "bookKey")} === (${identity(v)})`;
}
function free(v, { allowQueued = false } = {}) {
  const id = val(v, "bookId"), key = val(v, "bookKey");
  const noSame = node => `(!${node}.exists() || (${val(node, "bookKey")} !== ${key} && (${child(node, "title")}.val().toLowerCase().replace(' ', '') !== ${child(v, "title")}.val().toLowerCase().replace(' ', '') || ${child(node, "author")}.val().toLowerCase().replace(' ', '') !== ${child(v, "author")}.val().toLowerCase().replace(' ', ''))))`;
  const noClaim = `!${F}.child('bookClaims').child(${key}).exists()`;
  const notSelected = `(!${child(v, "sourceNominationId")}.exists() || !${C}.child('societyRoom').child('selections').child(${val(v, "sourceNominationId")}).exists())`;
  const legacyFree = `(!${child(v, "sourceCollectionBookId")}.exists() || (!${F}.child('reservations').child(${val(v, "sourceCollectionBookId")}).exists() && !${C}.child('booksRead').child('fate_' + ${val(v, "sourceCollectionBookId")}).exists() && ${C}.child('collection').child(${val(v, "sourceCollectionBookId")}).child('status').val() !== 'Finished'))`;
  return `${noClaim} && ${notSelected} && ${legacyFree} && ${noSame(`${C}.child('nextRead')`)}${allowQueued ? "" : ` && ${noSame(`${C}.child('societyRoom').child('nextSharedRead')`)}`} && !${F}.child('reservations').child(${id}).exists()`;
}
function unified(v) { return `${basic(v)} && ${source(v)}`; }
function claimMatches(postCircle, v, status) {
  const claim = `${postCircle}.child('societyRoom').child('circleOfFate').child('bookClaims').child(${val(v, "bookKey")})`;
  return `${val(claim, "state")} === '${status}' && ${val(claim, "bookId")} === ${val(v, "bookId")}`;
}
function addFields(node, keys) {
  for (const key of keys) node[key] ||= { ".validate": true };
}
const unifiedKeys = ["bookId", "bookKey", "sourceNominationId", "sourceCollectionBookId",
  "sourceCircleFateNominationBookId", "nominatedByUid", "nominatedByName", "addedBy",
  "selectionMethod", "setBy", "setAt", "sourceCircleOfFateDrawId"];
// Add optional metadata; nomination records and original credit remain create-only.
society.nominations.$nominationId[".write"] += ` && (!${F}.child('permissions').exists() || ${permission("nominateBooks")})`;
for (const field of ["genre", "shelf"]) {
  society.nominations.$nominationId[field] = { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 80" };
}
// Shared claim ledger serializes both selection methods and reservations by normalized identity.
fate.bookClaims = {
  ".read": member,
  "$bookKey": {
    ".write": `${member} && ((!data.exists() && newData.exists() && ${val(n, "by")} === auth.uid && ((${val(n, "state")} === 'reserved' && ${permission("reserveBooks")}) || (${val(n, "state")} === 'selected' && ${permission("confirmNextRead")}))) || (data.child('state').val() === 'reserved' && !newData.exists() && ${permission("reserveBooks")} && (data.child('by').val() === auth.uid || ${owner}) && !${ancestor(4)}.child('societyRoom').child('circleOfFate').child('reservations').child(data.child('bookId').val()).exists()) || (data.child('state').val() === 'selected' && ${val(n, "state")} === 'finished' && ${permission("confirmNextRead")} && ${val(n, "bookId")} === data.child('bookId').val() && ${val(n, "title")} === data.child('title').val() && ${val(n, "author")} === data.child('author').val() && ${val(n, "by")} === auth.uid && ${ancestor(4)}.child('booksRead').child('unified_' + data.child('bookId').val()).child('bookKey').val() === $bookKey))`,
    ".validate": `${basic(n)} && ${val(n, "bookKey")} === $bookKey && ${child(n, "at")}.isNumber() && ${val(n, "at")} <= now && ${val(n, "at")} >= 0 && ((${val(n, "state")} === 'reserved' && ${ancestor(4)}.child('societyRoom').child('circleOfFate').child('reservations').child(${val(n, "bookId")}).child('bookKey').val() === $bookKey) || (${val(n, "state")} === 'selected' && (${ancestor(4)}.child('nextRead').child('bookKey').val() === $bookKey || ${ancestor(4)}.child('societyRoom').child('nextSharedRead').child('bookKey').val() === $bookKey)) || ${val(n, "state")} === 'finished')`,
    "$other": { ".validate": false },
  },
};
addFields(fate.bookClaims.$bookKey, ["bookId", "bookKey", "title", "author", "state", "by", "at", "drawId",
  "sourceNominationId", "sourceCollectionBookId", "sourceCircleFateNominationBookId", "addedBy"]);
// Draws do not consume a nomination. Only a successful confirmation creates a claim.
const draw = fate.draws.$drawId;
draw[".write"] = `${member} && ${permission("shuffleBooks")} && !data.exists() && newData.exists() && ${val(n, "selectedBy")} === auth.uid`;
draw[".validate"] = `((${child(n, "bookKey")}.exists() && ${unified(n)} && ${free(n)} && ${child(n, "selectedAt")}.isNumber() && ${val(n, "selectedAt")} >= 0 && ${val(n, "selectedAt")} <= now) || (!${child(n, "bookKey")}.exists() && (${draw[".validate"]})))`;
for (const key of ["bookId", "nominatedByUid", "nominatedByName", "addedBy", "sourceCircleFateNominationBookId"]) {
  draw[key][".validate"] = `newData.parent().child('bookKey').exists() || (${draw[key][".validate"]})`;
}
addFields(draw, unifiedKeys);
const reservation = fate.reservations.$bookId;
reservation[".write"] = `${member} && ${permission("reserveBooks")} && ((!data.exists() && newData.exists() && ${val(n, "reservedBy")} === auth.uid) || (data.exists() && !newData.exists() && (data.child('reservedBy').val() === auth.uid || ${owner}) && (!data.child('bookKey').exists() || !${ancestor(4)}.child('societyRoom').child('circleOfFate').child('bookClaims').child(data.child('bookKey').val()).exists())))`;
reservation[".validate"] = `((${child(n, "bookKey")}.exists() && ${unified(n)} && ${val(n, "bookId")} === $bookId && ${free(n)} && ${child(n, "reservedAt")}.isNumber() && ${val(n, "reservedAt")} >= 0 && ${val(n, "reservedAt")} <= now && ${claimMatches(ancestor(4), n, "reserved")}) || (!${child(n, "bookKey")}.exists() && (${reservation[".validate"]})))`;
addFields(reservation, unifiedKeys);
// Existing legacy reservations can be released. New reservations always use the unified ledger.
reservation[".write"] = reservation[".write"].replace("!data.exists() && newData.exists()", "!data.exists() && newData.exists() && newData.child('bookKey').isString()");
function readWrite(node, postCircle, queued) {
  const oldValidate = node[".validate"];
  const oldWrite = node[".write"];
  const queuedNode = `${C}.child('societyRoom').child('nextSharedRead')`;
  const moving = `${queuedNode}.child('bookKey').val() === ${val(n, "bookKey")} && !${postCircle}.child('societyRoom').child('nextSharedRead').exists()`;
  const drawMatch = `${F}.child('draws').child(${val(n, "sourceCircleOfFateDrawId")}).child('bookKey').val() === ${val(n, "bookKey")}`;
  const selection = `(${val(n, "selectionMethod")} === 'voting' || ${drawMatch})`;
  const selectionRecord = `${postCircle}.child('societyRoom').child('selections').child(${val(n, "sourceNominationId")})`;
  const existingSelectionAllowed = queued ? "false" : `((${moving}) || data.exists())`;
  const selectedMarker = `(!${child(n, "sourceNominationId")}.exists() || ${selectionRecord}.child('selectedBy').val() === auth.uid || ((${existingSelectionAllowed}) && ${selectionRecord}.child('selectedBy').isString()))`;
  const setByCheck = queued
    ? `${val(n, "setBy")} === auth.uid`
    : `(${val(n, "setBy")} === auth.uid || (data.exists() && ${val(n, "setBy")} === data.child('setBy').val()))`;
  const slotFree = queued
    ? free(n)
    : `((${free(n)} && !${queuedNode}.exists()) || (${moving}))`;
  const legacyQueueNode = `${C}.child('societyRoom').child('nextSharedRead')`;
  const legacyQueueMove = `(${legacyQueueNode}.exists() && !${legacyQueueNode}.child('bookKey').exists() && ${val(n, "sourceNominationId")} === ${legacyQueueNode}.child('sourceNominationId').val() && ${val(n, "title")} === ${legacyQueueNode}.child('title').val() && ${val(n, "author")} === ${legacyQueueNode}.child('author').val() && ${C}.child('societyRoom').child('selections').child(${val(n, "sourceNominationId")}).exists())`;
  const linkedDelete = queued
    ? `${postCircle}.child('nextRead').child('bookKey').val() === data.child('bookKey').val()`
    : `${postCircle}.child('booksRead').child('unified_' + data.child('bookId').val()).child('bookKey').val() === data.child('bookKey').val()`;
  const unifiedWrite = `${member} && ${permission("confirmNextRead")} && ((!data.exists() && newData.exists() && ${child(n, "bookKey")}.isString() && ${slotFree}) || (data.child('bookKey').isString() && !newData.exists() && ${linkedDelete}))`;
  // Legacy nextSharedRead fallback is delete-only. Legacy nextRead fallback permits deletion
  // and exact promotion of an already-existing legacy queue, but no new unkeyed read can bypass bookClaims.
  const legacyWrite = queued
    ? `(!data.child('bookKey').exists() && data.exists() && !newData.exists() && (${oldWrite}))`
    : `(!data.child('bookKey').exists() && !newData.child('bookKey').exists() && ((data.exists() && !newData.exists()) || (!data.exists() && newData.exists() && ${legacyQueueMove})) && (${oldWrite}))`;
  node[".write"] = `((${unifiedWrite}) || ${legacyWrite})`;
  node[".validate"] = `((${child(n, "bookKey")}.exists() && ${unified(n)} && ${selection} && ${selectedMarker} && ${claimMatches(postCircle, n, "selected")} && ${setByCheck} && ${child(n, "setAt")}.isNumber() && ${val(n, "setAt")} >= 0 && ${val(n, "setAt")} <= now) || (!${child(n, "bookKey")}.exists() && (${oldValidate})))`;
  for (const key of ["nominatedByUid", "nominatedByName", "addedBy", "sourceCircleFateNominationBookId"]) {
    if (node[key]) node[key][".validate"] = `newData.parent().child('bookKey').exists() || (${node[key][".validate"]})`;
  }
  addFields(node, unifiedKeys);
  if (!queued) {
    // Allow members saving the first bookmark on a current read to record startedAt once without modifying any other field.
    node.startedAt = {
      ".write": `${member} && !data.exists() && newData.exists() && data.parent().exists()`,
      ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now",
    };
    // Preserve the existing Circle progress controls as narrow, typed child updates only.
    node.progress = {
      ".write": `${member} && data.parent().exists() && newData.exists()`,
      ".validate": "newData.isString() && newData.val().length <= 500",
    };
    node.updatedAt = {
      ".write": `${member} && data.parent().exists() && newData.exists()`,
      ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now",
    };
  }
}
readWrite(circle.nextRead, ancestor(1), false);
readWrite(society.nextSharedRead, ancestor(2), true);
// Selection markers are immutable and must be part of the same atomic read confirmation.
society.selections.$nominationId[".write"] = `${member} && ${permission("confirmNextRead")} && !data.exists() && newData.exists() && ${val(n, "selectedBy")} === auth.uid && ((${ancestor(3)}.child('nextRead').child('sourceNominationId').val() === $nominationId && ${ancestor(3)}.child('nextRead').child('bookKey').isString()) || (${ancestor(3)}.child('societyRoom').child('nextSharedRead').child('sourceNominationId').val() === $nominationId && ${ancestor(3)}.child('societyRoom').child('nextSharedRead').child('bookKey').isString()))`;
const finished = circle.booksRead.$entryId;
const oldFinishedWrite = finished[".write"], oldFinishedValidate = finished[".validate"];
finished[".write"] = `((${member} && ${permission("confirmNextRead")} && !data.exists() && newData.exists() && ${val(n, "finishedBy")} === auth.uid && ${child(n, "bookKey")}.isString() && ${C}.child('nextRead').child('bookKey').val() === ${val(n, "bookKey")} && !${ancestor(2)}.child('nextRead').exists()) || (!data.child('bookKey').exists() && !newData.child('bookKey').exists() && (${oldFinishedWrite})))`;
finished[".validate"] = `((${child(n, "bookKey")}.exists() && ${unified(n)} && $entryId === 'unified_' + ${val(n, "bookId")} && ${claimMatches(ancestor(2), n, "finished")} && ${child(n, "finishedAt")}.isNumber() && ${val(n, "finishedAt")} >= 0 && ${val(n, "finishedAt")} <= now) || (!${child(n, "bookKey")}.exists() && (${oldFinishedValidate})))`;
// Protect vote writes without changing or deleting any existing votes.
society.votes.$nominationId.$uid[".write"] += ` && !${F}.child('bookClaims').child(${identity(`${C}.child('societyRoom').child('nominations').child($nominationId)`)}).exists()`;
await writeFile(new URL("rules/reader-release-1-4-unified-nominations-candidate.json", root),
  `${JSON.stringify(rules, null, 2)}\n`);
console.log("Generated unified nominations candidate; baseline unchanged.");
