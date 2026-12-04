/**
 * claim.js - "only one of us does this": a reservation for work that must not
 * happen twice, such as raising a root-cause ticket (a double click) or posting
 * the "same problem?" question (an event Forge delivers twice).
 *
 * HOW: read the key; if someone holds it, stop. Otherwise write our own random
 * token there, read it back, and go ahead only if the token we read is ours.
 * When two calls race, the one whose token survives wins; the other sees a
 * different token and stops.
 *
 * Honest limit: the installed @forge/kvs (1.0.5) has no "write only if the key
 * does not exist" for plain keys, so this narrows the race to the few
 * milliseconds between one call's first read and its write; it cannot make it
 * zero. @forge/kvs 2.x offers keyPolicy FAIL_IF_EXISTS
 * (https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/),
 * which would make it exact; that is a major upgrade, not done here.
 *
 * Plain JavaScript with no Forge imports: the store is passed in, so the
 * races can be tested with a fake store.
 */

/**
 * @param {{get: Function, set: Function}} store - kvs, or a test double
 * @param {string} key
 * @param {object} value - what to store while we hold the key
 * @param {object} opts
 * @param {string} opts.token - a fresh random id for this call
 * @param {(existing: object) => boolean} [opts.canTake] - may we take over an
 *   existing record (for example a reservation left behind by a crash)?
 * @returns {Promise<{ok: true} | {ok: false, existing: object|null}>}
 */
export async function claimKey(store, key, value, { token, canTake = () => false }) {
  const existing = await store.get(key);
  if (existing && !canTake(existing)) return { ok: false, existing };
  await store.set(key, { ...value, claimToken: token });
  const after = await store.get(key);
  return after?.claimToken === token ? { ok: true } : { ok: false, existing: after ?? null };
}

// A root-cause reservation older than this was left by a call that crashed
// between reserving and saving; the next press may take it over.
export const PENDING_STALE_MS = 2 * 60 * 1000;

/** May a new press take over this root-cause record? Only a stale 'pending' one. */
export const rootCauseTakeover = (now) => (existing) =>
  existing?.state === 'pending' && now - Date.parse(existing.pendingAt ?? '') > PENDING_STALE_MS;
