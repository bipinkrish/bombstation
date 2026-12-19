import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/chelsea-market";
import "@fontsource-variable/jetbrains-mono";
import "./styles/theme.css";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
