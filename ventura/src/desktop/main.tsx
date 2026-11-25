import { createRoot } from "react-dom/client";
import "@fontsource-variable/instrument-sans";
import DesktopApp from "./DesktopApp";
import { ensureSeed } from "@/features/trips";
import "@/index.css";

ensureSeed();

createRoot(document.getElementById("root")!).render(<DesktopApp />);
