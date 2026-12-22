import { useCallback, useEffect, useRef, useState } from "react";
import { Arrow, Cover, Navigation } from "./components/Cover";
import {
  certifications, composeLinks, contact, education, objective, profile,
  skillGroups,
} from "./content";
import { FallingLeaves, type Shake } from "./components/FallingLeaves";
import { MarginLines } from "./components/MarginLines";
import { Work } from "./components/Work";

function About() {
  return (
    <section className="spread" id="profile">
      <h2>About</h2>
      <div id="objective">
        {objective.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <div>
        <div id="skills">
          <h3>Skills</h3>
          <dl>{skillGroups.map((group) => (
            <div key={group.name}><dt>{group.name}</dt><dd>{group.items.join(", ")}</dd></div>
          ))}</dl>
        </div>
        <div id="education">
          <h3>Education</h3>
          <p><strong>{education.school}</strong><br />{education.degree}</p>
          <p className="period">{education.period}</p>
          <dl>
            <div><dt>GPA</dt><dd>{education.gpa}</dd></div>
            <div><dt>English</dt><dd>{education.english}</dd></div>
            {certifications.map((item) => (
              <div key={item.name}><dt>Certification</dt><dd>{item.name} ({item.year})</dd></div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function Contact() {
  return (
    <footer id="contact" className="spread">
      <h2>{contact.title}</h2>
      <div>
        <p>{contact.note}</p>
        <a className="email" href={`mailto:${profile.email}`}>{profile.email} <Arrow /></a>
        <div className="links">
          {[...composeLinks, { label: "GitHub", href: profile.github }, { label: "LinkedIn", href: profile.linkedin }].map(({ label, href }) => (
            <a key={label} href={href} target="_blank" rel="noreferrer">{label} <Arrow /></a>
          ))}
        </div>
        <a className="back" href="#home">Back to top <Arrow direction="up" /></a>
      </div>
    </footer>
  );
}

export default function App() {
  const [paused, setPaused] = useState(false);
  const [shake, setShake] = useState<Shake>();
  const canopy = useRef<HTMLDivElement>(null);
  const onShake = useCallback((x: number, y: number) => setShake({ x, y }), []);

  useEffect(() => {
    // Resolve deep links after the section anchors have mounted.
    const section = document.getElementById(window.location.hash.slice(1));
    section?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    <div className={paused ? "paused" : undefined}>
      <div className="guides" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <FallingLeaves canopy={canopy} paused={paused} shake={shake} />
      <Navigation />
      <main>
        <Cover canopy={canopy} paused={paused} onToggle={() => setPaused(value => !value)} onShake={onShake} />
        <div className="sections">
          <MarginLines />
          <Work paused={paused} />
          <About />
          <Contact />
        </div>
      </main>
    </div>
  );
}
