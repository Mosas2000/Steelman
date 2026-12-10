import { CentaurError } from "../centaur/client";
import type { DatabaseQuery } from "./db";

type CacheEntry = { payload: string; checkedAt: number; freshUntil: number; retainUntil: number };
export type CacheStore = {
  read(key: string, now: number): Promise<CacheEntry | null>;
  write(key: string, entry: CacheEntry): Promise<void>;
  remove(key: string): Promise<void>;
};
export type ReadPolicy<T> = { freshMs: number; staleMs: number; schema: { parse(value: unknown): T } };
export type Observation = { at: string; stale: boolean };
type Result<T> = { value: T; observation: Observation };

export async function pruneCache(query: DatabaseQuery, now = Date.now()) {
  await query(`DELETE FROM steelman_read_cache WHERE retain_until <= $1 OR cache_key IN (
    SELECT cache_key FROM steelman_read_cache ORDER BY checked_at DESC, cache_key OFFSET 600
  )`, [now]);
}

export function createPostgresCache(query: DatabaseQuery): CacheStore {
  return {
    async read(key, now) {
      const [entry] = await query<CacheEntry>(`SELECT payload::text AS payload, checked_at::float8 AS "checkedAt",
        fresh_until::float8 AS "freshUntil", retain_until::float8 AS "retainUntil"
        FROM steelman_read_cache WHERE cache_key = $1 AND retain_until > $2`, [key, now]);
      return entry ?? null;
    },
    async write(key, entry) {
      await query(`INSERT INTO steelman_read_cache AS prior (cache_key, payload, checked_at, fresh_until, retain_until)
        VALUES ($1, $2::jsonb, $3, $4, $5) ON CONFLICT (cache_key) DO UPDATE SET
        payload = EXCLUDED.payload, checked_at = EXCLUDED.checked_at, fresh_until = EXCLUDED.fresh_until, retain_until = EXCLUDED.retain_until
        WHERE prior.checked_at <= EXCLUDED.checked_at`, [key, entry.payload, entry.checkedAt, entry.freshUntil, entry.retainUntil]);
      await pruneCache(query, entry.checkedAt);
    },
    async remove(key) { await query("DELETE FROM steelman_read_cache WHERE cache_key = $1", [key]); },
  };
}

export function createReadCoordinator({ store, now = Date.now, onFailure = () => {} }: {
  store?: CacheStore; now?: () => number; onFailure?: (error: CentaurError) => void;
} = {}) {
  const pending = new Map<string, Promise<Result<unknown>>>();
  let backoffUntil = 0;

  async function load<T>(key: string, fetchValue: () => Promise<T>, policy?: ReadPolicy<T>): Promise<Result<T>> {
    const cached = policy ? await store?.read(key, now()).catch(() => null) : null;
    function fromCache(stale: boolean): Result<T> | null {
      if (!cached || !policy || cached.retainUntil <= now()) return null;
      try {
        return { value: policy.schema.parse(JSON.parse(cached.payload)), observation: { at: new Date(cached.checkedAt).toISOString(), stale } };
      } catch { return null; }
    }

    const fresh = cached && cached.freshUntil > now() ? fromCache(false) : null;
    if (fresh) return fresh;
    if (now() < backoffUntil) {
      const stale = fromCache(true);
      if (stale) return stale;
      throw new CentaurError("rate-limited", 429, "LOCAL_BACKOFF", undefined, Math.ceil((backoffUntil - now()) / 1000));
    }

    let value: T;
    try {
      value = await fetchValue();
    } catch (error) {
      if (error instanceof CentaurError) {
        onFailure(error);
        if (error.kind === "rate-limited") backoffUntil = Math.max(backoffUntil, now() + Math.max(1, error.retryAfterSeconds ?? 30) * 1000);
        if (cached && (error.kind === "access" || error.kind === "not-found")) await store?.remove(key);
        const transient = error.kind === "unavailable" && (error.status === undefined || error.status >= 500)
          && error.code !== "AUTHENTICATION_UNAVAILABLE";
        if (error.kind === "rate-limited" || transient) {
          const stale = fromCache(true);
          if (stale) return stale;
        }
      }
      throw error;
    }

    const checkedAt = now();
    if (store && policy) {
      const payload = JSON.stringify(policy.schema.parse(value));
      if (Buffer.byteLength(payload) <= 128 * 1024) {
        const freshUntil = checkedAt + policy.freshMs;
        await store.write(key, { payload, checkedAt, freshUntil, retainUntil: freshUntil + policy.staleMs }).catch(() => undefined);
      }
    }
    return { value, observation: { at: new Date(checkedAt).toISOString(), stale: false } };
  }

  return function coalesce<T>(key: string, fetchValue: () => Promise<T>, policy?: ReadPolicy<T>): Promise<Result<T>> {
    const inFlight = pending.get(key);
    if (inFlight) return inFlight as Promise<Result<T>>;
    if (pending.size >= 32) return Promise.reject(new CentaurError("rate-limited", 429, "CONCURRENCY_LIMIT"));
    const result = load(key, fetchValue, policy).finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  };
}
