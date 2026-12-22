import { useEffect, useRef, useState, type RefObject } from "react";
import { headlineStat, profile } from "../content";
import { Canopy } from "./Canopy";

const resume = new URL("../../../my_picture/NguyenThanhTung_resume.pdf", import.meta.url).href;
const navigation = [
  ["Home", "home"],
  ["Work", "experience"],
  ["About", "profile"],
  ["Contact", "contact"],
];

export function Arrow({ direction = "out" }: { direction?: "out" | "down" | "up" }) {
  return (
    <svg className={`arrow ${direction}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M3 12H21M13 4L21 12 13 20" />
    </svg>
  );
}

export function Navigation() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("home");
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sections = navigation.map(([, id]) => document.getElementById(id)!);
    function trackSection() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const current = sections.filter(section => section.getBoundingClientRect().top <= window.innerHeight * .3);
      setActive(bottom ? "contact" : current.at(-1)?.id ?? "home");
    }
    trackSection();
    window.addEventListener("scroll", trackSection, { passive: true });
    window.addEventListener("resize", trackSection);
    return () => {
      window.removeEventListener("scroll", trackSection);
      window.removeEventListener("resize", trackSection);
    };
  }, []);

  return (
    <header className="rail" onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <a className="mark" href="#home" aria-label="Tung Nguyen home" onClick={() => setOpen(false)}>
        <img src="/maple.svg" width="46" height="46" alt="" />
      </a>
      <button type="button" className="menu-toggle" aria-controls="navigation" aria-expanded={open} ref={trigger} onClick={() => setOpen(!open)}>
        {open ? "Close" : "Menu"}<i />
      </button>
      <nav className={open ? "open" : ""} id="navigation" aria-label="Portfolio">
        {navigation.map(([label, section]) => (
          <a key={section} href={`#${section}`} aria-current={active === section ? "location" : undefined} onClick={() => setOpen(false)}>{label}</a>
        ))}
        <a className="resume button" href={resume} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>Résumé <Arrow /></a>
      </nav>
    </header>
  );
}

// Hold the same slowly changing chords as the original portfolio.
const chords = [
  [110, 164.81, 246.94, 261.63, 329.63],
  [87.31, 130.81, 164.81, 220, 261.63],
  [130.81, 196, 246.94, 293.66, 329.63],
  [98, 146.83, 196, 220, 261.63],
];

function Sound() {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    const context = audio.current;
    if (!playing || !context) return;
    const volume = context.createGain();
    volume.gain.value = 0;
    volume.connect(context.destination);
    const voices = chords[0].map((frequency) => {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = frequency;
      oscillator.connect(volume);
      oscillator.start();
      return oscillator;
    });
    volume.gain.setTargetAtTime(0.023, context.currentTime, 0.6);
    let index = 0;
    const timer = window.setInterval(() => {
      index = (index + 1) % chords.length;
      voices.forEach((voice, i) => voice.frequency.setTargetAtTime(chords[index][i], context.currentTime, 1.8));
    }, 14000);
    return () => {
      window.clearInterval(timer);
      volume.gain.setTargetAtTime(0, context.currentTime, 0.06);
      voices.forEach((voice) => voice.stop(context.currentTime + 0.4));
    };
  }, [playing]);

  useEffect(() => () => { void audio.current?.close(); }, []);
  return (
    <button type="button" aria-pressed={playing} aria-label="Ambient sound" title={playing ? "Mute sound" : "Play ambient sound"} onClick={() => {
      audio.current ??= new AudioContext();
      void audio.current.resume();
      setPlaying(!playing);
    }}>
      <span className="waveform" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
    </button>
  );
}

type CoverProps = {
  canopy: RefObject<HTMLDivElement | null>;
  paused: boolean;
  onToggle: () => void;
  onShake: (x: number, y: number) => void;
};

export function Cover({ canopy, paused, onToggle, onShake }: CoverProps) {
  return (
    <section id="home">
      <Canopy canopy={canopy} paused={paused} onShake={onShake} />
      <div className="intro">
        <h1>I’m <a href="#profile">{profile.name}</a>, a {profile.role} in Ho Chi Minh City.</h1>
        <p>At <a href="#experience">Hilab Technology</a>, I built an AI pipeline that personalizes artwork for about {headlineStat.value}% of daily orders. I also co-built a search platform where teams ask questions in Vietnamese and trace answers back to company records.</p>
        <p>At <a href="#research">IEC Research Group</a>, I studied how long aircraft engines can keep running and when a flight should divert for maintenance.</p>
        <div className="actions">
          <a className="button primary" href="#experience">View work <Arrow direction="down" /></a>
          <a className="button" href={profile.github} target="_blank" rel="noreferrer">GitHub <Arrow /></a>
        </div>
      </div>
      <div className="drawing">
        <div className="controls">
          <Sound />
          <button type="button" className="motion" aria-label="Page motion" title={paused ? "Play animation" : "Pause animation"} aria-pressed={!paused} onClick={onToggle}>
            <span aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
