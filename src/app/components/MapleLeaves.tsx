// The veins fan out from the stem, following the folds in the logo.
const veins = Array.from({ length: 9 }, (_, i) => i - 4);
const sideVeins = (
  <>
    {veins.map(v => (
      <path key={v} d={`M49 72 Q${17 + v * 5} ${49 - v * 4} 8 18 M49 73 Q${23 + v * 2} ${68 - v * 3} 3 43`} />
    ))}
  </>
);

export function MapleLeaves() {
  return (
    <div className="leaves" aria-hidden="true">
      <svg width="0" height="0">
        <defs>
          <clipPath id="blade">
            <use href="/maple.svg#leaf" clipRule="evenodd" />
          </clipPath>
          <g id="etched-leaf" stroke="currentColor" fill="none">
            <use href="/maple.svg#leaf" strokeWidth=".9" />
            <g clipPath="url(#blade)" strokeWidth=".65">
              {veins.map(v => <path key={v} d={`M49 72 Q${50 + v * 5} 31 50 1`} />)}
              {sideVeins}
              <g transform="translate(100 0) scale(-1 1)">{sideVeins}</g>
            </g>
          </g>
        </defs>
      </svg>
      {["near", "middle", "far"].map(depth => (
        <svg key={depth} className={`leaf ${depth}`} viewBox="0 0 100 100">
          <use href="#etched-leaf" />
        </svg>
      ))}
    </div>
  );
}
