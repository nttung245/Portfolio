// The curves follow the section gutter. Small shifts in the control points
// separate the strands at each bend while keeping their endpoints together.
export function MarginLines() {
  return (
    <svg className="margin-lines" viewBox="0 0 120 1600" preserveAspectRatio="none" aria-hidden="true">
      <linearGradient id="turning" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1600">
        <stop stopColor="#dc3f35" />
        <stop offset=".35" stopColor="#ee7f38" />
        <stop offset=".7" stopColor="#f0a63c" />
        <stop offset="1" stopColor="#93b04c" />
      </linearGradient>
      {[-2, -1, 0, 1, 2].map(offset => (
        <path
          key={offset}
          pathLength="1"
          vectorEffect="non-scaling-stroke"
          stroke="url(#turning)"
          d={`M60 0
            C60 130 ${12 + offset * 7} 180 60 320
            S${96 + offset * 6} 518 60 620
            C${8 - offset * 6} 763 ${101 + offset * 5} 800 96 735
            C90 675 ${15 + offset * 9} 713 56 915
            S${108 - offset * 7} 1080 60 1210
            S${23 - offset * 8} 1430 60 1600`}
        />
      ))}
    </svg>
  );
}
