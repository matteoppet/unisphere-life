import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import "./index.css";
import { LandingPage } from "./pages/LandingPage";

const rootEl = document.getElementById("intro-root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <LandingPage />
      <Analytics />
    </StrictMode>
  );
}
