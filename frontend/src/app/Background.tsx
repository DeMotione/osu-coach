import { useEffect, useRef } from "react";

/**
 * The app's background: three layers of triangles that drift slowly and follow the mouse, the front one the most, and a
 * soft pink light between them. Decoration only: hidden from screen readers, never takes a click, still with "reduce
 * motion". It sits once in the layout, behind every page, so changing the page never restarts it.
 *
 * The mouse only sets two numbers, --mx and --my (-0.5 to 0.5: left/top to right/bottom of the window); background.css
 * turns them into each layer's distance. No React state: moving the mouse renders nothing.
 *
 * ``still``: the picture alone, behind something the player draws on (Find area).
 */
export function Background({ still = false }: { still?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const place = () => {
      frame = 0;
      ref.current?.style.setProperty("--mx", (x / window.innerWidth - 0.5).toFixed(3));
      ref.current?.style.setProperty("--my", (y / window.innerHeight - 0.5).toFixed(3));
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      x = event.clientX;
      y = event.clientY;
      frame ||= requestAnimationFrame(place); // at most once a frame
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, [still]);
  return (
    <div ref={ref} className={still ? "background background--still" : "background"} aria-hidden="true">
      <div className="background__layer background__layer--far">
        <svg width="2800" height="1600" viewBox="0 0 2800 1600">
          <defs>
          <linearGradient id="bg-far" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stopColor="#2d2a32"/><stop offset="1" stopColor="#1d1d21"/></linearGradient>
          <linearGradient id="bg-mid" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#312c35"/><stop offset="1" stopColor="#232228"/></linearGradient>
          <linearGradient id="bg-pink" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff8fc1"/><stop offset="1" stopColor="#b8447c"/></linearGradient>
          <linearGradient id="bg-stripe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff8fc1" stopOpacity=".24"/><stop offset="1" stopColor="#ff8fc1" stopOpacity="0"/></linearGradient>
          <filter id="bg-shadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter></defs>
          <polygon points="560,0 572,0 152,728 140,728" fill="url(#bg-stripe)" opacity="0.75"/>
          <polygon points="622,0 634,0 214,728 202,728" fill="url(#bg-stripe)" opacity="0.66"/>
          <polygon points="684,0 696,0 276,728 264,728" fill="url(#bg-stripe)" opacity="0.57"/>
          <polygon points="746,0 758,0 338,728 326,728" fill="url(#bg-stripe)" opacity="0.48"/>
          <polygon points="808,0 820,0 400,728 388,728" fill="url(#bg-stripe)" opacity="0.39"/>
          <polygon points="870,0 882,0 462,728 450,728" fill="url(#bg-stripe)" opacity="0.30"/>
          <polygon points="932,0 944,0 524,728 512,728" fill="url(#bg-stripe)" opacity="0.21"/>
          <polygon points="994,0 1006,0 586,728 574,728" fill="url(#bg-stripe)" opacity="0.12"/>
          <polygon points="2330,0 2342,0 1922,728 1910,728" fill="url(#bg-stripe)" opacity="0.20"/>
          <polygon points="2404,0 2416,0 1996,728 1984,728" fill="url(#bg-stripe)" opacity="0.27"/>
          <polygon points="2478,0 2490,0 2070,728 2058,728" fill="url(#bg-stripe)" opacity="0.34"/>
          <polygon points="2552,0 2564,0 2144,728 2132,728" fill="url(#bg-stripe)" opacity="0.41"/>
          <polygon points="2626,0 2638,0 2218,728 2206,728" fill="url(#bg-stripe)" opacity="0.48"/>
          <polygon points="2700,0 2712,0 2292,728 2280,728" fill="url(#bg-stripe)" opacity="0.55"/>
          <polygon points="2774,0 2786,0 2366,728 2354,728" fill="url(#bg-stripe)" opacity="0.62"/>
          <polygon points="1990,-30 2690,-30 2340,576" fill="url(#bg-far)"/>
          <polygon points="330,1640 1150,1640 740,930" fill="url(#bg-far)"/>
          <polygon points="2220,1640 2860,1640 2540,1086" fill="url(#bg-far)"/>
        </svg>
      </div>
      <div className="background__light" />
      <div className="background__layer background__layer--middle">
        <svg width="2800" height="1600" viewBox="0 0 2800 1600">
          <polygon points="1526,670 1996,670 1761,263" fill="#0a0a0c" opacity=".55" filter="url(#bg-shadow)"/>
          <polygon points="1500,640 1970,640 1735,233" fill="url(#bg-mid)"/>
          <polygon points="1206,1040 1636,1040 1421,1412" fill="#0a0a0c" opacity=".55" filter="url(#bg-shadow)"/>
          <polygon points="1180,1010 1610,1010 1395,1382" fill="url(#bg-mid)"/>
          <polygon points="2166,930 2496,930 2331,1216" fill="#0a0a0c" opacity=".55" filter="url(#bg-shadow)"/>
          <polygon points="2140,900 2470,900 2305,1186" fill="url(#bg-mid)"/>
          <polygon points="1666,1530 2226,1530 1946,1045" fill="#0a0a0c" opacity=".55" filter="url(#bg-shadow)"/>
          <polygon points="1640,1500 2200,1500 1920,1015" fill="url(#bg-mid)"/>
        </svg>
      </div>
      <div className="background__layer background__layer--front">
        <svg width="2800" height="1600" viewBox="0 0 2800 1600">
          <polygon points="1615,574 1855,574 1735,366" fill="url(#bg-pink)"/>
          <polygon points="1265,1060 1525,1060 1395,1285" fill="url(#bg-pink)"/>
          <polygon points="2222,945 2388,945 2305,1089" fill="url(#bg-pink)"/>
          <polygon points="1050,420 1260,420 1155,238" fill="none" stroke="url(#bg-pink)" strokeWidth="6" strokeLinejoin="miter" opacity="1"/>
          <polygon points="1755,1440 2085,1440 1920,1154" fill="none" stroke="url(#bg-pink)" strokeWidth="9" strokeLinejoin="miter" opacity="1"/>
          <polygon points="2440,760 2630,760 2535,595" fill="none" stroke="url(#bg-pink)" strokeWidth="6" strokeLinejoin="miter" opacity="1"/>
          <polygon points="700,1330 900,1330 800,1157" fill="none" stroke="url(#bg-pink)" strokeWidth="6" strokeLinejoin="miter" opacity="1"/>
          <polygon points="2470,150 2730,150 2600,375" fill="none" stroke="url(#bg-pink)" strokeWidth="14" strokeLinejoin="miter" opacity="0.8"/>
        </svg>
        <i className="background__spark" />
        <i className="background__spark" />
        <i className="background__spark" />
        <i className="background__spark" />
        <i className="background__spark" />
      </div>
    </div>
  );
}
