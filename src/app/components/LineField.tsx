import { useEffect, useRef } from "react";
import { MapleLeaves } from "./MapleLeaves";

type Pointer = { x: number; y: number; weight: number };
type Ripple = { x: number; start: number };

// Delay the impulse by its distance from the touch, then let it settle.
function displacement(x: number, time: number, ripple: Ripple) {
  const age = time - ripple.start - Math.abs(x - ripple.x) * 1.45;
  if (age <= 0 || age >= 2.5) return 0;
  return .15 * Math.sin(age * 10) * Math.exp(-age * 2.4);
}

// A family of curves, each slightly out of phase with its neighbors.
// The horizontal coordinate runs from 0 to 1, regardless of screen size.
function drawField(
  context: CanvasRenderingContext2D, width: number, height: number,
  time: number, pointer: Pointer, wave: Ripple,
) {
  const lines = Math.round(Math.min(76, height / 5, width / 8));
  const drift = Math.sin(time * .36);
  const lift = Math.cos(time * .34);
  const pull = (pointer.x - .5) * pointer.weight;
  const swell = (.5 - pointer.y) * pointer.weight;
  context.clearRect(0, 0, width, height);
  context.strokeStyle = "#173bff";
  context.lineWidth = .85;

  for (let i = 0; i < lines; i++) {
    const v = i / (lines - 1);
    const arc = Math.sin(v * Math.PI);
    const ripple = Math.sin(v * 4.6 + time * .41);
    const left = .08 + .16 * v + .038 * drift + pull * .08;
    const right = .86 - .16 * v + .04 * ripple + pull * .09;
    const center = .37 + .13 * v + .03 * ripple + pull * .08;
    const phase = time - v * .42;
    const shoulder = .19 + .38 * v + .09 * ripple + swell * .12 + displacement(left, phase, wave);
    const crest = .14 + .50 * v + .065 * ripple - swell * .12 + displacement(right, phase, wave);
    const trough = .53 + .27 * v - .12 * arc + .04 * lift + displacement(center, phase, wave);
    const twist = .15 * Math.sin(4 * v + time * .34);

    context.beginPath();
    context.moveTo(-.12 * width, (.78 - .18 * v) * height);
    context.bezierCurveTo(
      (left - .14) * width, (.74 - .14 * v) * height,
      (left - .11) * width, (shoulder + twist) * height,
      left * width, shoulder * height,
    );
    context.bezierCurveTo(
      (left + .11) * width, (shoulder - twist) * height,
      (center - .12) * width, (trough - twist) * height,
      center * width, trough * height,
    );
    context.bezierCurveTo(
      (center + .12) * width, (trough + twist) * height,
      (right - .14) * width, (crest + .08 * drift) * height,
      right * width, crest * height,
    );
    context.bezierCurveTo(
      (right + .14) * width, (crest - .08 * drift) * height,
      (.98 - .03 * v) * width, (.8 - .56 * arc) * height,
      1.1 * width, (.33 + .5 * v) * height,
    );

    // Trace a few new strands through the uninterrupted base drawing.
    const tracing = i % 7 === 1;
    const progress = (time / 6 + v * .82) % 1;
    if (tracing) {
      context.setLineDash([progress * (width * 1.4 + height), width * 3]);
    }
    context.globalAlpha = (.56 + .4 * arc) * (tracing ? Math.sin(progress * Math.PI) : 1);
    context.stroke();
    if (tracing) context.setLineDash([]);
  }
}

export function LineField({ paused }: { paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const breeze = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const pointer = useRef({ x: .5, y: .5, weight: 0 });
  const ripple = useRef({ x: 0, start: -10 });

  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext("2d");
    if (!context) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const target = { ...pointer.current, weight: 0 };
    let visible = false;
    let frame = 0;
    let previous = 0;
    let width = 0;
    let height = 0;

    const paint = () => {
      const position = pointer.current;
      drawField(context, width, height, elapsed.current, position, ripple.current);
      const drift = (position.x - .5) * position.weight;
      const lift = displacement(.83, elapsed.current, ripple.current);
      const rise = (position.y - .5) * position.weight - 2 * lift;
      breeze.current!.style.transform = `translate3d(${drift * 40}px,${rise * 40}px,0) rotate(${drift * 12}deg)`;
    };

    function animate(now: number) {
      const dt = Math.min((now - previous) / 1000, .05);
      previous = now;
      elapsed.current += dt;
      const inertia = 1 - Math.exp(-dt * 5);
      const position = pointer.current;
      position.x += (target.x - position.x) * inertia;
      position.y += (target.y - position.y) * inertia;
      position.weight += (target.weight - position.weight) * inertia;
      paint();
      frame = requestAnimationFrame(animate);
    }

    function updatePlayback() {
      cancelAnimationFrame(frame);
      if (visible && !paused && !reduced.matches && !document.hidden) {
        previous = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }

    function move(event: PointerEvent) {
      const box = element.getBoundingClientRect();
      target.x = (event.clientX - box.left) / box.width;
      target.y = Math.max(0, (event.clientY - box.top) / box.height);
      target.weight = 1;
    }
    function leave() { target.weight = 0; }
    function disturb(event: PointerEvent) {
      if (paused || reduced.matches) return;
      move(event);
      ripple.current = { x: target.x, start: elapsed.current };
    }

    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      const scale = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(width * scale);
      element.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      paint();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updatePlayback();
    });
    resize.observe(element);
    visibility.observe(element);
    const cover = element.closest("section")!;
    cover.addEventListener("pointermove", move);
    cover.addEventListener("pointerleave", leave);
    element.addEventListener("pointerdown", disturb);
    reduced.addEventListener("change", updatePlayback);
    document.addEventListener("visibilitychange", updatePlayback);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      cover.removeEventListener("pointermove", move);
      cover.removeEventListener("pointerleave", leave);
      element.removeEventListener("pointerdown", disturb);
      reduced.removeEventListener("change", updatePlayback);
      document.removeEventListener("visibilitychange", updatePlayback);
    };
  }, [paused]);

  return (
    <>
      <div ref={breeze} className="breeze"><MapleLeaves /></div>
      <canvas ref={canvas} aria-hidden="true" />
    </>
  );
}
