"use client";

import { useRef, useState } from "react";
import type { feedbackCategory } from "@/lib/centaur/contracts";
import type { z } from "zod";

type Category = z.infer<typeof feedbackCategory>;
const categories: Record<Category, string> = {
  wrong_side: "Wrong side", wrong_merge: "Different claims merged", off_topic: "Off topic", stale: "Out of date", other: "Other record issue",
};
const outcomes: Record<string, string> = {
  recorded: "Centaur recorded your feedback.",
  fixture: "Fixture feedback only. Nothing was sent to Centaur.",
  pending: "This submission is already pending. No second vote was sent.",
  rejected: "Centaur did not accept the feedback. No retry was sent.",
  unknown: "Could not confirm receipt. No retry was sent.",
  expired: "This feedback link expired. Reload the case to see the current thesis.",
  limited: "Feedback limit reached. No vote was sent.",
  unavailable: "Feedback is unavailable. No vote was sent by this request.",
  invalid: "The server declined this feedback request.",
};

export function ThesisFeedback({ token }: { token: string }) {
  const [report, setReport] = useState(false);
  const [category, setCategory] = useState<Category>("other");
  const [status, setStatus] = useState<string | null>(null);
  const sent = useRef(false);

  async function submit(rating: "up" | "down") {
    if (sent.current) return;
    sent.current = true;
    setStatus("Sending feedback...");
    try {
      const key = "steelman:feedback-visitor:v1";
      let visitor = window.localStorage.getItem(key);
      if (!visitor || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitor)) {
        visitor = crypto.randomUUID();
        window.localStorage.setItem(key, visitor);
      }
      const response = await fetch("/api/feedback", { method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, visitor, rating, ...(rating === "down" ? { category } : {}) }),
      });
      const body: unknown = await response.json();
      const state = body && typeof body === "object" && "state" in body ? body.state : null;
      setStatus(typeof state === "string" && Object.hasOwn(outcomes, state) ? outcomes[state] : outcomes.unknown);
    } catch { setStatus(outcomes.unknown); }
  }

  return <section className="feedback subpanel" aria-labelledby="feedback-heading">
    <p className="eyebrow">Data quality / Optional</p>
    <h2 id="feedback-heading">How useful is this record?</h2>
    <p className="support-note">Report an issue with the thesis record, not a disagreement about the trade.</p>
    <div className="feedback-actions">
      <button type="button" className="quiet-button" disabled={status !== null} onClick={() => void submit("up")}>Useful</button>
      <button type="button" className="quiet-button" disabled={status !== null} aria-expanded={report} onClick={() => setReport(!report)}>Report issue</button>
    </div>
    {report && status === null && <div className="feedback-actions">
      <label className="field-label" htmlFor="feedback-category">Issue</label>
      <select id="feedback-category" value={category} onChange={(event) => setCategory(event.target.value as Category)}>
        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button type="button" className="quiet-button" onClick={() => void submit("down")}>Send report</button>
    </div>}
    {status && <p className="receipt-notice" role="status">{status}</p>}
  </section>;
}
