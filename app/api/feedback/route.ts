import { parseDataMode } from "@/lib/data-mode";
import { createCentaurClient } from "@/lib/centaur/client";
import { databaseQuery } from "@/lib/steelman/db";
import { createFeedbackStore, deliverFeedback, getLiveFeedbackConfig, isSameOrigin, readFeedback, verifyFeedbackToken } from "@/lib/steelman/feedback";

export const runtime = "nodejs";

function reply(state: string, status = 200) {
  return Response.json({ state }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const mode = parseDataMode(process.env.CENTAUR_DATA_MODE);
  const settings = getLiveFeedbackConfig();
  if (mode === "live" && !settings) return reply("unavailable", 503);
  // Next can normalize a loopback request URL to localhost. Only the write-free fixture route uses Host.
  const url = new URL(request.url);
  const origin = settings?.origin ?? (process.env.STEELMAN_PUBLIC_ORIGIN?.trim() || `${url.protocol}//${request.headers.get("host") ?? url.host}`);
  if (!isSameOrigin(request, origin)) return reply("invalid", 403);
  const input = await readFeedback(request);
  if (!input) return reply("invalid", 400);
  if (!settings) return reply("fixture");

  const target = verifyFeedbackToken(input.token, settings.secret);
  if (!target) return reply("expired", 400);
  const client = createCentaurClient({ apiKey: settings.apiKey });
  const state = await deliverFeedback(createFeedbackStore(databaseQuery), client.sendFeedback, settings.secret, target, input);
  return reply(state, state === "limited" ? 429 : state === "unavailable" ? 503 : 200);
}
