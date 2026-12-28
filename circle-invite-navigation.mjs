const INVITE_HISTORY_KEY = "__spineSocietyCircleInviteV1";
const PRIOR_HISTORY_STATE_KEY = "__spineSocietyPriorHistoryState";

function historyStateWithInvite(historyState, inviteState) {
  const existing = historyState && typeof historyState === "object" &&
      !Array.isArray(historyState)
    ? { ...historyState }
    : historyState == null
      ? {}
      : { [PRIOR_HISTORY_STATE_KEY]: historyState };
  existing[INVITE_HISTORY_KEY] = inviteState;
  return existing;
}

function readInviteState(historyState) {
  const invite = historyState && typeof historyState === "object"
    ? historyState[INVITE_HISTORY_KEY]
    : null;
  return invite && typeof invite.rawValue === "string"
    ? invite
    : null;
}

function withoutClubParameter(href) {
  const url = new URL(href);
  url.searchParams.delete("club");
  return url.href;
}

export function resolveCircleInviteNavigation({ href, historyState }) {
  const url = new URL(href);
  const rawValue = url.searchParams.get("club");
  const storedInvite = readInviteState(historyState);

  if (rawValue) {
    if (storedInvite?.rawValue === rawValue &&
        ["dismissed", "consumed"].includes(storedInvite.status)) {
      return {
        kind: "none",
        href: withoutClubParameter(href),
        historyState,
        replace: true,
      };
    }

    return {
      kind: "invite",
      rawValue,
      href: withoutClubParameter(href),
      historyState: historyStateWithInvite(historyState, {
        rawValue,
        status: "pending",
      }),
      replace: true,
    };
  }

  if (storedInvite?.status === "pending") {
    return {
      kind: "invite",
      rawValue: storedInvite.rawValue,
      href: url.href,
      historyState,
      replace: false,
    };
  }

  return {
    kind: "none",
    href: url.href,
    historyState,
    replace: false,
  };
}

export function finishCircleInviteNavigation({
  href,
  historyState,
  rawValue,
  status,
}) {
  if (!["dismissed", "consumed"].includes(status)) {
    throw new TypeError("Circle invitation navigation must finish as dismissed or consumed.");
  }
  const storedInvite = readInviteState(historyState);
  if (!storedInvite || storedInvite.rawValue !== rawValue) {
    return { href: new URL(href).href, historyState, changed: false };
  }

  return {
    href: withoutClubParameter(href),
    historyState: historyStateWithInvite(historyState, {
      rawValue,
      status,
    }),
    changed: true,
  };
}
