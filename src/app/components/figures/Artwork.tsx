import { useMemo, useState } from "react";

// The box the name has to stay inside, in the artwork's own units.
const region = { x: 52, y: 128, width: 196, height: 46 };
const largest = 34;
const smallest = 17;
const face = "Georgia, 'Times New Roman', serif";

function widthOf(text: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return text.length * largest * .5;
  context.font = `italic 700 ${largest}px ${face}`;
  return context.measureText(text).width;
}

// Set the name as large as the region allows. Below the smallest readable size, stop and ask a person.
function setName(name: string) {
  const size = Math.min(largest, largest * (region.width - 12) / widthOf(name));
  return { size: Math.max(size, smallest), fits: size >= smallest };
}

function Pine({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${scale})`}
      d="M0 -60 L13 -38 H7 L19 -19 H11 L25 2 H4 V12 H-4 V2 H-25 L-11 -19 H-19 L-7 -38 H-13 Z"
    />
  );
}

function Sign({ name, size, marked, label }: { name: string; size: number; marked?: boolean; label: string }) {
  return (
    <svg viewBox="0 0 300 300" role="img" aria-label={label}>
      <circle cx="150" cy="150" r="143" fill="#eee2cb" stroke="var(--ink)" strokeWidth="2" />
      <circle cx="150" cy="150" r="133" fill="none" stroke="var(--ink)" strokeWidth=".8" />
      <g fill="none" stroke="#b9a583" strokeWidth=".8">
        <path d="M22 118 Q92 108 150 116 T279 112 M14 186 Q98 196 160 187 T285 191 M32 222 Q110 231 176 223 T268 226" />
      </g>
      <circle cx="197" cy="66" r="15" fill="none" stroke="var(--ink)" strokeWidth="2" />
      <g fill="var(--ink)">
        <Pine x={92} y={106} scale={.95} />
        <Pine x={128} y={108} scale={1.25} />
        <Pine x={164} y={106} scale={.8} />
        <Pine x={222} y={110} scale={.55} />
        <rect x="62" y="119" width="176" height="1.6" />
        <rect x="62" y="183" width="176" height="1.6" />
      </g>
      <text x="150" y="210" textAnchor="middle" fontFamily={face} fontSize="13" letterSpacing="4" fill="var(--ink)">EST. 2019</text>
      <path d="M150 226 q-14 9 0 24 q14 -15 0 -24" fill="none" stroke="var(--ink)" strokeWidth="1.6" />
      <text
        x="150" y={region.y + region.height / 2 + size * .33} textAnchor="middle"
        fontFamily={face} fontStyle="italic" fontWeight="700" fontSize={size} fill="var(--ink)"
      >{name}</text>
      {marked && (
        <rect {...region} fill="#e66a2e1f" stroke="var(--accent-bright)" strokeWidth="1.6" strokeDasharray="6 4" />
      )}
    </svg>
  );
}

export function Artwork() {
  const [typed, setTyped] = useState("The Parkers");
  const name = typed.trim();
  const { size, fits } = useMemo(() => (name ? setName(name) : { size: largest, fits: false }), [name]);
  const original = useMemo(() => setName("The Millers").size, []);
  const ready = Boolean(name) && fits;

  return (
    <figure className="figure artwork">
      <div className="artwork-pair">
        <div>
          <Sign name="The Millers" size={original} marked label="A round wooden sign with pine trees that reads The Millers. A dashed box marks the name." />
          <p>Existing design, name found</p>
        </div>
        <div className={ready ? undefined : "held"}>
          <Sign name={name} size={size} marked={!ready} label={`The same sign, now reading ${name || "nothing"}`} />
          <p>Personalized</p>
        </div>
      </div>
      <div className="artwork-order">
        <label htmlFor="order-name">Name on the order</label>
        <input id="order-name" value={typed} maxLength={48} autoComplete="off" spellCheck={false} onChange={event => setTyped(event.target.value)} />
        <dl>
          <div><dt>Text size</dt><dd>{name ? `${Math.round(size)} of ${largest}` : "–"}</dd></div>
          <div><dt>Fits its box</dt><dd>{!name ? "Nothing to set" : fits ? "Yes" : `No, even at ${smallest}`}</dd></div>
        </dl>
        <p className="verdict" data-ready={ready} role="status">{!name ? "Waiting for a name" : ready ? "Ready to upload" : "Sent to a person"}</p>
      </div>
      <figcaption>Try a long name. This is a small imitation of the last two steps, with artwork drawn for this page.</figcaption>
    </figure>
  );
}
