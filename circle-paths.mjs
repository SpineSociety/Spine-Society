const CIRCLE_ID_PATTERN = /^v2_[A-Za-z0-9_-]{1,124}$/;

/**
 * New circles live in an isolated namespace. Legacy `/clubs/{id}` paths are
 * deliberately left untouched and remain governed by the legacy deny policy.
 */
export function isVersionedCircleId(circleId) {
  return typeof circleId === "string" && CIRCLE_ID_PATTERN.test(circleId);
}

export async function resolveCircleIdAlias(circleId, readAlias) {
  if (isVersionedCircleId(circleId)) return circleId;
  if (typeof circleId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(circleId) ||
      typeof readAlias !== "function") return null;
  const alias = await readAlias(circleId);
  return isVersionedCircleId(alias) ? alias : null;
}

export function classifyCircleMembershipRead({exists = false, role = null, error = null}) {
  if (error) return "read-failed";
  if (!exists) return "not-member";
  if (role !== "owner" && role !== "member") return "unrecognized-membership";
  return "member";
}

export function isVerifiedV2CircleOwner({
  circleId, uid, emailVerified, ownerUid, membershipRole
}) {
  return isVersionedCircleId(circleId) &&
    typeof uid === "string" && uid.length > 0 &&
    emailVerified === true &&
    ownerUid === uid &&
    membershipRole === "owner";
}

export function routeCircleDatabasePath(path) {
  if (typeof path !== "string") return path;
  const parts = path.split("/");
  if (parts[0] !== "clubs" || !isVersionedCircleId(parts[1])) return path;
  parts[0] = "readerCirclesV2";
  return parts.join("/");
}
