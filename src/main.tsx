import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jost/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import App from "./app/App.tsx";
import { CHAPTERS, chapterIndex } from "./app/galaxy/chapters";
import "./styles/index.css";

// One page. Paths and hashes from earlier versions of the site (/experience, #midday, #about, …)
// land on the Chapter that now holds their content; any other path goes to the galaxy.
const { pathname, hash } = window.location;
const fromPath = pathname !== "/" ? chapterIndex(pathname) : -1;
const fromHash = chapterIndex(hash);
if (pathname !== "/" || (fromHash >= 0 && hash.slice(1) !== CHAPTERS[fromHash].id)) {
  const i = fromPath >= 0 ? fromPath : fromHash;
  window.history.replaceState(null, "", i >= 0 ? `/#${CHAPTERS[i].id}` : `/${hash}`);
}

createRoot(document.getElementById("root")!).render(<App />);
