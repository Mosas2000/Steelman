"use client";

import { useState } from "react";
import type { CaseCard, ThesisCard } from "@/lib/steelman/card";
import type { DataMode } from "@/lib/data-mode";
import { utcTime } from "@/lib/steelman/routes";
import { DecisionReceipt, type PinnedCondition } from "./decision-receipt";
import { ThesisFeedback } from "./thesis-feedback";

const metric = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function Backers({ thesis, mode }: { thesis: ThesisCard; mode: DataMode }) {
  const range = thesis.sample.kind === "known" ? thesis.sample.value : null;
  return <section className="subpanel" aria-labelledby="backers-heading" id="backers">
    <p className="eyebrow">Voices / Positions / Evidence</p>
    <h2 id="backers-heading">Who backs this case</h2>
    <p className="support-note">{thesis.backerCount} counting backers. Showing {thesis.backers.length} of {thesis.visibleBackerTotal} visible. A recorded view is not a position.</p>
    {thesis.sourcesUnavailable && <p className="support-note">Original-source lookup is temporarily unavailable.</p>}
    <ul className="backer-list">{thesis.backers.map((backer) => <li key={backer.id}>
      <div className="backer-line">
        <div><h3>{backer.name}</h3><p>{backer.holding ? `Tracked open ${backer.holding.direction}` : "No tracked open position shown"}</p></div>
        <div className="backer-stats">
          <strong>{backer.stats?.median != null ? `${backer.stats.median > 0 ? "+" : ""}${metric.format(backer.stats.median)}%` : "Not scored"}</strong>
          <span>{backer.stats ? `${backer.stats.scored}/${backer.stats.sampled} scored${backer.stats.scored > 0 && backer.stats.scored < 5 ? " / thin sample" : ""}` : "Sample unavailable"}</span>
        </div>
      </div>
      {backer.voice && <details className="evidence-voice">
        <summary>{mode === "fixture" ? `Read example evidence from ${backer.name}` : `Read recorded reason from ${backer.name}`}</summary>
        <p className="voice-text">{backer.voice.statement}</p>
        <div className="voice-meta">
          <time dateTime={backer.voice.writtenAt}>{utcTime(backer.voice.writtenAt)}</time>
          {backer.voice.truncated && <span>Centaur shortened this reason.</span>}
          {backer.voice.original ? <a href={backer.voice.original} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original {backer.voice.platform === "X" ? "X" : "Telegram"} post <span aria-hidden="true">&#8599;</span></a>
            : <span>{mode === "fixture" ? "Synthetic reason. No original post." : "Original post unavailable."}</span>}
        </div>
      </details>}
      {!backer.voice && <p className="support-note">No inspectable reason in the returned sample.</p>}
      {backer.reasonsReturned < backer.reasonsTotal && <p className="support-note">Reasons returned: {backer.reasonsReturned} of {backer.reasonsTotal}. Other reasons were not inspected.</p>}
    </li>)}</ul>
    <p className="support-note">{range?.startTime && range.endTime ? `Sample: ${range.startTime.slice(0, 10)} through ${range.endTime.slice(0, 10)} UTC, this asset and thesis direction. ` : ""}
      Median price move measured 7 days after recorded entry. Not realized P&amp;L.
    </p>
  </section>;
}

