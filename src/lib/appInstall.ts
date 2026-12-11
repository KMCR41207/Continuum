type InstallPrompt = Event & {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
};

let installPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();

function setInstallPrompt(prompt: InstallPrompt | null) {
  installPrompt = prompt;
  for (const listener of listeners) listener();
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  setInstallPrompt(event as InstallPrompt);
});
window.addEventListener("appinstalled", () => setInstallPrompt(null));

export function subscribeToInstallPrompt(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getInstallPrompt() {
  return installPrompt;
}

export async function promptAppInstall() {
  if (!installPrompt) return "unavailable";
  const prompt = installPrompt;
  setInstallPrompt(null);
  return (await prompt.prompt()).outcome;
}
