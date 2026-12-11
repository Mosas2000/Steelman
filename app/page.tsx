import Link from "next/link";
import { redirect } from "next/navigation";
import { CentaurError } from "@/lib/centaur/client";
import type { Asset } from "@/lib/centaur/contracts";
import { casePath, readIntent } from "@/lib/steelman/routes";
import { getRuntime } from "@/lib/steelman/runtime";
import { CruxPlate } from "./ui/crux-plate";
import { ModeBadge } from "./ui/site";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { asset, side } = await searchParams;
  const intent = readIntent(typeof asset === "string" ? asset : "", typeof side === "string" ? side : undefined);
  const runtime = getRuntime();
  let matches: Asset[] = [];
  let hasMore = false;
  let message = runtime.blocked;
  if (intent.asset && runtime.source) {
    try {
      const result = await runtime.source.searchAssets(intent.asset);
      matches = result.results;
      hasMore = result.meta.hasMore;
      if (!matches.length) message = "No matching assets. Try the asset name or ticker.";
    } catch (error) {
      if (!(error instanceof CentaurError)) throw error;
      message = error.kind === "rate-limited" ? "Centaur's request limit was reached. Try again later."
        : "The asset directory is temporarily unavailable. No evidence was substituted.";
    }
    if (matches.length === 1 && !hasMore) redirect(casePath(matches[0].id, intent.side));
  }

  return (
    <main id="content" className="shell landing">
      <section className="desk" aria-label="Trade premortem">
        <div className="hero-copy">
          <div className="hero-meta"><p className="eyebrow ruled">The pre-trade desk</p><ModeBadge mode={runtime.mode} /></div>
          <h1>Read the<br />other <em>side.</em></h1>
          <p className="intro">Before you go long or short, read the strongest recorded case against your trade. Then decide what would change your mind.</p>
        </div>
        <section className="case-entry" aria-labelledby="entry-heading">
          <h2 className="visually-hidden" id="entry-heading">Pressure-test your side.</h2>
          <form action="/" method="get">
            <div className="entry-fields">
              <div>
                <label className="field-label" htmlFor="asset">Asset</label>
                <input id="asset" name="asset" type="search" defaultValue={intent.asset} placeholder="ETH or Bitcoin" aria-describedby="asset-hint" maxLength={64} autoComplete="off" spellCheck={false} required />
              </div>
              <fieldset className="directions">
                <legend className="field-label">Direction</legend>
                <div className="direction-options">
                  <label><input type="radio" name="side" value="long" defaultChecked={intent.side === "long"} /><span>Long <i aria-hidden="true">&#8599;</i></span></label>
                  <label><input type="radio" name="side" value="short" defaultChecked={intent.side === "short"} /><span>Short <i aria-hidden="true">&#8600;</i></span></label>
                </div>
              </fieldset>
            </div>
            <p className="field-hint" id="asset-hint">Ticker, asset name, or a trade like <span>short ETH</span></p>
            <button className="primary-button" type="submit" disabled={!runtime.source}>Open countercase <span aria-hidden="true">&#8594;</span></button>
          </form>
          {message && <p className="form-notice" role="status">{message}</p>}
          {!!matches.length && <div className="asset-matches">
            <p className="field-label">Choose the asset you meant</p>
            <ul>{matches.map((match) => {
              const matchedTicker = match.instruments.find(({ id }) => id === match.matchedInstrumentId)?.ticker;
              return <li key={match.id}><Link href={casePath(match.id, intent.side)} prefetch={false}>
                <strong>{match.symbol}</strong><span>{match.name}{matchedTicker ? ` / ${matchedTicker}` : ""}</span>
              </Link></li>;
            })}</ul>
            {hasMore && <p className="field-hint">More matches exist. Refine the name or ticker to narrow the list.</p>}
          </div>}
          {runtime.mode === "fixture" && !intent.asset && <div className="example-links">
            <Link href={casePath(900001, "long")} prefetch={false}>Try the ETH debate <span aria-hidden="true">&#8599;</span></Link>
            <Link href={casePath(900003, "long")} prefetch={false}>See a thin-data case <span aria-hidden="true">&#8599;</span></Link>
          </div>}
        </section>
        <CruxPlate introduce={!intent.asset && !runtime.blocked} />
      </section>
      <section id="method" className="method" aria-labelledby="method-heading">
        <div><p className="eyebrow">THE METHOD</p><h2 id="method-heading">Evidence, not a verdict.</h2></div>
        <div><h3>Read the opposition</h3><p>Centaur ranks claims by recorded support. Importance isn&apos;t probability or proof.</p></div>
        <div><h3>Check the source</h3><p>A trader can voice a view without holding it. Steelman keeps the two separate.</p></div>
        <div><h3>Decide for yourself</h3><p>Save what you&apos;d reconsider, privately. Share the case, not your decision.</p></div>
      </section>
    </main>
  );
}
