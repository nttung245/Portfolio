import type { ReactNode } from "react";
import { experiences, type Figure } from "../content";
import { Arrow } from "./Cover";
import { Artwork } from "./figures/Artwork";
import { Ask } from "./figures/Ask";
import { Diagram } from "./figures/Diagram";
import { Flight } from "./figures/Flight";

const figures: Record<Figure, (props: { paused: boolean }) => ReactNode> = {
  artwork: Artwork,
  ask: Ask,
  diagram: Diagram,
  flight: Flight,
};

export function Work({ paused }: { paused: boolean }) {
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
            {job.projects.map((project) => {
              const Drawing = project.figure && figures[project.figure];
              return (
                <section className="project" key={project.title}>
                  <h4>{project.title}</h4>
                  {project.stat && <p className="stat"><strong>{project.stat.value}</strong> {project.stat.label}</p>}
                  <p>{project.overview}</p>
                  {Drawing && <Drawing paused={paused} />}
                  <details className="technical">
                    <summary>Technical details<span className="sr-only"> for {project.title}</span></summary>
                    <ul>{project.details.map((text) => <li key={text}>{text}</li>)}</ul>
                  </details>
                  {project.code && (
                    <a className="code" href={project.code} target="_blank" rel="noreferrer">Code on GitHub <Arrow /></a>
                  )}
                </section>
              );
            })}
          </article>
        ))}
      </div>
    </section>
  );
}
