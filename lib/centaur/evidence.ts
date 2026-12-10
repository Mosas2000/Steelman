import type { Backer, Direction, SourceMessage, Thesis } from "./contracts";

export function opposite(side: Direction): Direction {
  return side === "long" ? "short" : "long";
}

export function liveThesesOnSide(theses: readonly Thesis[], side: Direction): Thesis[] {
  return theses.filter((thesis) => thesis.kind === "standard" && thesis.side === side
    && (thesis.status === "active" || thesis.status === "emerging"))
    .sort((a, b) => b.importance - a.importance || a.id - b.id);
}

export function visibleVoices(backer: Backer, side: Direction) {
  if (!backer.counts || backer.muted) return [];
  return backer.reasons.filter((reason) => reason.side === side && reason.hasQualifyingRow && reason.end === null);
}

export function safeSourceUrl(message: SourceMessage): string | null {
  const { platform, preview } = message.source;
  if (!preview.url) return null;
  try {
    const url = new URL(preview.url);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^www\./, "");
    const isPost = platform === "X"
      ? ["x.com", "twitter.com"].includes(host) && /^\/(?:[A-Za-z0-9_]+|i\/web)\/status\/\d+\/?$/.test(url.pathname)
      : ["t.me", "telegram.me"].includes(host) && /^\/(?:s\/)?[A-Za-z0-9_]+\/\d+\/?$/.test(url.pathname);
    if (!isPost) return null;
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export function performanceWindow(now: Date) {
  // Whole UTC days keep the sample comparable across readers and cache keys.
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { start: new Date(end - 365 * 86_400_000).toISOString(), end: new Date(end - 1).toISOString() };
}
