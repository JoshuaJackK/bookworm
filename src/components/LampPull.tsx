"use client";

import { useRef } from "react";
import { useLanguage } from "@/lib/client/i18n";

export default function LampPull({ lit, onToggle }: { lit: boolean; onToggle: () => void }) {
  const { tr } = useLanguage();
  const start = useRef<number | null>(null);
  const label = tr(lit ? "Выключить лампу" : "Включить лампу");

  return (
    <button
      className="lamp-pull"
      aria-label={label}
      title={label}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = e.clientY;
        e.currentTarget.dataset.pulling = "true";
      }}
      onPointerMove={e => {
        if (start.current === null || !e.isPrimary) return;
        const distance = Math.max(0, e.clientY - start.current);
        e.currentTarget.style.setProperty("--pull", Math.min(24, distance * .65) + "px");
      }}
      onLostPointerCapture={e => {
        start.current = null;
        delete e.currentTarget.dataset.pulling;
        e.currentTarget.style.removeProperty("--pull");
      }}
      onClick={onToggle}
    >
      <span aria-hidden="true">
        <svg viewBox="0 0 24 150">
          <defs>
            <radialGradient id="bead" cx=".32" cy=".2" r=".82">
              <stop stopColor="#fff6c4" />
              <stop offset=".34" stopColor="#e8b555" />
              <stop offset=".78" stopColor="#6d340b" />
              <stop offset="1" stopColor="#c39346" />
            </radialGradient>
            <linearGradient id="brass">
              <stop stopColor="#592707" />
              <stop offset=".22" stopColor="#da9645" />
              <stop offset=".36" stopColor="#fff3b7" />
              <stop offset=".55" stopColor="#cb8438" />
              <stop offset=".82" stopColor="#552109" />
              <stop offset="1" stopColor="#dfad5f" />
            </linearGradient>
            <pattern id="links" width="6" height="5" patternUnits="userSpaceOnUse" x="9">
              <path d="M3 0v5" stroke="#b38549" strokeWidth="1.3" />
              <circle cx="3" cy="2.5" r="2.1" fill="url(#bead)" />
            </pattern>
          </defs>
          <path fill="url(#links)" d="M9 -100h6v217H9z" />
          <g fill="url(#brass)" stroke="#492206" strokeWidth=".65">
            <path d="M9 115h6v7c0 8 6 10 6 15a9 9 0 0 1-18 0c0-5 6-7 6-15z" />
            <rect x="6" y="118" width="12" height="4" rx="2" />
            <rect x="2" y="135" width="20" height="3" rx="1.5" />
            <circle cx="12" cy="146" r="3" fill="url(#bead)" />
          </g>
        </svg>
      </span>
    </button>
  );
}
