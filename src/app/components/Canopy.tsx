import { useEffect, useRef, useState, type RefObject } from "react";
import far from "../../assets/canopy/far.avif";
import near from "../../assets/canopy/near.avif";
import still from "../../assets/canopy/still.avif";
import { startRustle, type Rustle } from "./rustle";

// The lower edge of the leaves, as shares of the canopy's width and height.
const edge = [[.05, .31], [.2, .33], [.55, .36], [.72, .52], [.92, .7]];

// A random point just inside the leaves, on the screen. Nothing when the canopy is out of view.
export function loosePoint(canopy: HTMLElement | null) {
  const box = canopy?.getBoundingClientRect();
  if (!box) return;
  const x = .07 + Math.random() * .85;
  const next = Math.max(1, edge.findIndex(([at]) => at >= x));
  const [[x0, y0], [x1, y1]] = [edge[next - 1], edge[next]];
  const y = y0 + (y1 - y0) * (x - x0) / (x1 - x0) - Math.random() * .1;
  const point = { x: box.left + x * box.width, y: box.top + y * box.height };
  return point.y > 0 && point.y < window.innerHeight ? point : undefined;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

type CanopyProps = { canopy: RefObject<HTMLDivElement | null>; paused: boolean; onShake: (x: number, y: number) => void };

// Wind rustles the leaves and the thin twigs. So does the pointer, and a press also shakes a few leaves loose.
export function Canopy({ canopy, paused, onShake }: CanopyProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [rustle, setRustle] = useState<Rustle>();
  const reduced = useReducedMotion();
  const moving = !reduced && !failed;

  useEffect(() => {
    if (!moving) return;
    let gone = false, started: Rustle | undefined;
    startRustle(canvas.current!, () => setFailed(true)).then(
      made => {
        if (gone) return made.end();
        started = made;
        setRustle(made);
      },
      () => { if (!gone) setFailed(true); },
    );
    return () => {
      gone = true;
      started?.end();
      setRustle(undefined);
    };
  }, [moving]);

  useEffect(() => {
    if (!rustle || paused) return;
    const cover = canopy.current!.closest("section")!;
    // No need to draw while the canopy is scrolled out of view.
    const seen = new IntersectionObserver(([{ isIntersecting }]) => (isIntersecting ? rustle.play() : rustle.pause()));
    seen.observe(canopy.current!);
    function move(event: PointerEvent) {
      const speed = Math.hypot(event.movementX, event.movementY);
      if (event.pointerType === "mouse") rustle!.stir(event.clientX, event.clientY, Math.min(1.1, speed / 26));
    }
    cover.addEventListener("pointermove", move);
    return () => {
      seen.disconnect();
      rustle.pause();
      cover.removeEventListener("pointermove", move);
    };
  }, [canopy, rustle, paused]);

  return (
    <div className="canopy" ref={canopy} aria-hidden="true">
      <div className="sunlight" />
      <img src={far} alt="" />
      {moving ? <canvas ref={canvas} /> : <img src={still} alt="" />}
      <img src={near} alt="" />
      <div className="press" onPointerDown={({ clientX, clientY }) => {
        if (reduced) return;
        rustle?.stir(clientX, clientY, 2.2);
        onShake(clientX, clientY);
      }} />
    </div>
  );
}
