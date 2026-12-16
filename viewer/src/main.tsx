import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/geist-mono";
import { App } from "./app.tsx";
import "./style.css";
import "./inspection.css";
import "./review.css";
import "./app-shell.css";
// The one light theme. Last, so its values win.
import "./tokens.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
