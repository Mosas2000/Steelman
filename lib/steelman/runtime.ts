import "server-only";
import { parseDataMode } from "../data-mode";
import { createCentaurClient } from "../centaur/client";
import { fixtureSource } from "./fixtures";
import type { CaseSource } from "./card";

export function getRuntime(): {
  mode: "fixture" | "live";
  source: CaseSource | null;
  blocked: string | null;
  allowReceiptReferences: boolean;
} {
  const mode = parseDataMode(process.env.CENTAUR_DATA_MODE);
  if (mode === "fixture") return { mode, source: fixtureSource, blocked: null, allowReceiptReferences: true };

  const apiKey = process.env.CENTAUR_API_KEY?.trim();
  const blocked = process.env.CENTAUR_PUBLIC_DATA_APPROVED !== "true"
    ? "Public display of live Centaur data is not enabled."
    : !apiKey ? "The server is missing a live Centaur credential." : null;
  return {
    mode,
    blocked,
    source: blocked || !apiKey ? null : createCentaurClient({ apiKey }),
    allowReceiptReferences: !blocked && process.env.CENTAUR_RECEIPT_REFERENCES_APPROVED === "true",
  };
}
