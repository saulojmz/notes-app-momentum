import { createRoot } from "react-dom/client";
import "@fontsource-variable/instrument-sans";
import App from "./App.tsx";
import { ensureSeed } from "./features/trips";
import "./index.css";

ensureSeed();

createRoot(document.getElementById("root")!).render(<App />);
