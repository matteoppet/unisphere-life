import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import "./index.css";
import { AuthPage } from "./pages/AuthPage";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthPage />
    <Analytics />
  </StrictMode>
);
