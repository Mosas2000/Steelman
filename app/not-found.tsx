import Link from "next/link";

export default function NotFound() {
  return <main id="content" className="shell case-shell">
    <p className="eyebrow">Case not found</p>
    <h1>This case isn&apos;t available.</h1>
    <p className="intro">Search for an asset to open a current case.</p>
    <Link href="/" className="quiet-button">New review <span aria-hidden="true">&#8594;</span></Link>
  </main>;
}
