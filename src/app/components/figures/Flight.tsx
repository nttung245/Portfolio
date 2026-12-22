import { useEffect, useRef, useState, type PointerEvent } from "react";
import flights from "./flights.json";

// Two flights recorded from the trained policy. Each list has one entry per simulated cycle.
const route = 20000;
const ceiling = 5000;
const lifeTop = 125;
const lifeWarning = 50;
const actions = ["Cruise", "Descend", "Climb"];
const labels: Record<string, string> = { arrived: "A flight that arrives", missed: "A flight that misses" };
const endings: Record<string, string> = {
  arrived: "Six stops for a new engine, then it lands at the destination.",
  missed: "It touches down 423 units short of the last airport. The limit is 400.",
};

const sky = { top: 30, height: 170 };
const engine = { top: 250, height: 84 };
const height = 362;
const left = 46;
const inset = 14;

const format = (value: number) => value.toLocaleString("en-US");
const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

export function Flight({ paused }: { paused: boolean }) {
  const [selected, setSelected] = useState(0);
  const flight = flights[selected];
  const last = flight.position.length - 1;
  const [chosen, setChosen] = useState(last);
  // Pointing at the chart only previews a moment. Leaving it returns to the chosen one.
  const [pointed, setPointed] = useState<number | null>(null);
  const cycle = pointed ?? chosen;
  const [playing, setPlaying] = useState(false);
  const [width, setWidth] = useState(860);
  const frame = useRef<HTMLDivElement>(null);

  // Draw at the real size, so the labels stay readable on a phone.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { if (paused) setPlaying(false); }, [paused]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setChosen(value => Math.min(value + 1, last)), 24);
    return () => window.clearInterval(timer);
  }, [playing, last]);

  useEffect(() => { if (chosen === last) setPlaying(false); }, [chosen, last]);

  const x = (position: number) => left + position / route * (width - left - inset);
  const skyY = (altitude: number) => sky.top + sky.height * (1 - altitude / ceiling);
  const lifeY = (life: number) => engine.top + engine.height * (1 - Math.min(life, lifeTop) / lifeTop);
  const line = (from: number, to: number, y: (index: number) => number) => {
    let path = "";
    for (let i = from; i <= to; i++) path += `${i === from ? "M" : "L"}${x(flight.position[i]).toFixed(1)} ${y(i).toFixed(1)}`;
    return path;
  };
  const altitudeAt = (index: number) => skyY(flight.altitude[index] * 500);
  const lifeAt = (index: number) => lifeY(flight.life[index]);

  function choose(index: number) {
    setPlaying(false);
    setSelected(index);
    setPointed(null);
    setChosen(flights[index].position.length - 1);
  }

  function follow(event: PointerEvent<SVGSVGElement>) {
    const pressed = event.buttons > 0;
    if (!pressed && (playing || event.pointerType !== "mouse")) return;
    const box = event.currentTarget.getBoundingClientRect();
    const target = (event.clientX - box.left - left) / (width - left - inset) * route;
    if (!pressed && (target < 0 || target > route)) return setPointed(null);
    let nearest = 0;
    flight.position.forEach((position, index) => {
      if (Math.abs(position - target) < Math.abs(flight.position[nearest] - target)) nearest = index;
    });
    if (!pressed) return setPointed(nearest);
    setPlaying(false);
    setPointed(null);
    setChosen(nearest);
  }

  const altitude = flight.altitude[cycle] * 500;
  const position = flight.position[cycle];
  const weather = flight.weather.find(zone => position >= zone.start && position <= zone.end && altitude >= zone.low && altitude <= zone.high);
  const landed = flight.landings.includes(cycle);
  const doing = landed ? "Maintenance" : cycle === last ? (flight.id === "arrived" ? "Arrived" : "Missed") : actions[Number(flight.action[cycle])];
  const tilt = altitude === 0 ? 0 : [0, 16, -16][Number(flight.action[cycle])];
  const readout = [
    ["Now", doing],
    ["Altitude", `${format(altitude)} m`],
    ["Engine life", `${flight.life[cycle]} cycles`],
    ["Fuel", `${Math.round(flight.fuel[cycle] / 225 * 100)}%`],
    ["Weather", weather ? capital(weather.type) : "Clear"],
  ];

  return (
    <figure className="figure flight">
      <div className="choices" role="group" aria-label="Recorded flights">
        {flights.map(({ id }, index) => (
          <button type="button" key={id} aria-pressed={selected === index} onClick={() => choose(index)}>{labels[id]}</button>
        ))}
      </div>
      <dl className="readout">
        {readout.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="flight-chart" ref={frame}>
        <svg
          width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
          aria-label={`Altitude and remaining engine life along the route. ${endings[flight.id]}`}
          onPointerDown={follow} onPointerMove={follow} onPointerLeave={() => setPointed(null)}
        >
          <text className="panel-title" x={left} y={14}>Altitude (m)</text>
          {[0, 2500, 5000].map(value => (
            <g key={value}>
              <line className="grid" x1={left} x2={width - inset} y1={skyY(value)} y2={skyY(value)} />
              <text className="tick" x={left - 8} y={skyY(value) + 4} textAnchor="end">{format(value)}</text>
            </g>
          ))}
          {flight.weather.map(({ start, end, low, high }) => (
            <rect key={start} className="weather" x={x(start)} width={x(end) - x(start)} y={skyY(high)} height={skyY(low) - skyY(high)} rx="3" />
          ))}
          <path className="ahead" d={line(cycle, last, altitudeAt)} />
          <path className="flown" d={line(0, cycle, altitudeAt)} />
          {flight.weather.map(({ type, start, end, low }) => (
            <text key={start} className="halo" x={(x(start) + x(end)) / 2} y={skyY(low) + 14} textAnchor="middle">{capital(type)}</text>
          ))}
          {flight.airports.map(airport => (
            <path key={airport} className="airport" d={`M${x(airport)} ${skyY(0) + 4}l5 8h-10Z`} />
          ))}
          <path className="airport" d={`M${x(route)} ${skyY(0) + 4}l5 8h-10Z`} />
          <text className="tick" x={left} y={skyY(0) + 15}>Start</text>
          {width > 560 && <text className="tick" x={x(route) - 8} y={skyY(0) + 15} textAnchor="end">Destination</text>}

          <text className="panel-title" x={left} y={engine.top - 12}>Engine life left (cycles)</text>
          {[0, 100].map(value => (
            <g key={value}>
              <line className="grid" x1={left} x2={width - inset} y1={lifeY(value)} y2={lifeY(value)} />
              <text className="tick" x={left - 8} y={lifeY(value) + 4} textAnchor="end">{value}</text>
            </g>
          ))}
          <line className="limit" x1={left} x2={width - inset} y1={lifeY(lifeWarning)} y2={lifeY(lifeWarning)} />
          <text className="tick" x={left - 8} y={lifeY(lifeWarning) + 4} textAnchor="end">{lifeWarning}</text>
          <text className="tick halo" x={left + 4} y={lifeY(lifeWarning) + 15}>Warning level</text>
          <path className="ahead" d={line(cycle, last, lifeAt)} />
          <path className="flown" d={line(0, cycle, lifeAt)} />
          {flight.landings.map(index => (
            <g key={index} className={index <= cycle ? "stop" : "stop later"}>
              <circle cx={x(flight.position[index])} cy={skyY(0)} r="4.5" />
              <circle cx={x(flight.position[index])} cy={lifeAt(index)} r="4.5" />
            </g>
          ))}
          <text className="tick" x={left} y={height - 8}>▲ airport</text>
          <circle className="key" cx={left + 76} cy={height - 12} r="4" />
          <text className="tick" x={left + 85} y={height - 8}>stop for a new engine</text>

          <line className="cursor" x1={x(position)} x2={x(position)} y1={sky.top - 6} y2={engine.top + engine.height} />
          <circle className="point" cx={x(position)} cy={lifeAt(cycle)} r="4.5" />
          <path className="plane" transform={`translate(${x(position)} ${altitudeAt(cycle)}) rotate(${tilt})`} d="M13 0C10-3 6-3 3-3L-3-11H-6L-3-3H-8L-11-7H-13L-11 0-13 1.5L-3 3-6 9H-3L4 3C7 3 11 3 13 0Z" />
        </svg>
      </div>
      <div className="scrub">
        <button type="button" className="button" onClick={() => {
          setPointed(null);
          if (!playing && chosen === last) setChosen(0);
          setPlaying(!playing);
        }}>{playing ? "Stop" : "Play flight"}</button>
        <input
          type="range" min="0" max={last} value={cycle} aria-label="Point in the flight"
          aria-valuetext={`Cycle ${cycle} of ${last}. ${readout.map(([name, value]) => `${name}: ${value}`).join(", ")}`}
          onChange={event => { setPlaying(false); setPointed(null); setChosen(Number(event.target.value)); }}
        />
      </div>
      <p className="ending">{endings[flight.id]}</p>
      <details>
        <summary>Stops as a table</summary>
        <div className="table"><table>
          <thead><tr><th>Stop</th><th>Cycle</th><th>Engine life on landing</th><th>Fuel on landing</th></tr></thead>
          <tbody>{flight.landings.map((index, stop) => (
            <tr key={index}><td>{stop + 1}</td><td>{index}</td><td>{flight.life[index]}</td><td>{Math.round(flight.fuel[index - 1] / 225 * 100)}%</td></tr>
          ))}</tbody>
        </table></div>
      </details>
      <figcaption>Simulated flights, recorded from the trained policy on engines it had not seen. Engine life is the model’s own estimate.</figcaption>
    </figure>
  );
}
