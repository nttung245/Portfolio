import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import gold from "../../assets/canopy/leaf-gold.webp";
import green from "../../assets/canopy/leaf-green.webp";
import orange from "../../assets/canopy/leaf-orange.webp";
import red from "../../assets/canopy/leaf-red.webp";
import { loosePoint, useReducedMotion } from "./Canopy";

export type Shake = { x: number; y: number };
type Leaf = { id: number; src: string; style: CSSProperties };

const between = (low: number, high: number) => low + Math.random() * (high - low);
const either = (value: number) => (Math.random() < .5 ? -value : value);
let made = 0;

// Small leaves read as far away: they are fainter and fall more slowly. The largest pass close by, out of focus.
function newLeaf(from: Shake, spread: number): Leaf {
  const near = Math.random();
  const kind = Math.random();
  const y = from.y + between(-spread, 0);
  const share = (window.innerHeight + 100 - y) / (window.innerHeight + 200);
  return {
    id: made++,
    src: kind < .3 ? red : kind < .65 ? orange : kind < .92 ? gold : green,
    style: {
      left: `${from.x + between(-spread, spread)}px`,
      width: `${24 + near * near * 46}px`,
      opacity: .6 + near * .3,
      filter: near > .9 ? "blur(1.6px)" : near < .15 ? "blur(.7px)" : undefined,
      "--from-y": `${y}px`,
      "--fall": `${(between(17, 23) - near * 6) * share}s`,
      "--drift": `${between(-24, 5)}vw`,
      "--sway": `${either(between(14, 52))}px`,
      "--sway-time": `${between(2.2, 3.8)}s`,
      "--axis": `${between(-1, 1).toFixed(2)}, ${between(-1, 1).toFixed(2)}, ${between(.3, .9).toFixed(2)}`,
      "--from": `${between(-180, 180)}deg`,
      "--turn": `${either(between(300, 900)) * share}deg`,
    } as CSSProperties,
  };
}

type FallingProps = { canopy: RefObject<HTMLDivElement | null>; paused: boolean; shake?: Shake };

// Now and then a leaf comes loose from the canopy and falls behind the page. Shaking it frees three more.
// Further down the page, where the canopy is out of view, leaves come from above.
export function FallingLeaves({ canopy, paused, shake }: FallingProps) {
  const [leaves, setLeaves] = useState<Leaf[]>([]);
  const still = useReducedMotion();

  useEffect(() => {
    if (paused || still) return;
    let timer = 0;
    const wait = (delay: number) => {
      timer = window.setTimeout(() => {
        const from = loosePoint(canopy.current) ?? { x: window.innerWidth * between(.05, 1.1), y: -100 };
        const leaf = newLeaf(from, 0);
        if (!document.hidden) setLeaves(falling => (falling.length < 3 ? [...falling, leaf] : falling));
        wait(between(5000, 13000));
      }, delay);
    };
    wait(between(1500, 4000));
    return () => window.clearTimeout(timer);
  }, [canopy, paused, still]);

  useEffect(() => {
    if (!shake) return;
    const loose = [0, 1, 2].map(() => newLeaf(shake, 60));
    setLeaves(falling => (falling.length < 9 ? [...falling, ...loose] : falling));
  }, [shake]);

  if (still) return null;
  return (
    <div className="falling" aria-hidden="true">
      {leaves.map(leaf => (
        <div key={leaf.id} className="fall" style={leaf.style} onAnimationEnd={event => {
          if (event.animationName === "fall") setLeaves(falling => falling.filter(({ id }) => id !== leaf.id));
        }}>
          <div className="sway"><img className="tumble" src={leaf.src} width="160" height="160" alt="" /></div>
        </div>
      ))}
    </div>
  );
}
