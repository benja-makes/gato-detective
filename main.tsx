import { createRoot } from "react-dom/client";
import { GatoGame } from "@/components/gato-game";
import "@/styles.css";

const container = document.getElementById("root");
if (!container) throw new Error("Falta el elemento #root en index.html");

createRoot(container).render(<GatoGame />);
