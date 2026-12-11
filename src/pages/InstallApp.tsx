import { useState, useSyncExternalStore } from "react";
import { Notice } from "../components/ui";
import { getInstallPrompt, promptAppInstall, subscribeToInstallPrompt } from "../lib/appInstall";

export function InstallApp() {
  const prompt = useSyncExternalStore(subscribeToInstallPrompt, getInstallPrompt);
  const [installed, setInstalled] = useState(() =>
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  const [status, setStatus] = useState("");

  async function install() {
    try {
      const outcome = await promptAppInstall();
      if (outcome === "accepted") setInstalled(true);
      else if (outcome === "dismissed") setStatus("Installation cancelled. You can install from your browser menu.");
    } catch {
      setStatus("The browser could not open its install prompt. Try its browser menu.");
    }
  }

  return <div className="content inner-page">
    <h1>Install Continuum</h1>
    <section className="app-section" aria-label="Install app">
      {installed ? <p>Continuum is installed on this device.</p> : <>
        {prompt && <button className="button" type="button" onClick={() => void install()}>Install app</button>}
        {status && <Notice>{status}</Notice>}
        <ul>
          <li><strong>iPhone or iPad</strong> Open the browser share menu and choose Add to Home Screen.</li>
          <li><strong>Android</strong> Open the browser menu and choose Install app or Add to Home screen.</li>
          <li><strong>Desktop</strong> Use the browser's install icon or menu. In Safari on Mac, choose File, then Add to Dock.</li>
        </ul>
      </>}
    </section>
    <section className="app-section" aria-label="Update app">
      <h2>Update Continuum</h2>
      <p>The installed web app loads updates from this website. Save any open work, then reload the app to load the latest published version.</p>
      <button className="button secondary" type="button" onClick={() => window.location.reload()}>Reload to update</button>
    </section>
  </div>;
}
