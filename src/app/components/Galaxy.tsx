import { useEffect } from "react";
import { galaxy, heroStats, profile } from "../content";
import { startGalaxy } from "../galaxy/engine";

// The page's DOM. Everything that moves (the canvases, labels, letterbox, Chapter panels, title
// card and intro) is driven by the engine, which finds these elements by id.
export function Galaxy() {
  useEffect(() => startGalaxy(), []);

  return (
    <>
      <canvas id="gl" aria-hidden="true" />
      <canvas id="ov" aria-hidden="true" />
      <div id="stage" aria-hidden="true" />
      <div id="scrim" className="orbit-ui" aria-hidden="true" />

      <header id="top" className="orbit-ui">
        <button className="brand display" data-home="">{profile.name}</button>
        <p id="hud" className="mono tab" />
        <nav className="mono">
          <a href={profile.github} target="_blank" rel="noreferrer">GitHub</a>
          <a href={profile.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>
          <button data-go="contact">Contact</button>
          <button id="snd" aria-pressed="false" title="Sound">
            Sound{" "}
            <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
          </button>
        </nav>
      </header>

      <section id="hero" className="orbit-ui">
        <p className="eyebrow mono">{profile.role} — {profile.location.split(",")[0]}</p>
        <h1 className="display">
          {profile.name.split(" ")[0]}
          <br />
          {profile.name.split(" ").slice(1).join(" ")}
        </h1>
        <p className="lede">{galaxy.lede}</p>
        <dl className="stats">
          {heroStats.map((s) => (
            <div key={s.label}>
              <dt className="display tab">{s.value}{s.unit && <small>{s.unit}</small>}</dt>
              <dd className="mono">{s.label}</dd>
            </div>
          ))}
        </dl>
        <button className="cta" data-go="profile">Begin the mission <span>→</span></button>
      </section>

      <nav id="chapters" className="orbit-ui" aria-label="Chapters" />
      <p id="hint" className="mono orbit-ui">Drag to look around · Click a planet to land</p>
      <div id="labels" className="orbit-ui" />
      <div id="tip" />

      <div id="shade" />
      <article id="panel" aria-live="polite" />

      <div className="bar top">
        <span className="hud-l mono" />
        <span className="hud-r mono tab" />
      </div>
      <div className="bar bot">
        <button className="hud-l mono" data-home="">← Return to orbit<kbd>Esc</kbd></button>
        <span className="hud-c mono tab" />
        <span className="hud-r mono"><button data-prev="" /><button data-next="" /></span>
      </div>

      <div id="card" aria-hidden="true"><p className="k mono" /><p className="t display" /></div>
      <div id="intro" aria-hidden="true">
        <p className="k mono">{profile.location.split(",")[0]} · {profile.coordinates}</p>
        <p className="t display">{profile.name}</p>
        <p className="s mono">{profile.role}</p>
      </div>
      <button id="skip" className="mono">Skip intro →</button>
      <div id="fade" />
      <div id="nogl"><p>This page needs WebGL 2.</p></div>
      <pre id="perf" className="mono" aria-hidden="true" />
    </>
  );
}
