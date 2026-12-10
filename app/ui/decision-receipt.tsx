"use client";

import { useState, useSyncExternalStore } from "react";
import type { Direction } from "@/lib/centaur/contracts";
import type { DataMode } from "@/lib/data-mode";
import { utcTime } from "@/lib/steelman/routes";

const decisions = ["Keep", "Revise", "Pass"] as const;
type Decision = (typeof decisions)[number];
export type PinnedCondition = { role: "opposition" | "same-side"; thesisId: number };
type Receipt = { decision: Decision; note: string; savedAt: string; evidenceAt: string | null; pinned: PinnedCondition | null };
const receiptEvent = "steelman-receipt";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(receiptEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(receiptEvent, listener);
  };
}

function parseReceipt(raw: string | null): Receipt | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!decisions.includes(value?.decision) || typeof value.note !== "string" || value.note.length > 400
      || typeof value.savedAt !== "string" || !Number.isFinite(Date.parse(value.savedAt))
      || (value.evidenceAt !== null && (typeof value.evidenceAt !== "string" || !Number.isFinite(Date.parse(value.evidenceAt))))) return null;
    const pinned = value.pinned;
    return { decision: value.decision, note: value.note, savedAt: value.savedAt, evidenceAt: value.evidenceAt,
      pinned: (pinned?.role === "opposition" || pinned?.role === "same-side") && Number.isSafeInteger(pinned.thesisId) ? pinned : null };
  } catch {
    return null;
  }
}

export function DecisionReceipt({ assetId, symbol, side, mode, pinned, evidenceAt, allowReferences }: {
  assetId: number; symbol: string; side: Direction; mode: DataMode; pinned: PinnedCondition | null; evidenceAt: string | null; allowReferences: boolean;
}) {
  const key = `steelman:receipt:v1:${mode}:${assetId}:${side}`;
  const raw = useSyncExternalStore(subscribe, () => {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }, () => null);
  const saved = parseReceipt(raw);
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");

  function save(decision: Decision) {
    const receipt: Receipt = { decision, note: note.trim(), savedAt: new Date().toISOString(), evidenceAt, pinned: allowReferences ? pinned : null };
    try {
      window.localStorage.setItem(key, JSON.stringify(receipt));
      window.dispatchEvent(new Event(receiptEvent));
      setNotice("Saved on this device.");
    } catch { setNotice("Could not save. This browser may block local storage."); }
  }

  function forget() {
    try {
      window.localStorage.removeItem(key);
      window.dispatchEvent(new Event(receiptEvent));
      setNotice("Private receipt removed.");
    } catch { setNotice("Could not remove the local receipt."); }
  }

  return <aside className="receipt" aria-labelledby="receipt-heading">
    <p className="eyebrow">PRIVATE / THIS DEVICE</p>
    <h2 id="receipt-heading">Decision receipt</h2>
    <dl className="receipt-intent"><dt>Original intent</dt><dd>{side} {symbol}</dd></dl>
    <p className="support-note">{pinned ? `Pinned: ${pinned.role === "opposition" ? "what weakens the opposition" : "what weakens a case for your side"}.` : "Pin a condition to record what you want to check."}
      {pinned && !allowReferences ? " This pin is only kept for the current review." : ""}</p>
    <label className="field-label" htmlFor="private-note">Your reason <span>(optional)</span></label>
    <textarea id="private-note" placeholder="What would make you reconsider?" maxLength={400} rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
    <div className="decision-options">{decisions.map((decision) => <button type="button" className="quiet-button" key={decision} onClick={() => save(decision)}>{decision}</button>)}</div>
    <p className="support-note">Not sent to a server or included in share links.</p>
    {notice && <p className="receipt-notice" role="status">{notice}</p>}
    {saved && <div className="saved-receipt" aria-label="Saved private receipt">
      <p className="eyebrow">Past observation / {saved.decision}</p>
      <p>Saved <time dateTime={saved.savedAt}>{utcTime(saved.savedAt)}</time></p>
      {saved.evidenceAt ? <p>Evidence as of <time dateTime={saved.evidenceAt}>{utcTime(saved.evidenceAt)}</time></p> : <p>No verified evidence was available.</p>}
      {allowReferences && saved.pinned && <p>Saved pin: {saved.pinned.role === "opposition" ? "opposition" : "same-side"} thesis #{saved.pinned.thesisId}.</p>}
      {saved.note && <p className="saved-note">{saved.note}</p>}
      <button type="button" className="pin-button" onClick={forget}>Remove receipt</button>
    </div>}
  </aside>;
}
