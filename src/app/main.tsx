import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { boot } from "./boot";
import { music } from "./music";
import { sfx } from "./sfx";
import { store } from "./store";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
music.init();
sfx.init();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
boot(store.ui.help);
