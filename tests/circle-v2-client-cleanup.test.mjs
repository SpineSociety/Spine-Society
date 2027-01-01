import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../script.js", import.meta.url), "utf8");
const leaveFlowStart = source.indexOf("async function leaveCircleMembership");
const leaveFlowEnd = source.indexOf("window.leaveCurrentcircle", leaveFlowStart);
const leaveFlow = source.slice(leaveFlowStart, leaveFlowEnd);

test("legacy invitation IDs remain optional for canonical member removal", () => {
  assert.match(leaveFlow, /canonicalMemberFields\.invitationId/);
  assert.match(leaveFlow, /if \(indexEntry\.invitationId !== undefined\)/);
  assert.doesNotMatch(
    leaveFlow,
    /!\/\^\[A-Za-z0-9_\-\]\{8,64\}\$\/\.test\(indexEntry\.invitationId \|\| ""\)/,
  );
  assert.match(leaveFlow, /circleInvitations\/\$\{state\.uid\}\/\$\{state\.clubId\}/);
});

test("new Circle creation uses the V2 root and V2 membership index only", () => {
  const createStart = source.indexOf("window.createClub = async function");
  const createEnd = source.indexOf("async function resolveCircleIdAlias", createStart);
  const createFlow = source.slice(createStart, createEnd);
  const writerStart = source.indexOf("async function writeNewCircleOrConfirm");
  const writerEnd = source.indexOf("function ", writerStart + 10);
  const writer = source.slice(writerStart, writerEnd);
  assert.match(createFlow, /clubId = `v2_\$\{push\(ref\(database, "readerCirclesV2"\)\)\.key\}`/);
  assert.match(createFlow, /const circlePath = `readerCirclesV2\/\$\{clubId\}`/);
  assert.match(createFlow, /writeNewCircleOrConfirm\(operation, clubId, record\)/);
  assert.match(writer, /readerCirclesV2\/\$\{circleId\}/);
  assert.match(writer, /circleMembershipsV2\/\$\{operation\.uid\}\/\$\{circleId\}/);
  assert.doesNotMatch(createFlow, /set\(ref\(database, `clubs\/\$\{clubId\}/);
});

test("leaving resolves matching pointers and revokes membership before cleanup", () => {
  const helperStart = source.indexOf("async function circleNavigationPathsForLeave");
  const helperEnd = source.indexOf("async function writeCircleStepOrConfirm", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.match(helper, /get\(ref\(database, `users\/\$\{uid\}\/clubs`\)\)/);
  assert.match(helper, /resolveCircleIdAlias\(pointerId\)/);
  assert.match(helper, /canonicalId === circleId/);
  assert.match(helper, /users\/\$\{uid\}\/clubs\/\$\{pointerId\}/);
  assert.match(leaveFlow, /circleNavigationPathsForLeave\(/);
  const removalStart = source.indexOf("async function removeCircleMemberAndIndex");
  const removalEnd = source.indexOf("// Canonical membership", removalStart);
  const removal = source.slice(removalStart, removalEnd);
  assert.ok(removal.indexOf("set(ref(database, canonicalMemberPath), null)") >= 0);
  assert.ok(removal.indexOf("set(ref(database, canonicalMemberPath), null)") <
    removal.indexOf("update(ref(database), patch)"));
  assert.match(source, /async function removeStaleCircleMembershipIndex/);
});

test("Circle discovery clears a stale user-owned pointer only after canonical absence", () => {
  const discoveryStart = source.indexOf("function listenToUserClubs");
  const discoveryEnd = source.indexOf("function ", discoveryStart + 10);
  const discovery = source.slice(discoveryStart, discoveryEnd);
  assert.match(discovery, /!canonicalFields\.exists && !canonicalFields\.role/);
  assert.match(discovery, /removeOwnCircleNavigationPointer\(uid, pointerId, isCurrent\)/);
  assert.match(discovery, /circle\?\.kind === "canonical-membership-missing"/);
  assert.match(discovery, /index\[clubId\]\?\.role !== "member"/);
  assert.match(discovery, /removeStaleCircleMembershipIndex\(/);
  assert.match(discovery, /legacyPointersByCircle\.get\(clubId\)/);
});

test("stale cleanup rechecks canonical absence and omits already-missing membership leaves", () => {
  const helperStart = source.indexOf("async function removeStaleCircleMembershipIndex");
  const helperEnd = source.indexOf("async function circleNavigationPathsForLeave", helperStart);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /clubs\/\$\{circleId\}\/access\/members\/\$\{uid\}\/role/);
  assert.match(helper, /canonicalRole\.exists\(\)/);
  assert.match(helper, /circleMembershipsV2\/\$\{uid\}\/\$\{circleId\}/);
  assert.doesNotMatch(helper, /get\(ref\(database, `readerCirclesV2\/\$\{circleId\}\/access\/roster/);
  assert.match(helper, /planStaleCircleCleanupPaths\(/);
  assert.match(helper, /if \(paths\.length\)/);

  const plannerStart = source.indexOf("export function planStaleCircleCleanupPaths");
  assert.equal(plannerStart, -1, "the production planner must live in its imported module");
});
