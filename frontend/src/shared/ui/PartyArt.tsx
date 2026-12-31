import type { CSSProperties } from "react";

import { GirlBody, GirlColours, GirlHead } from "./Girl";

const PAPER = ["#ff70b8", "#c7b6ff", "#8fdcff", "#ffd966", "#a5e065", "#ff8cc6"];
const HANDS = [58, 242];

/** The confetti: half of it from each hand, thrown twice; where a piece flies follows from its number, so every party
 * is the same one. */
const BITS = Array.from({ length: 56 }, (_, i) => {
  const right = i % 2;
  const spread = ((i * 37) % 28) / 27; // 0-1, scattered
  const height = ((i * 23) % 19) / 18;
  return {
    hand: HANDS[right],
    colour: PAPER[i % PAPER.length],
    round: i % 5 === 0,
    fly: {
      "--x": `${Math.round((right ? 1 : -1) * (spread * 150 - 88))}px`,
      "--y": `${-Math.round(20 + height * 78)}px`,
      "--turn": `${(right ? 1 : -1) * (240 + ((i * 53) % 360))}deg`,
      animationDelay: `${(i >= 28 ? 0.9 : 0.15) + ((i * 11) % 7) * 0.03}s`,
    } as CSSProperties,
  };
});

/** The girl of the analysis screen, arms up, throwing confetti: a goal reached (#231). The motion plays once; with
 * "reduce motion" the confetti hangs in the air. */
export function PartyArt() {
  return (
    <svg className="party-art" viewBox="-30 0 360 240" role="img" aria-label="The girl in headphones laughing and throwing confetti">
      <GirlColours />
      <circle cx="150" cy="128" r="112" fill="url(#aa-glow)" />
      <g className="party-art__girl">
        <GirlBody />
        <g fill="none" strokeLinecap="round">
          <path d="M116 192 C90 192 70 166 61 132" stroke="#ff8cc6" strokeWidth="21" />
          <path d="M184 192 C210 192 230 166 239 132" stroke="#ff8cc6" strokeWidth="21" />
          <path d="M53 131 l16 -4 M247 131 l-16 -4" stroke="#ffd1e8" strokeWidth="5" />
        </g>
        <circle cx="58" cy="116" r="9.5" fill="#ffe8de" />
        <circle cx="242" cy="116" r="9.5" fill="#ffe8de" />
        <path d="M150 184 l4.4 9 9.9 1.3 -7.2 6.9 1.8 9.8 -8.9 -4.8 -8.9 4.8 1.8 -9.8 -7.2 -6.9 9.9 -1.3z" fill="#fff7fb" />
        <GirlHead happy />
      </g>
      {BITS.map((b, i) => (
        <g key={i} transform={`translate(${b.hand} 108)`}>
          <g className="party-art__bit" style={b.fly}>
            {b.round ? <circle r="3.4" fill={b.colour} /> : <rect x="-3" y="-4.5" width="6" height="9" rx="1" fill={b.colour} />}
          </g>
        </g>
      ))}
    </svg>
  );
}
