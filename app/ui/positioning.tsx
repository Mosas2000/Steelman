import type { CaseCard } from "@/lib/steelman/card";
import type { Observation } from "@/lib/steelman/read-cache";
import { utcTime } from "@/lib/steelman/routes";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export function Positioning({ card, observation }: { card: CaseCard; observation?: Observation }) {
  const { long, short, smartMoney, crowdFade } = card.positioning;
  const total = long.kind === "known" && short.kind === "known" ? long.value.count + short.value.count : null;
  return <section className="positioning subpanel" aria-labelledby="positioning-heading">
    <p className="eyebrow">04 / Positioning intelligence</p>
    <h2 id="positioning-heading">How crowded is it?</h2>
    {observation?.stale && <p className="stale-notice" role="status"><strong>Stale positioning.</strong> At least one refresh failed. Oldest included read: <time dateTime={observation.at}>{utcTime(observation.at)}</time>.</p>}
    <div className="positioning-grid">
      <div className="position-module">
        <h3>Eligible open positions</h3>
        <div className="position-counts">{([{ title: "Long", entry: long }, { title: "Short", entry: short }]).map(({ title, entry }) => <div key={title}>
          <p>{title} <strong>{entry.kind === "known" ? number.format(entry.value.count) : "Unavailable"}</strong></p>
          {entry.kind === "known" && <time dateTime={entry.value.observedAt}>{utcTime(entry.value.observedAt)}</time>}
        </div>)}</div>
        {total !== null && total > 0 && long.kind === "known" && <div className="position-bar" aria-hidden="true"><span style={{ width: `${long.value.count / total * 100}%` }} /></div>}
        <p className="support-note">Counts of positions Centaur can show, not unique traders or market-wide positioning.</p>
      </div>
      <div className="position-module">
        <h3>Smart Money vs Crowd</h3>
        {smartMoney.kind === "unavailable" ? <p>Ranking unavailable.</p> : <>
          {smartMoney.value.row ? <>
            <p><strong>{smartMoney.value.row.gap === null ? "Gap not available" : `${number.format(smartMoney.value.row.gap)} pp gap`}</strong></p>
            <p>Smart: {smartMoney.value.row.smart.direction} / n={smartMoney.value.row.smart.eligibleCount}<br />Crowd: {smartMoney.value.row.crowd.direction} / n={smartMoney.value.row.crowd.eligibleCount}</p>
          </> : <p>Not in the returned rankings.</p>}
          <time dateTime={smartMoney.value.calculationAt}>{utcTime(smartMoney.value.calculationAt)}</time>
        </>}
      </div>
      <div className="position-module">
        <h3>Crowd Fade</h3>
        {crowdFade.kind === "unavailable" ? <p>Ranking unavailable.</p> : <>
          {crowdFade.value.row ? <p><strong>{crowdFade.value.row.direction === card.side ? "Your side is flagged" : "The other side is flagged"}</strong><br />Crowded direction: {crowdFade.value.row.direction}.</p>
            : <p>Not in the returned rankings.</p>}
          <time dateTime={crowdFade.value.calculationAt}>{utcTime(crowdFade.value.calculationAt)}</time>
        </>}
      </div>
    </div>
    <p className="support-note">The rankings are capped. An absent asset is not a neutral or uncrowded signal. Each timestamp above belongs to its own source read.</p>
  </section>;
}
