import React from "react";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./chords.css";
import "./teleprompter.css";
import "./glass.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
