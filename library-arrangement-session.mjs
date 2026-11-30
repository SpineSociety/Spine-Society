import {
  validateArrangement,
} from "./library-arrangement-model.mjs";
import { serializeArrangementV2 } from "./library-arrangement-v2.mjs";

const clone = value => structuredClone(value);

export function createLibraryArrangementSession({ getAuthUid, subscribe, onSnapshot, onReset, onError }) {
  let current = null;
  let subscription = null;
  let saved = null;
  let generation = 0;

  const isCurrent = session => session !== null &&
    current === session && getAuthUid() === session.uid;

  function disconnect() {
    const previous = subscription;
    subscription = null;
    previous?.unsubscribe?.();
  }

  function end() {
    generation += 1;
    current = null;
    saved = null;
    disconnect();
    onReset?.();
  }

  function begin(uid) {
    end();
    if (typeof uid !== "string" || !uid) return null;
    current = Object.freeze({ uid, generation });
    return current;
  }

  function listen(session) {
    if (!isCurrent(session)) return;
    disconnect();
    const handle = { unsubscribe: null };
    subscription = handle;
    const valid = () => isCurrent(session) && subscription === handle;
    handle.unsubscribe = subscribe(session.uid, snapshot => {
      if (!valid()) return;
      saved = snapshot.val() || { v2: null, v1: null };
      onSnapshot?.(saved, session);
    }, error => {
      if (!valid()) return;
      saved = null;
      disconnect();
      onError?.(error, session);
    });
    if (!valid()) handle.unsubscribe?.();
  }

  async function save(session, scene, transact) {
    if (!isCurrent(session)) throw new Error("Arrangement not saved: the signed-in reader changed.");
    const validation = validateArrangement(scene);
    if (!validation.ok) throw new Error(`Arrangement not saved: ${validation.reason}`);
    const currentV2 = saved?.v2 || null;
    const currentV1 = saved?.v1 || null;
    if (scene.recoveringLegacy && (currentV2 ||
        JSON.stringify(currentV1) !== scene.recoverySource)) {
      throw new Error("Recovery not saved: the source changed or a V2 copy already exists. Both saved layouts were left unchanged.");
    }
    const currentRevision = Number(currentV2?.revision ?? currentV1?.revision) || 0;
    if (scene.revision !== currentRevision) {
      throw new Error("Arrangement not saved: another device changed this bookshelf. Reload and try again.");
    }
    const candidate = serializeArrangementV2(
      scene,
      Number(currentV1?.revision) || 0,
    );
    const expectedV2Revision = Number(currentV2?.revision) || 0;
    if (Object.keys(candidate.positions).length > 300) {
      throw new Error("Arrangement not saved: this bookshelf exceeds the supported 300-book arrangement limit.");
    }
    const expectedGeneration = generation;
    const result = await transact(session.uid, existing => {
      if (!isCurrent(session) || generation !== expectedGeneration) return undefined;
      if (scene.recoveringLegacy && existing !== null && existing !== undefined) return undefined;
      const remoteRevision = Number(existing?.revision) || 0;
      if (remoteRevision !== expectedV2Revision) return undefined;
      return { ...candidate, revision: Math.max(remoteRevision, currentRevision) + 1 };
    }, { applyLocally: false });
    if (!isCurrent(session) || generation !== expectedGeneration) {
      throw new Error("Arrangement not saved: the signed-in reader changed during the save.");
    }
    if (!result?.committed) {
      throw new Error("Arrangement not saved: the saved bookshelf changed elsewhere. Reload and try again.");
    }
    saved = {
      v2: result.snapshot?.val?.() || { ...candidate, revision: Math.max(expectedV2Revision, currentRevision) + 1 },
      v1: currentV1,
    };
    onSnapshot?.(saved, session);
    return clone(saved);
  }

  return {
    begin,
    end,
    listen,
    isCurrent,
    save,
    get current() { return current; },
    get saved() { return saved ? clone(saved) : null; },
  };
}
