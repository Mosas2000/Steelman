import { parseDataMode } from "@/lib/data-mode";

export const dynamic = "force-dynamic";

export default function Home() {
  const mode = parseDataMode(process.env.CENTAUR_DATA_MODE);

  return (
    <main className="shell">
      <p className="eyebrow">Steelman / Trade premortem</p>
      <h1>Read the other side.</h1>
      <p className="intro">The strongest recorded case against a trade you&apos;re considering.</p>
      <p className="eyebrow">{mode === "fixture" ? "Fixture mode. Not market data." : "Live data mode."}</p>
    </main>
  );
}
