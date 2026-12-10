import Link from "next/link";
import type { DataMode } from "@/lib/data-mode";

export function ModeBadge({ mode }: { mode: DataMode }) {
  return <span className={`mode-badge ${mode}`}>{mode === "fixture" ? "Fixture mode. Not market data." : "Centaur live mode"}</span>;
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="wordmark" aria-label="Steelman home">
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
            <path fill="currentColor" d="M2 6h18l-5 6H2zm8 12h18v6H5zm12-12h6L8 24H2z" />
          </svg>
          <span>STEELMAN<span className="brand-period">.</span></span>
        </Link>
        <nav aria-label="Main">
          <Link href="/#method" prefetch={false} className="method-link">Method</Link>
          <Link href="/" prefetch={false} className="quiet-button">New review <span aria-hidden="true">+</span></Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return <footer className="site-footer"><span>STEELMAN / READ THE OTHER SIDE.</span><span>For research only. Not a trading recommendation.</span></footer>;
}
