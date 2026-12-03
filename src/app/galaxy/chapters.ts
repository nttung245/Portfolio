import {
  certifications,
  composeLinks,
  contact,
  education,
  experiences,
  galaxy,
  headlineStat,
  objective,
  objectiveFocus,
  playground,
  playgroundWorlds,
  profile,
  skillGroups,
  toolCount,
} from "../content";

// The seven Chapters, in order, each on its own Planet. `orbit` is the Planet's orbital radius in
// Schwarzschild radii (it sets the clock rate shown when you land), `R` its size, `type` its surface
// in the scene shader, and `phase` where it starts on its orbit.
export type Chapter = {
  id: string;
  num: string;
  topic: string;
  orbit: number;
  R: number;
  type: number;
  phase: number;
  // Altitude in planet radii, horizon in normalized screen height, bank and lens in degrees.
  shot: { altitude: number; horizon: number; bank: number; lens: number; accent: string; bearing?: number; heading?: number; flyby?: boolean };
  body: () => string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (xs: string[]) => xs.map((x) => `<li>${esc(x)}</li>`).join("");
const out = (href: string, label: string, solid = false) =>
  `<a class="pill${solid ? " solid" : ""}" href="${esc(href)}" target="_blank" rel="noreferrer">${esc(label)} ↗</a>`;

// The degree runs September 2023 to June 2027.
const degreeProgress = () => {
  const a = new Date(2023, 8, 1).getTime(), b = new Date(2027, 5, 30).getTime();
  return Math.min(1, Math.max(0, (Date.now() - a) / (b - a)));
};

export const CHAPTERS: Chapter[] = [
  {
    id: "profile", num: "I", topic: "Profile", orbit: 11.6, R: 0.56, type: 0, phase: 0.9,
    shot: { altitude: 0.15, horizon: -0.13, bank: -5, lens: 48, accent: "#acd5df" },
    body: () => `
      <figure class="still"><img src="${galaxy.photo}" alt="${esc(galaxy.photoAlt)}" /></figure>
      <p class="lede">${esc(galaxy.profile)}</p>
      <dl class="facts" style="margin-top:24px">
        ${experiences.map((e, i) => `<div><dt class="mono">${i === 0 ? "Now" : "Also"}</dt><dd>${esc(`${e.role}, ${e.company}`)}</dd></div>`).join("")}
        <div><dt class="mono">Based in</dt><dd>${esc(profile.location)}</dd></div>
      </dl>
      <div class="links">${out(profile.github, "GitHub")}${out(profile.linkedin, "LinkedIn")}<button class="pill solid" data-go="contact">Contact</button></div>`,
  },
  {
    id: "objective", num: "II", topic: "Objective", orbit: 14.7, R: 0.72, type: 1, phase: 3.3,
    shot: { altitude: 0.32, horizon: 0.01, bank: 8, lens: 54, bearing: 29, heading: -38, accent: "#ebc18d" },
    body: () => `
      ${objective.map((p) => `<p class="lede">${esc(p)}</p>`).join("")}
      <p class="sub mono">Focus</p>
      <div class="chips">${objectiveFocus.map((x) => `<span>${esc(x)}</span>`).join("")}</div>`,
  },
  {
    id: "experience", num: "III", topic: "Experience", orbit: 17.9, R: 0.84, type: 2, phase: 5.5,
    shot: { altitude: 0.08, horizon: -0.01, bank: -4, lens: 46, bearing: -42, heading: 24, accent: "#97d8d5" },
    body: () => `
      <div class="bigstat"><span class="n display tab">${headlineStat.value}<small>%</small></span><p>${esc(headlineStat.caption)}</p></div>
      <hr class="rule" />
      ${experiences
        .map(
          (e) => `
      <section class="job">
        <header><h3>${esc(e.company)}</h3><span class="mono tab">${esc(e.period)}</span></header>
        <p class="role mono">${esc(e.role)}</p>
        <ul>${list(e.highlights)}</ul>
        ${e.more.length ? `<details class="more"><summary class="mono">More</summary><ul>${list(e.more)}</ul></details>` : ""}
        <p class="tech mono">${e.tech.map(esc).join(" · ")}</p>
      </section>`,
        )
        .join("")}`,
  },
  {
    id: "playground", num: "IV", topic: "Playground", orbit: 21.1, R: 0.76, type: 3, phase: 2.0,
    shot: { altitude: 0.18, horizon: -0.19, bank: -10, lens: 53, bearing: 65, heading: 12, accent: "#e9ab89" },
    body: () => `
      <p class="lede">${esc(playground.intro)}</p>
      <div class="worlds">
        ${playgroundWorlds
          .map(
            (w) => `
        <figure class="world"><div class="ph"><img class="night" src="${w.night}" alt="${esc(w.nightAlt)}" /><img class="day" src="${w.day}" alt="${esc(w.dayAlt)}" /></div>
          <figcaption><b>${esc(w.name)}</b><span class="mono tab">${w.facts.map(esc).join(" · ")}</span>
          <a class="live mono" href="${esc(w.live)}" target="_blank" rel="noreferrer">Run it live ↗</a></figcaption></figure>`,
          )
          .join("")}
      </div>
      <p class="lede" style="font-size:14.5px">${esc(playground.craft)}</p>
      <div class="links">${out(playground.project.href, `${playground.project.label} on GitHub`, true)}</div>
      <p class="credits mono">${playground.credits.map(esc).join("<br />")}</p>`,
  },
  {
    id: "skills", num: "V", topic: "Skills", orbit: 24.3, R: 0.72, type: 4, phase: 4.3,
    shot: { altitude: 0.1, horizon: 0.09, bank: 6, lens: 50, bearing: -24, heading: 0, accent: "#b1dfee" },
    body: () => `
      <p class="lede">${toolCount} ${esc(galaxy.skillsNote)}</p>
      <div style="margin-top:16px">${skillGroups
        .map((g) => `<section class="group"><h4 class="mono">${esc(g.name)}</h4><p>${g.items.map(esc).join("<span>·</span>")}</p></section>`)
        .join("")}</div>`,
  },
  {
    id: "education", num: "VI", topic: "Education", orbit: 27.5, R: 0.66, type: 5, phase: 0.15,
    shot: { altitude: 4.5, horizon: 0.08, bank: -8, lens: 52, accent: "#c9c0e4", flyby: true },
    body: () => {
      const p = degreeProgress();
      const [from, to] = education.period.split("–").map((x) => x.trim());
      return `
      <p class="lede">${esc(education.school)} <span style="color:var(--ink-3)">(${esc(education.short)})</span></p>
      <dl class="facts" style="margin-top:20px">
        <div><dt class="mono">Degree</dt><dd>${esc(education.degree)}</dd></div>
        <div><dt class="mono">GPA</dt><dd class="tab">${esc(education.gpa)}</dd></div>
      </dl>
      <div class="years"><p class="mono" style="color:var(--ink-3)">Degree progress</p>
        <div class="track-line"><div class="fill" style="width:${p * 100}%"></div><div class="now" style="left:${p * 100}%"></div></div>
        <div class="ends mono tab"><span>${esc(from)}</span><span>Now · ${Math.round(p * 100)}%</span><span>${esc(to)}</span></div></div>
      <p class="sub mono">Certifications</p>
      <ul class="certs">${certifications.map((c) => `<li><span>${esc(c.name)}</span><span class="mono tab">${esc(c.year)}</span></li>`).join("")}</ul>`;
    },
  },
  {
    id: "contact", num: "VII", topic: "Contact", orbit: 30.7, R: 0.62, type: 6, phase: 2.6,
    shot: { altitude: 0.12, horizon: 0.02, bank: 3, lens: 47, bearing: 22, heading: -13, accent: "#e9c697" },
    body: () => `
      <p class="talk display">${esc(contact.title)}</p>
      <p class="lede">${esc(contact.note)}</p>
      <a class="mail" href="mailto:${esc(profile.email)}">${esc(profile.email)}</a>
      <div class="links">${composeLinks.map((l, i) => out(l.href, l.label, i === 0)).join("")}${out(profile.github, "GitHub")}${out(profile.linkedin, "LinkedIn")}</div>`,
  },
];

// Addresses from earlier versions of the site: the day's Time slots and the old section names.
const legacy: Record<string, string> = {
  dawn: "profile", sunrise: "objective", midday: "experience", afternoon: "playground",
  sunset: "skills", dusk: "education", twilight: "contact",
  about: "objective", playlist: "experience", projects: "playground",
};

/** The Chapter a hash or path segment points at, or -1 for none. */
export function chapterIndex(key: string) {
  const k = key.replace(/^[#/]+/, "").replace(/\/+$/, "").toLowerCase();
  if (!k) return -1;
  const id = legacy[k] ?? k;
  return CHAPTERS.findIndex((c) => c.id === id);
}
