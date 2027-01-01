/**
 * The girl in cat-ear headphones of the app's pictures (AnalysingArt: she drinks tea while you wait; PartyArt: she throws
 * confetti). Drawn for osu! coach (not osu!'s own mascot), on a 320 x 240 picture.
 */

/** The colours both pictures are painted with: goes first in the <svg>. */
export function GirlColours() {
  return (
    <defs>
      <radialGradient id="aa-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="#ff70b8" stopOpacity=".32" />
        <stop offset=".6" stopColor="#b8a3ff" stopOpacity=".16" />
        <stop offset="1" stopColor="#b8a3ff" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="aa-pink" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ff8cc6" /><stop offset="1" stopColor="#ff5aa5" /></linearGradient>
      <linearGradient id="aa-violet" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#c7b6ff" /><stop offset="1" stopColor="#9a80ff" /></linearGradient>
      <linearGradient id="aa-blue" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#8fdcff" /><stop offset="1" stopColor="#4fb8f0" /></linearGradient>
      <linearGradient id="aa-hair" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#7a58bd" /><stop offset="1" stopColor="#553a8c" /></linearGradient>
      <linearGradient id="aa-hoodie" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ffa3d2" /><stop offset="1" stopColor="#ff79b9" /></linearGradient>
    </defs>
  );
}

/** Her long hair and her hoodie, behind the head. */
export function GirlBody() {
  return (
    <>
      <path d="M98 128 C92 78 122 54 150 54 C178 54 208 78 202 128 C206 156 201 182 193 198 L107 198 C99 182 94 156 98 128 Z" fill="url(#aa-hair)" />
      <path d="M110 172 C110 160 124 154 150 154 C176 154 190 160 190 172 L197 216 C198 224 192 230 183 230 L117 230 C108 230 102 224 103 216 Z" fill="url(#aa-hoodie)" />
      <path d="M132 156 L150 172 L168 156" fill="none" stroke="#ffd1e8" strokeWidth="3" strokeLinejoin="round" />
    </>
  );
}

/** Her head, with closed, smiling eyes; ``happy``: laughing. */
export function GirlHead({ className, happy = false }: { className?: string; happy?: boolean }) {
  return (
    <g className={className}>
      <ellipse cx="150" cy="116" rx="44" ry="40" fill="#ffe8de" />
      <path d="M106 114 C102 84 122 64 150 64 C178 64 198 84 194 114 C188 102 181 94 172 91 L169 106 L159 88 L150 104 L141 88 L131 106 L128 91 C119 94 112 102 106 114 Z" fill="url(#aa-hair)" />
      <path d="M106 108 C99 132 103 152 113 164 C110 142 112 124 115 110 Z" fill="#6a49a6" />
      <path d="M194 108 C201 132 197 152 187 164 C190 142 188 124 185 110 Z" fill="#6a49a6" />
      <path d="M128 76 C136 70 146 68 154 69" fill="none" stroke="#9c7ee0" strokeWidth="3" strokeLinecap="round" opacity=".8" />
      <g fill="none" stroke="#3b2457" strokeWidth="3.2" strokeLinecap="round">
        <path d="M124 121 Q133 129 142 121" />
        <path d="M158 121 Q167 129 176 121" />
        <path d="M124 121 l-4 -3 M176 121 l4 -3" />
      </g>
      <ellipse cx="126" cy="134" rx="8.5" ry="4.5" fill="#ff8cc6" opacity=".55" />
      <ellipse cx="174" cy="134" rx="8.5" ry="4.5" fill="#ff8cc6" opacity=".55" />
      {happy ? (
        <path d="M139 135 Q150 139 161 135 Q159 149 150 149 Q141 149 139 135 Z" fill="#c4527f" stroke="#c4527f" strokeWidth="2" strokeLinejoin="round" />
      ) : (
        <path d="M143 137 Q146.5 141.5 150 138 Q153.5 141.5 157 137" fill="none" stroke="#c4527f" strokeWidth="2.2" strokeLinecap="round" />
      )}
      <path d="M112 66 L104 36 L134 56 Z" fill="#ff70b8" />
      <path d="M114 60 L110 45 L125 56 Z" fill="#ffd1e8" />
      <path d="M188 66 L196 36 L166 56 Z" fill="#ff70b8" />
      <path d="M186 60 L190 45 L175 56 Z" fill="#ffd1e8" />
      <path d="M97 114 C93 46 207 46 203 114" fill="none" stroke="#ff70b8" strokeWidth="9" strokeLinecap="round" />
      <rect x="86" y="98" width="22" height="36" rx="10" fill="#ff70b8" />
      <rect x="91" y="104" width="12" height="24" rx="6" fill="#ffd1e8" />
      <rect x="192" y="98" width="22" height="36" rx="10" fill="#ff70b8" />
      <rect x="197" y="104" width="12" height="24" rx="6" fill="#ffd1e8" />
    </g>
  );
}
