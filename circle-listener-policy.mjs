const OPTIONAL_CIRCLE_READS = new Set([
  "society-room-next-read",
  "society-room-bookmarks",
  "society-room-nominations",
  "society-room-votes",
  "society-room-selections",
  "society-room-next-shared",
  "society-room-books-read",
  "society-room-finished-ratings",
  "society-room-discussion",
  "society-room-featured-volume",
  "society-room-annual-goal",
  "society-room-meetings",
  "society-archive-notes",
  "society-archive-discussions",
  "society-archive-ratings",
]);

export function isOptionalCircleListener(key) {
  return OPTIONAL_CIRCLE_READS.has(key);
}

export function markOptionalCircleListenerUnavailable({
  key,
  state,
  circleId,
  onUnavailable,
}) {
  if (!isOptionalCircleListener(key)) return false;
  if (state?.clubId === circleId) {
    state.annualGoalStatus = "unavailable";
    onUnavailable?.();
  }
  return true;
}
