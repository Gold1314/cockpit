import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

// Record this page load for `bun run stats`. Once per load, outside React so StrictMode can't
// double it, and never in the way of rendering: a failure is only logged.
fetch("/api/opens", { method: "POST" })
  .then((res) => {
    if (!res.ok) console.error("Could not record today's open", res.status);
  })
  .catch((err) => console.error("Could not record today's open", err));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
