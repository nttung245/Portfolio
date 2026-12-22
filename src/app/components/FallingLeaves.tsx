import { useEffect, useState, type CSSProperties } from "react";
import gold from "../../assets/leaves/gold-small.webp";
import green from "../../assets/leaves/green-small.webp";
import red from "../../assets/leaves/red-small.webp";

export type Shake = { x: number; y: number };
type Leaf = { id: number; src: string; style: CSSProperties };

const between = (low: number, high: number) => low + Math.random() * (high - low);
const either = (value: number) => (Math.random() < .5 ? -value : value);
let made = 0;

// Small leaves read as far away, so they are fainter and take longer to fall.
function newLeaf(from?: Shake): Leaf {
  const near = Math.random();
  const kind = Math.random();
  return {
    id: made++,
    src: kind < .45 ? red : kind < .85 ? gold : green,
    style: {
      left: from ? `${from.x + between(-90, 60)}px` : `${between(2, 94)}%`,
      width: `${38 + near * 40}px`,
      opacity: .5 + near * .3,
      "--from-y": from ? `${from.y + between(-60, 20)}px` : "-100px",
      "--fall": `${(from ? between(11, 16) : between(19, 25)) - near * 6}s`,
      "--drift": `${either(between(3, 16))}vw`,
      "--sway": `${either(between(18, 60))}px`,
      "--sway-time": `${between(2.4, 4)}s`,
      "--from": `${between(-180, 180)}deg`,
      "--turn": `${either(between(120, 400))}deg`,
    } as CSSProperties,
  };
}

// Now and then a leaf comes loose and falls behind the page. Shaking the branch frees three more.
export function FallingLeaves({ paused, shake }: { paused: boolean; shake?: Shake }) {
  const [leaves, setLeaves] = useState<Leaf[]>([]);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(reduced.matches);
    update();
    reduced.addEventListener("change", update);
    return () => reduced.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || still) return;
    let timer = 0;
    const wait = (delay: number) => {
      timer = window.setTimeout(() => {
        if (!document.hidden) setLeaves(falling => (falling.length < 3 ? [...falling, newLeaf()] : falling));
        wait(between(5000, 13000));
      }, delay);
    };
    wait(between(1500, 4000));
    return () => window.clearTimeout(timer);
  }, [paused, still]);

  useEffect(() => {
    if (shake) setLeaves(falling => (falling.length < 9 ? [...falling, newLeaf(shake), newLeaf(shake), newLeaf(shake)] : falling));
  }, [shake]);

  if (still) return null;
  return (
    <div className="falling" aria-hidden="true">
      {leaves.map(leaf => (
        <div key={leaf.id} className="fall" style={leaf.style} onAnimationEnd={event => {
          if (event.target === event.currentTarget) setLeaves(falling => falling.filter(({ id }) => id !== leaf.id));
        }}>
          <div className="sway"><img className="tumble" src={leaf.src} width="160" height="160" alt="" /></div>
        </div>
      ))}
    </div>
  );
}
