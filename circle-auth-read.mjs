import { isFriendshipPermissionDenied } from "./friendship-session.mjs";

export async function readCircleWithVerifiedTokenRefresh({
  user, isCurrentUser, read, refreshAuth
}) {
  try {
    return await read();
  } catch (error) {
    if (!isFriendshipPermissionDenied(error) ||
        typeof user?.uid !== "string" ||
        !isCurrentUser(user.uid)) {
      throw error;
    }

    const refreshed = await refreshAuth(user);
    if (refreshed !== true || !isCurrentUser(user.uid)) throw error;
    return read();
  }
}
