import ReactDOM from "react-dom/client";
import App from "./App";
import { isMacPlatform } from "./lib/platform";
import "./styles.css";

// The stylesheet keys window transparency off these, so they are set before
// the first paint.
const windowRole = new URLSearchParams(window.location.search).get("window");
document.body.dataset.window = windowRole === "overlay" ? "overlay" : "main";
document.body.dataset.platform = isMacPlatform() ? "macos" : "other";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <App />,
);
