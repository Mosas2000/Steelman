"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import styles from "./crux-plate.module.css";

const blades = 15;

export function CruxPlate({ introduce }: { introduce: boolean }) {
  const aperture = useRef<HTMLSpanElement>(null);
  const control = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const artwork = aperture.current;
    const toggle = control.current;
    const desk = toggle?.closest("figure")?.parentElement;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!introduce || !artwork || !desk || !toggle || toggle.checked || motion.matches || document.hidden
      || desk.contains(document.activeElement) || !("IntersectionObserver" in window)) return;

    let timer: number | undefined;
    const events = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (events.signal.aborted) return;
      window.clearTimeout(timer);
      if (entry?.intersectionRatio >= .55) timer = window.setTimeout(() => {
        if (!motion.matches && !document.hidden) toggle.checked = true;
        stop();
      }, 750);
    }, { threshold: .55 });

    // Give the first move to anyone already using the form or turning the plate by hand.
    function stop() {
      window.clearTimeout(timer);
      observer.disconnect();
      events.abort();
    }
    desk.addEventListener("focusin", stop, { signal: events.signal });
    desk.addEventListener("pointerdown", stop, { signal: events.signal });
    motion.addEventListener("change", stop, { signal: events.signal });
    document.addEventListener("visibilitychange", stop, { signal: events.signal });
    observer.observe(artwork);
    return stop;
  }, [introduce]);

  return <figure className={styles.instrument} aria-labelledby="plate-title" style={{ "--blades": blades } as CSSProperties}>
    <figcaption className={styles.nameplate}>
      <span className={styles.index}>Fig. 01</span><span id="plate-title" className={styles.title}>The crux plate</span>
      <span className={styles.study}>Optical study</span>
    </figcaption>
    <input ref={control} type="checkbox" id="plate-toggle" className={styles.toggle} aria-controls="plate-reading" aria-labelledby="plate-handle" />
    <label htmlFor="plate-toggle" className={styles.housing} aria-hidden="true">
      <span ref={aperture} className={styles.aperture}>
        {Array.from({ length: blades }, (_, i) => <span key={i} className={styles.blade}
          style={{ "--i": i, "--cut": `${100 * i / (blades - 1)}%` } as CSSProperties}>
          <span className={`${styles.face} ${styles.front}`} /><span className={`${styles.face} ${styles.back}`} />
        </span>)}
      </span>
      <span className={styles.scale}><span>0&deg;</span><i /><span>180&deg;</span></span>
    </label>
    <div className={styles.legend}>
      <div id="plate-reading" className={styles.reading}>
        <div className={styles.intent}><span>Face A / Your thesis</span><p>Why might it work?</p></div>
        <div className={styles.countercase}><span>Face B / Countercase</span><p>What would prove it wrong?</p></div>
      </div>
      <label id="plate-handle" htmlFor="plate-toggle" className={styles.handle}>
        <svg width="24" height="20" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <path d="M3 10c0-3 4-5 9-5s9 2 9 5-4 5-9 5H8m2-3-3 3 3 3M12 2v8" />
        </svg>
        Turn the plate<span className="visually-hidden"> to show the countercase</span>
      </label>
    </div>
  </figure>;
}
