import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import App from "./app/App";
import "./styles/index.css";

// Retain links from the older day-cycle and galaxy portfolios.
const aliases: Record<string, string> = {
  dawn: "profile", sunrise: "objective", midday: "experience", afternoon: "experience",
  sunset: "skills", dusk: "education", twilight: "contact", about: "profile",
  playlist: "experience", projects: "experience", playground: "experience", work: "experience",
};
const sections = ["home", "profile", "objective", "experience", "research", "skills", "education", "contact"];
function resolveSection(address: string) {
  const key = address.replace(/^[#/]+|\/+$/g, "").toLowerCase();
  const section = aliases[key] ?? key;
  return sections.includes(section) ? section : "";
}
function normalizeAddress() {
  const { pathname, hash, search } = window.location;
  const section = resolveSection(pathname) || resolveSection(hash);
  if (pathname !== "/" || (section && hash !== `#${section}`)) {
    window.history.replaceState(null, "", `/${search}${section ? "#" + section : hash}`);
    document.getElementById(section)?.scrollIntoView();
  }
}

normalizeAddress();
window.addEventListener("hashchange", normalizeAddress);
createRoot(document.getElementById("root")!).render(<App />);
