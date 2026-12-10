"use client";

import { useState } from "react";

export function ShareLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  async function copy() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setLink(url);
    }
  }

  return <div className="share">
    <button className="quiet-button" type="button" onClick={copy}>Copy case link <span aria-hidden="true">&#8599;</span></button>
    {copied && <span className="share-notice" role="status">Link copied</span>}
    {link && <input className="share-input" aria-label="Public case URL" readOnly value={link} onFocus={(event) => event.target.select()} />}
  </div>;
}
