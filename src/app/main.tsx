import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { music } from "./music";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
music.init();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
