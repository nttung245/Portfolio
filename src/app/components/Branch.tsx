import { useEffect, useRef, type CSSProperties } from "react";
import gold from "../../assets/leaves/gold.webp";
import green from "../../assets/leaves/green.webp";
import red from "../../assets/leaves/red.webp";

// Where the stem ends in each picture, as a share of its width. The leaf hangs and turns from there.
const ends = { red: { src: red, x: .602 }, gold: { src: gold, x: .458 }, green: { src: green, x: .638 } };
const endY = .009;

type Hanging = { leaf: keyof typeof ends; x: number; y: number; size: number; angle: number; swing: number; seconds: number };

// From back to front. Positions and sizes are percentages of the square the branch is drawn in.
const back: Hanging[] = [
  { leaf: "gold", x: 92, y: 8, size: 64, angle: -14, swing: 2.2, seconds: 7.4 },
  { leaf: "green", x: 84, y: 14, size: 60, angle: -8, swing: 2.8, seconds: 6.3 },
  { leaf: "gold", x: 71, y: 22.5, size: 34, angle: 24, swing: 4.4, seconds: 5.1 },
];
const front: Hanging[] = [
  { leaf: "red", x: 62, y: 26.5, size: 76, angle: -1, swing: 2.4, seconds: 6.9 },
];

function Leaf({ leaf, x, y, size, angle, swing, seconds }: Hanging) {
  const { src, x: endX } = ends[leaf];
  return (
    <div className="hang" style={{
      left: `${x - endX * size}%`,
      top: `${y - endY * size}%`,
      width: `${size}%`,
      transformOrigin: `${endX * 100}% ${endY * 100}%`,
      "--give": 120 / size,
    } as CSSProperties}>
      <img className="leaf" src={src} width="1000" height="1000" alt="" draggable={false} style={{
        transformOrigin: `${endX * 100}% ${endY * 100}%`,
        animationDuration: `${seconds}s`,
        animationDelay: `${-seconds * x / 100}s`,
        "--angle": `${angle}deg`,
        "--swing": `${swing}deg`,
      } as CSSProperties} />
    </div>
  );
}

// The branch leans with the pointer. Pressing a leaf shakes it, and a few leaves come loose.
export function Branch({ paused, onShake }: { paused: boolean; onShake: (x: number, y: number) => void }) {
  const branch = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = branch.current!;
    const cover = element.closest("section")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    // CSS pauses the swaying. A shake or a lean in progress has to be held from here.
    const moving = () => element.getAnimations({ subtree: true }).filter(motion => !(motion instanceof CSSAnimation));
    if (paused) {
      const held = moving();
      held.forEach(motion => motion.pause());
      return () => held.forEach(motion => motion.play());
    }

    const lean = (amount: number) => element.style.setProperty("--lean", amount.toFixed(3));
    function move(event: PointerEvent) {
      if (event.pointerType === "mouse" && !reduced.matches) lean(event.clientX / window.innerWidth - .5);
    }
    function leave() { lean(0); }
    function shake(event: PointerEvent) {
      if (reduced.matches) return;
      element.querySelectorAll<HTMLElement>(".hang").forEach((leaf, index) => {
        const push = (index % 2 ? -1 : 1) * (7 + index * 1.5);
        leaf.animate(
          { rotate: ["0deg", `${push}deg`, `${push * -.7}deg`, `${push * .4}deg`, `${push * -.2}deg`, "0deg"] },
          { duration: 2100, delay: index * 45, easing: "ease-in-out" },
        );
      });
      onShake(event.clientX, event.clientY);
    }
    cover.addEventListener("pointermove", move);
    cover.addEventListener("pointerleave", leave);
    element.addEventListener("pointerdown", shake);
    return () => {
      cover.removeEventListener("pointermove", move);
      cover.removeEventListener("pointerleave", leave);
      element.removeEventListener("pointerdown", shake);
    };
  }, [paused, onShake]);

  return (
    <div className="branch" ref={branch} aria-hidden="true">
      <div className="leaves">
        {back.map(leaf => <Leaf key={leaf.x} {...leaf} />)}
        <svg className="twig" viewBox="0 0 100 100">
          <linearGradient id="bark" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#a8694a" />
            <stop offset="1" stopColor="#74402f" />
          </linearGradient>
          <path fill="url(#bark)" d="M106 2.5C98 4 92 8 85 13.2C77.5 19 70 22 61.5 26.8C70 23.5 78 20.8 86 14.7C92.5 9.8 98.5 6.4 106 4.9Z" />
        </svg>
        {front.map(leaf => <Leaf key={leaf.x} {...leaf} />)}
      </div>
    </div>
  );
}
