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
      <div id="scrim" className="scene-ui" aria-hidden="true" />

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

      <section id="hero" className="scene-ui">
        <p className="eyebrow mono">{profile.role}<span className="map-detail"> — {profile.location.split(",")[0]}</span></p>
        <h1 className="display">
          {profile.name.split(" ")[0]}
          <br />
          {profile.name.split(" ").slice(1).join(" ")}
        </h1>
        <p className="lede map-detail">{galaxy.lede}</p>
        <dl className="stats map-detail">
          {heroStats.map((s) => (
            <div key={s.label}>
              <dt className="display tab">{s.value}{s.unit && <small>{s.unit}</small>}</dt>
              <dd className="mono">{s.label}</dd>
            </div>
          ))}
        </dl>
        <button id="begin" className="cta" type="button">Begin the mission <span aria-hidden="true">→</span></button>
        <button className="cta map-detail" data-go="profile">View profile <span aria-hidden="true">→</span></button>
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
      <button id="skip" className="mono" type="button" hidden>Skip intro <span aria-hidden="true">→</span></button>
      <div id="fade" />
      <div id="nogl"><p>This page needs WebGL 2.</p></div>
      <pre id="perf" className="mono" aria-hidden="true" />
    </>
  );
}
