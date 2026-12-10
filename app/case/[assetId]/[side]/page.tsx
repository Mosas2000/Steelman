import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CentaurError } from "@/lib/centaur/client";
import { assetId as assetIdSchema, direction } from "@/lib/centaur/contracts";
import { opposite } from "@/lib/centaur/evidence";
import { composeCase } from "@/lib/steelman/card";
import { getLiveFeedbackConfig, issueFeedbackToken } from "@/lib/steelman/feedback";
import { casePath, utcTime } from "@/lib/steelman/routes";
import { getRuntime } from "@/lib/steelman/runtime";
import { ModeBadge } from "@/app/ui/site";
import { ShareLink } from "@/app/ui/share-link";
import { CaseReview } from "@/app/ui/case-review";
import { Positioning } from "@/app/ui/positioning";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ assetId: string; side: string }> }) {
  const input = await params;
  const id = assetIdSchema.safeParse(Number(input.assetId));
  const directionResult = direction.safeParse(input.side);
  if (!/^\d+$/.test(input.assetId) || !id.success || !directionResult.success) notFound();
  const side = directionResult.data;
  if (input.assetId !== String(id.data)) redirect(casePath(id.data, side));
  const runtime = getRuntime();

  let asset = null;
  let problem = runtime.blocked;
  if (runtime.source) {
    try {
      const { results } = await runtime.source.getAssets([id.data]);
      asset = results.find((result) => result.id === id.data) ?? null;
    } catch (error) {
      if (!(error instanceof CentaurError)) throw error;
      problem = error.kind === "rate-limited" ? "Centaur's request limit was reached. Try again later."
        : "Could not verify this asset with Centaur. No evidence was substituted.";
    }
    if (!problem && !asset) notFound();
  }

  if (!asset || !runtime.source) return <main id="content" className="shell case-shell">
    <ModeBadge mode={runtime.mode} />
    <h1 className="status-title">Case unavailable.</h1>
    <p className="intro">{problem}</p>
    <Link href="/" className="quiet-button">Back to the desk</Link>
  </main>;

  const result = await composeCase(runtime.source, asset, side);
  const { thesis, positioning } = runtime.observations;
  const card = { ...result, thesisReadAt: result.thesisReadAt ? thesis?.at ?? result.thesisReadAt : null };
  const canonicalPath = casePath(asset.id, side);
  const feedback = getLiveFeedbackConfig();
  const feedbackToken = card.evidence.kind !== "opposition" || thesis?.stale ? null : runtime.mode === "fixture" ? "fixture"
    : feedback ? issueFeedbackToken({ assetId: asset.id, thesisId: card.evidence.opposition.id }, feedback.secret) : null;
  return <main id="content" className="shell case-shell">
    <header className="folio">
      <div className="folio-copy">
        <p className="eyebrow ruled">CASE FILE / {asset.resolvedAssetClass}</p>
        <h1>{asset.symbol} <span className={`side-badge ${side}`}>{side}</span></h1>
        <div className="folio-meta"><span>{asset.name}</span><ModeBadge mode={runtime.mode} /></div>
      </div>
      <div className="case-actions">
        <Link className="quiet-button" href={casePath(asset.id, opposite(side))} prefetch={false}>Review {opposite(side)} instead <span aria-hidden="true">&#8644;</span></Link>
        <ShareLink path={canonicalPath} />
      </div>
    </header>
    {thesis?.stale && <p className="stale-notice" role="status"><strong>Stale thesis evidence.</strong> The refresh failed. Oldest included read: <time dateTime={thesis.at}>{utcTime(thesis.at)}</time>.</p>}
    <CaseReview key={canonicalPath} card={card} mode={runtime.mode} allowReceiptReferences={runtime.allowReceiptReferences} feedbackToken={feedbackToken} />
    <Positioning card={card} observation={positioning} />
    <footer className="case-footer">
      <span>{card.generation?.asOfDay ? `Thesis generation: ${card.generation.asOfDay} UTC` : "Thesis generation not available"}{card.generation?.dirty ? " / update pending" : ""}</span>
      {card.thesisReadAt && <span>Thesis checked <time dateTime={card.thesisReadAt}>{utcTime(card.thesisReadAt)}</time></span>}
    </footer>
  </main>;
}
