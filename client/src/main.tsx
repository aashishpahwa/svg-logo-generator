import { createRoot } from "react-dom/client";
import App, { preloadIconPage, preloadTextPage } from "./App";
import "./index.css";

const mount = () => createRoot(document.getElementById("root")!).render(<App />);

// Routes whose hero the server already painted wait for their chunk, so the first render
// replaces it with the same hero instead of a blank fallback.
const route = location.pathname.replace(/\/+$/, "");
if (route === "/svg-icon-generator") preloadIconPage().then(mount, mount);
else if (route === "/svg-text-generator") preloadTextPage().then(mount, mount);
else mount();