export function CaseReview({ card, mode, allowReceiptReferences, feedbackToken }: {
  card: CaseCard; mode: DataMode; allowReceiptReferences: boolean; feedbackToken: string | null;
}) {
  const [flipped, setFlipped] = useState(false);
  const [pinned, setPinned] = useState<PinnedCondition | null>(null);
  const evidence = card.evidence;
  const full = evidence.kind === "opposition" ? evidence : null;
  const active = flipped ? full?.debate?.sameSide ?? full?.opposition : full?.opposition;
  const primarySource = active?.backers.find((backer) => backer.voice?.original)?.voice;
  const { long, short, smartMoney, crowdFade } = card.positioning;
  const positionTimes = [...[long, short].flatMap((read) => read.kind === "known" ? [read.value.observedAt] : []),
    ...[smartMoney, crowdFade].flatMap((read) => read.kind === "known" ? [read.value.calculationAt] : [])];
  const evidenceAt = card.thesisReadAt ?? positionTimes.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

  return <div className="review-grid">
    <div className="review-stack">
      <article className="opposition">
        <div className="brief-top"><p className="eyebrow">01 / {flipped ? "Paired perspective" : "The case against you"}</p>
          {active && <span className={`side-badge ${active.side}`}>{active.side} case</span>}</div>
        {active ? <>
          <h2>{active.title}</h2><p className="statement">{active.statement}</p>
          <dl className="brief-facts"><div><dt>Category</dt><dd>{active.category}</dd></div>
            <div><dt>Horizon</dt><dd>{active.horizon ?? "Not recorded"}</dd></div>
            <div><dt>Importance</dt><dd>{metric.format(active.importance)}</dd></div>
          </dl>
          <p className="brief-note">{flipped ? "The paired claim in the same debate, not a new ranking."
            : `${mode === "fixture" ? "Highest-ranked opposing claim in this synthetic example." : "Highest-ranked eligible opposing claim returned by Centaur."} Importance measures support, not correctness.`}</p>
          {active.mustBeTrue && <p className="must-be-true"><strong>What must be true</strong><span>{active.mustBeTrue}</span></p>}
          {primarySource?.original ? <a className="source-cta" href={primarySource.original} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original {primarySource.platform === "X" ? "X" : "Telegram"} post <span aria-hidden="true">&#8599;</span></a>
            : !!active.backers.length && <a className="source-cta" href="#backers">{mode === "fixture" ? "See example evidence" : "See recorded reasons"} <span aria-hidden="true">&#8595;</span></a>}
        </> : <>
          <h2>{evidence.kind === "unavailable" ? "Thesis evidence unavailable." : "Positioning only."}</h2>
          <p className="statement">{evidence.kind === "no-generation" ? (mode === "fixture" ? "This fixture has no thesis generation for this asset." : "Centaur has not built theses for this asset.")
            : evidence.kind === "no-opposition" ? `${mode === "fixture" ? "No opposing thesis qualifies in this fixture." : "No live opposing thesis appeared in the returned results."}${evidence.bounded ? " The ranking is capped; lower-ranked coverage is unknown." : ""}`
              : evidence.kind === "unavailable" && evidence.reason === "rate-limited" ? "Centaur's request limit was reached. This does not mean there is no opposition."
                : "The source could not be verified for this read. This does not mean there is no opposition."}</p>
          <p className="brief-note">Open positioning, when available, is not a substitute for a recorded argument.</p>
        </>}
      </article>

      {full && <section className="crux" aria-labelledby="crux-heading">
        <p className="eyebrow" id="crux-heading">02 / The crux</p>
        {full.debate ? <>
          <h2>{full.debate.question}</h2>
          <div className="crux-actions"><button className="quiet-button" type="button" onClick={() => setFlipped(!flipped)} aria-pressed={flipped}>Flip perspective <span aria-hidden="true">&#8644;</span></button>
            <span className="support-note">Same debate. Your original trade is unchanged.</span></div>
        </> : <p>{full.unmatchedDebate ? "Centaur supplied a debate reference, but a live counterpart could not be verified." : "No paired debate is recorded for this thesis."}</p>}
      </section>}

      {active && <Backers thesis={active} mode={mode} />}

      {full && <section className="subpanel" aria-labelledby="conditions-heading">
        <p className="eyebrow">03 / Falsifiers</p>
        <h2 id="conditions-heading">What would change your mind?</h2>
        <div className="condition-grid">{([{
          role: "opposition", thesis: full.opposition, title: "Weakens the opposition",
        }, {
          role: "same-side", thesis: full.debate?.sameSide, title: "Weakens a case for your side",
        }] as const).map(({ role, thesis, title }) => <div className="condition" key={role}>
          <h3>{title}</h3>
          <p>{thesis?.wrongIf ?? "No condition recorded."}</p>
          {thesis?.wrongIf && <button type="button" className="pin-button" aria-label={`Pin the condition that ${role === "opposition" ? "weakens the opposition" : "weakens a case for your side"}`}
            aria-pressed={pinned?.role === role} onClick={() => setPinned(pinned?.role === role ? null : { role, thesisId: thesis.id })}>
            {pinned?.role === role ? "Pinned" : "Pin condition"}
          </button>}
        </div>)}</div>
        <p className="support-note">These conditions belong to recorded theses. They are not price alerts or trade stops.</p>
      </section>}
      {!flipped && feedbackToken && <ThesisFeedback token={feedbackToken} />}
    </div>
    <DecisionReceipt assetId={card.asset.id} symbol={card.asset.symbol} side={card.side} mode={mode}
      evidenceAt={evidenceAt} pinned={pinned} allowReferences={allowReceiptReferences} />
  </div>;
}
