import { classifyCircleMembershipRead, isVersionedCircleId } from "./circle-paths.mjs";

function snapshotValue(snapshot) {
  return typeof snapshot?.val === "function" ? snapshot.val() : snapshot?.val;
}

function snapshotExists(snapshot) {
  return typeof snapshot?.exists === "function"
    ? snapshot.exists()
    : snapshot?.exists === true;
}

export async function readVerifiedCircleSummary({
  circleId,
  uid,
  readMembership,
  readCanonicalRole,
  readOwner,
  readName,
  isCurrent = () => true,
}) {
  if (!isVersionedCircleId(circleId) || typeof uid !== "string" || !uid) {
    return { kind: "invalid-circle-id" };
  }

  let membershipSnapshot;
  try {
    membershipSnapshot = await readMembership();
  } catch {
    return { kind: "read-failed" };
  }
  if (!isCurrent()) return { kind: "stale" };

  const membership = snapshotValue(membershipSnapshot);
  const role = membership?.role ?? null;
  const status = membership?.status ?? null;
  const state = classifyCircleMembershipRead({
    exists: snapshotExists(membershipSnapshot) && status === "active",
    role,
  });
  if (state === "not-member") return { kind: "not-member" };
  if (state !== "member") return { kind: "unrecognized-membership" };

  let canonicalRoleSnapshot;
  try {
    canonicalRoleSnapshot = await readCanonicalRole();
  } catch {
    return { kind: "read-failed" };
  }
  if (!isCurrent()) return { kind: "stale" };
  const canonicalRole = snapshotValue(canonicalRoleSnapshot);
  if (canonicalRole === null || canonicalRole === undefined) {
    return { kind: "canonical-membership-missing" };
  }
  if (canonicalRole !== role) {
    return { kind: "unrecognized-membership" };
  }

  let ownerSnapshot;
  try {
    ownerSnapshot = await readOwner();
  } catch {
    return { kind: "read-failed" };
  }
  if (!isCurrent()) return { kind: "stale" };
  const ownerUid = snapshotValue(ownerSnapshot);
  const ownerRoleMatches = typeof ownerUid === "string" && ownerUid.length > 0 &&
    (role === "owner"
    ? ownerUid === uid
    : ownerUid !== uid);
  if (!ownerRoleMatches) return { kind: "unrecognized-membership" };

  // Circle metadata is not requested until the Reader's active index and role
  // agree with the Circle's owner record.
  let nameSnapshot;
  try {
    nameSnapshot = await readName();
  } catch {
    return { kind: "read-failed" };
  }
  if (!isCurrent()) return { kind: "stale" };
  if (!snapshotExists(nameSnapshot)) return { kind: "missing-name" };

  return {
    kind: "verified",
    role,
    joinedAt: membership?.joinedAt,
    ownerUid,
    name: snapshotValue(nameSnapshot),
    memberCount: null,
  };
}

export function countVerifiedMembershipEntries(memberships) {
  if (!memberships || typeof memberships !== "object" || Array.isArray(memberships)) {
    return { complete: false, count: null };
  }
  const entries = Object.entries(memberships);
  if (entries.some(([circleId, entry]) =>
    !isVersionedCircleId(circleId) ||
    !entry ||
    typeof entry !== "object" ||
    Array.isArray(entry) ||
    entry.status !== "active" ||
    !["owner", "member"].includes(entry.role) ||
    Object.keys(entry).some(key =>
      !["role", "status", "joinedAt", "invitationId"].includes(key)
    ) ||
    (entry.joinedAt !== undefined &&
      (!Number.isFinite(entry.joinedAt) || entry.joinedAt < 0)) ||
    (entry.role === "owner" && entry.invitationId !== undefined) ||
    (entry.invitationId !== undefined &&
      (typeof entry.invitationId !== "string" ||
        !/^[A-Za-z0-9_-]{8,64}$/.test(entry.invitationId)))
  )) {
    return { complete: false, count: null };
  }
  return { complete: true, count: entries.length };
}

export function planStaleCircleCleanupPaths({
  uid,
  circleId,
  membershipIndex,
  pointerIds = [],
}) {
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
      !isVersionedCircleId(circleId) || !Array.isArray(pointerIds)) {
    throw new Error("The stale Circle cleanup target is invalid.");
  }

  const hasIndex = membershipIndex !== null && membershipIndex !== undefined;
  if (hasIndex && (membershipIndex.status !== "active" || membershipIndex.role !== "member")) {
    throw new Error("The existing membership index is not a verified stale member entry.");
  }

  const paths = new Set();
  if (hasIndex) {
    paths.add(`circleMembershipsV2/${uid}/${circleId}`);
    // Phase A explicitly permits deleting this Reader's own roster leaf as a
    // no-op when the canonical membership is already absent.
    paths.add(`readerCirclesV2/${circleId}/access/roster/${uid}`);
  }
  paths.add(`users/${uid}/clubs/${circleId}`);

  for (const pointerId of pointerIds) {
    if (typeof pointerId !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(pointerId)) {
      throw new Error("A stale Circle navigation pointer is invalid.");
    }
    paths.add(`users/${uid}/clubs/${pointerId}`);
  }

  return [...paths];
}

