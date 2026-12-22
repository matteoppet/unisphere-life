import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import type { NavTab } from "./types/academic";

const rootEl = document.getElementById("root")!;
const tabAttr = rootEl.dataset.initialTab as NavTab | undefined;

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <App initialTab={tabAttr} />
    </ErrorBoundary>
    <Analytics />
  </StrictMode>
);
