import { useEffect, useState } from "react";
import { Arrow, Cover, Navigation } from "./components/Cover";
import {
  certifications, composeLinks, contact, education, experiences, objective,
  profile, skillGroups,
} from "./content";
import { MarginLines } from "./components/MarginLines";

function Work() {
  return (
    <section className="spread" id="experience">
      <h2>Work</h2>
      <div>
        {experiences.map((job) => (
          <article className="job" key={job.id} id={job.id}>
            <div className="line">
              <h3>{job.company}</h3>
              <span className="period">{job.period}</span>
            </div>
            <p className="job-role">{job.role}</p>
            {job.projects.map((project) => (
              <section className="project" key={project.title}>
                <h4>{project.title}</h4>
                <p>{project.overview}</p>
                <details>
                  <summary>Technical details<span className="sr-only"> for {project.title}</span></summary>
                  <ul>{project.details.map((text) => <li key={text}>{text}</li>)}</ul>
                </details>
              </section>
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}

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

  useEffect(() => {
    // Resolve deep links after the section anchors have mounted.
    const section = document.getElementById(window.location.hash.slice(1));
    section?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    <div className={paused ? "paused" : undefined}>
      <div className="guides" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <Navigation />
      <main>
        <Cover paused={paused} onToggle={() => setPaused(value => !value)} />
        <div className="sections">
          <MarginLines />
          <Work />
          <About />
          <Contact />
        </div>
      </main>
    </div>
  );
}
