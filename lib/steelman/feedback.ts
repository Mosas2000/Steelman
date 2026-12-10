import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CentaurError } from "../centaur/client";
import type { CentaurClient } from "../centaur/client";
import { assetId, id, feedbackCategory, feedbackRating } from "../centaur/contracts";
import type { DatabaseQuery } from "./db";

export const feedbackInput = z.strictObject({
  token: z.string().min(1).max(256), visitor: z.uuidv4(), rating: feedbackRating, category: feedbackCategory.optional(),
}).refine((input) => input.rating === "down" || input.category === undefined);

const tokenPayload = z.tuple([assetId, id, z.number().int().positive()]);
export type FeedbackTarget = { assetId: number; thesisId: number };
type State = "pending" | "recorded" | "rejected" | "unknown";
type Reservation = State | "reserved" | "limited";
export type FeedbackOutcome = Exclude<Reservation, "reserved"> | "unavailable";

function mac(secret: string, scope: string, value: string) {
  return createHmac("sha256", secret).update(`steelman:${scope}:v1:${value}`).digest();
}

export function issueFeedbackToken(target: FeedbackTarget, secret: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify([target.assetId, target.thesisId, now + 30 * 60_000])).toString("base64url");
  return `${payload}.${mac(secret, "feedback", payload).toString("base64url")}`;
}

export function verifyFeedbackToken(token: string, secret: string, now = Date.now()): FeedbackTarget | null {
  const match = /^([A-Za-z0-9_-]{1,128})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const signature = Buffer.from(match[2], "base64url");
  const expected = mac(secret, "feedback", match[1]);
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  try {
    const result = tokenPayload.safeParse(JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")));
    if (!result.success || result.data[2] <= now) return null;
    return { assetId: result.data[0], thesisId: result.data[1] };
  } catch { return null; }
}

export function getLiveFeedbackConfig(env: Record<string, string | undefined> = process.env) {
  if (env.CENTAUR_DATA_MODE !== "live" || env.CENTAUR_PUBLIC_DATA_APPROVED !== "true" || env.CENTAUR_FEEDBACK_ENABLED !== "true"
    || !env.STEELMAN_FEEDBACK_SECRET || env.STEELMAN_FEEDBACK_SECRET.length < 32 || !env.DATABASE_URL || !env.CENTAUR_API_KEY?.trim()) return null;
  try {
    const url = new URL(env.STEELMAN_PUBLIC_ORIGIN ?? "");
    const isLocal = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if ((!isLocal && url.protocol !== "https:") || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return { origin: url.origin, secret: env.STEELMAN_FEEDBACK_SECRET, apiKey: env.CENTAUR_API_KEY.trim() };
  } catch { return null; }
}

export function isSameOrigin(request: Request, origin: string) {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("origin") === origin && (!site || site === "same-origin");
}

export async function readFeedback(request: Request) {
  if (!request.headers.get("content-type")?.match(/^application\/json(?:\s*;|$)/i)
    || Number(request.headers.get("content-length")) > 1024) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 1024) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const input = feedbackInput.safeParse(JSON.parse(text + decoder.decode()));
    return input.success ? input.data : null;
  } catch { return null; }
}

async function consumeRateLimit(query: DatabaseQuery, bucket: string, limit: number, intervalSeconds: number) {
  const allowed = await query(`INSERT INTO steelman_rate_limits AS rate (bucket, requests, resets_at)
    VALUES ($1, 1, now() + $3::int * interval '1 second')
    ON CONFLICT (bucket) DO UPDATE SET
      requests = CASE WHEN rate.resets_at <= now() THEN 1 ELSE rate.requests + 1 END,
      resets_at = CASE WHEN rate.resets_at <= now() THEN EXCLUDED.resets_at ELSE rate.resets_at END
    WHERE rate.resets_at <= now() OR rate.requests < $2
    RETURNING requests`, [bucket, limit, intervalSeconds]);
  return allowed.length === 1;
}

export function createFeedbackStore(query: DatabaseQuery) {
  async function find(visitor: string, thesisId: number) {
    const [row] = await query<{ state: State }>("SELECT state FROM steelman_feedback WHERE visitor_hash = $1 AND thesis_id = $2", [visitor, thesisId]);
    return row?.state;
  }
  return {
    async reserve(visitor: string, thesisId: number): Promise<Reservation> {
      const seen = await find(visitor, thesisId);
      if (seen) return seen;
      if (!await consumeRateLimit(query, "feedback:global", 30, 60) || !await consumeRateLimit(query, `feedback:${visitor}`, 5, 600)) return "limited";
      const result = await query(`INSERT INTO steelman_feedback (visitor_hash, thesis_id) VALUES ($1, $2)
        ON CONFLICT (visitor_hash, thesis_id) DO NOTHING RETURNING state`, [visitor, thesisId]);
      return result.length === 1 ? "reserved" : await find(visitor, thesisId) ?? "pending";
    },
    async finish(visitor: string, thesisId: number, state: Exclude<State, "pending">) {
      const updated = await query("UPDATE steelman_feedback SET state = $3 WHERE visitor_hash = $1 AND thesis_id = $2 AND state = 'pending' RETURNING state", [visitor, thesisId, state]);
      if (updated.length !== 1) throw new Error("Feedback reservation missing");
    },
  };
}

export async function deliverFeedback(store: ReturnType<typeof createFeedbackStore>, send: CentaurClient["sendFeedback"],
  secret: string, target: FeedbackTarget, input: z.infer<typeof feedbackInput>): Promise<FeedbackOutcome> {
  const visitor = mac(secret, "visitor", input.visitor).toString("hex");
  const reservation = await store.reserve(visitor, target.thesisId).catch(() => "unavailable" as const);
  if (reservation !== "reserved") return reservation;

  let state: Exclude<State, "pending">;
  try {
    const result = await send({ thesisId: target.thesisId, rating: input.rating, ...(input.category ? { category: input.category } : {}) });
    state = result.recorded && result.thesisId === target.thesisId && result.assetId === target.assetId ? "recorded" : "unknown";
  } catch (error) {
    state = error instanceof CentaurError && error.status !== undefined && [400, 401, 403, 404, 422, 429].includes(error.status) ? "rejected" : "unknown";
  }
  // A failed finalization leaves the reservation in place; it must not cause a retry upstream.
  return await store.finish(visitor, target.thesisId, state).then(() => state, () => "unknown" as const);
}
