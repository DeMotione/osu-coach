import { GirlBody, GirlColours, GirlHead } from "./Girl";

/**
 * The analysis screen's picture: a girl in cat-ear headphones sipping tea while hit circles come and go. Drawn for
 * osu! coach (not osu!'s own mascot); the motion stops with "reduce motion" (see .analysing-art in components.css).
 */
export function AnalysingArt() {
  return (
    <svg className="analysing-art" viewBox="0 0 320 240" role="img" aria-label="A girl in headphones relaxing with a cup of tea next to three hit circles">
      <GirlColours />
      <circle cx="160" cy="128" r="112" fill="url(#aa-glow)" />

      <g className="analysing-art__sparkles">
        <path d="M52 64 l3 9 9 3 -9 3 -3 9 -3 -9 -9 -3 9 -3z" fill="#ffd1e8" />
        <path d="M38 142 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="#c7b6ff" />
        <path d="M74 196 l2.5 7 7 2.5 -7 2.5 -2.5 7 -2.5 -7 -7 -2.5 7 -2.5z" fill="#8fdcff" />
      </g>
      <g className="analysing-art__note">
        <path d="M70 92 v-22 l16 -5 v20" fill="none" stroke="#ff8cc6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="66" cy="93" rx="5.5" ry="4.2" fill="#ff8cc6" />
        <ellipse cx="82" cy="86" rx="5.5" ry="4.2" fill="#ff8cc6" />
      </g>

      <g className="analysing-art__circles" fontFamily="Fredoka Variable, system-ui, sans-serif" fontWeight="800" fontSize="17" textAnchor="middle" fill="#fff">
        <circle className="analysing-art__approach" cx="262" cy="80" r="31" fill="none" stroke="#ff8cc6" strokeWidth="2.5" />
        <g className="analysing-art__circle"><circle cx="262" cy="80" r="18" fill="url(#aa-pink)" stroke="#fff" strokeWidth="3" /><text x="262" y="86">1</text></g>
        <g className="analysing-art__circle"><circle cx="288" cy="136" r="18" fill="url(#aa-violet)" stroke="#fff" strokeWidth="3" /><text x="288" y="142">2</text></g>
        <g className="analysing-art__circle"><circle cx="254" cy="190" r="18" fill="url(#aa-blue)" stroke="#fff" strokeWidth="3" /><text x="254" y="196">3</text></g>
      </g>

      <GirlBody />

      <GirlHead className="analysing-art__head" />

      <g className="analysing-art__steam" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" fill="none">
        <path d="M143 178 C139 172 147 168 143 162" />
        <path d="M151 176 C147 170 155 166 151 158" />
        <path d="M159 178 C155 172 163 168 159 162" />
      </g>
      <path d="M164 190 C176 190 176 206 164 206" fill="none" stroke="#f3cfe1" strokeWidth="4.5" />
      <rect x="134" y="182" width="32" height="30" rx="7" fill="#fff7fb" />
      <circle cx="150" cy="197" r="7" fill="none" stroke="#ff70b8" strokeWidth="3" />
      <ellipse cx="133" cy="203" rx="7.5" ry="6.5" fill="#ffe8de" />
      <ellipse cx="166" cy="208" rx="7" ry="6" fill="#ffe8de" />
    </svg>
  );
}
