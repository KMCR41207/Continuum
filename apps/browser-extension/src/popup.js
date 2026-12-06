import { api, settings, save } from "./lib/storage.js";
import { fetchProjects, testConnection } from "./lib/api.js";
import { sendToChat } from "./lib/chat-tabs.js";
import { conversationWebsite } from "./lib/website.js";

const statusDot   = document.querySelector("#status-dot");
const statusText  = document.querySelector("#status-text");
const autoBadge   = document.querySelector("#auto-badge");
const pausedBadge = document.querySelector("#paused-badge");
const projectSel  = document.querySelector("#project-select");
const captureBtn  = document.querySelector("#capture-now");
const optionsBtn  = document.querySelector("#open-options");
const lastStatus  = document.querySelector("#last-status");
const openLink    = document.querySelector("#open-continuum");

function setStatus(text, type) {
  statusText.textContent = text;
  statusDot.className = "status-dot" + (type ? ` ${type}` : "");
}

function setBadge(el, value, onLabel, offLabel, pauseMode) {
  if (pauseMode) {
    el.textContent = "Paused";
    el.className = "badge badge-pause";
  } else if (value) {
    el.textContent = onLabel;
    el.className = "badge badge-on";
  } else {
    el.textContent = offLabel;
    el.className = "badge badge-off";
  }
}

async function init() {
  const config = await settings();
  if (config.queueNotice) lastStatus.textContent = config.queueNotice;

  // Show history
  if (config.history?.length > 0) {
    const last = config.history[0];
    lastStatus.textContent = last.status;
    const at = new Date(last.at);
    if (Number.isFinite(at.getTime())) {
      document.querySelector('#last-time').textContent = at.toLocaleString();
    }
  }

  // Auto / paused badges
  setBadge(autoBadge, config.auto, "On", "Off");
  setBadge(pausedBadge, config.paused, "Yes", "No", config.paused);

  // Not configured — still try to load projects with whatever we have
  if (!config.token) {
    setStatus("Not configured — open Settings", "err");
    return;
  }
  if (!config.endpoint) {
    setStatus("No endpoint — open Settings", "err");
    return;
  }

  // Load projects immediately — don't wait for testConnection
  loadProjects(config);

  // Test connection (non-blocking status update)
  try {
    setStatus("Connecting…");
    const validation = await api.runtime.sendMessage({type:'validate'});
    if (!validation?.authenticated) throw Error(validation?.error || 'Connection not authenticated');
    if (!config.consent || (!config.chatgpt && !config.claude)) {
      setStatus('Authenticated — capture not authorized', 'warn');
    } else if (config.paused) {
      setStatus("Connected — capture paused", "warn");
    } else if (!config.auto) {
      setStatus("Connected — manual capture only", "warn");
    } else {
      setStatus(validation.lastCaptureSucceeded ? 'Authenticated — last capture succeeded' : 'Authenticated — awaiting first capture', "ok");
    }
  } catch (err) {
    setStatus(err.message, "err");
    // Don't return — projects may still load fine
  }
}

async function loadProjects(config) {
  try {
    const projects = await fetchProjects(config);
    // Remove all options except the first (Global)
    while (projectSel.options.length > 1) projectSel.remove(1);
    projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === config.project) opt.selected = true;
      projectSel.appendChild(opt);
    });
    if (!config.project) projectSel.value = "";
  } catch { /* non-fatal */ }
}

// Project selection
projectSel.addEventListener("change", async () => {
  const id = projectSel.value;
  const name = id ? projectSel.options[projectSel.selectedIndex].textContent : "";
  await api.runtime.sendMessage({ type: "set_project", project: id, projectName: name });
  lastStatus.textContent = 'Project selected. Review and authorize this destination in Settings.';
});

// Capture now
captureBtn.addEventListener("click", async () => {
  captureBtn.disabled = true;
  const orig = captureBtn.innerHTML;
  captureBtn.textContent = "Capturing…";
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) { lastStatus.textContent = "No active tab."; return; }
    const hostname = new URL(tab.url || "").hostname;
    if (!["chatgpt.com", "claude.ai"].includes(hostname)) {
      lastStatus.textContent = "Open ChatGPT or Claude first.";
      return;
    }
    const response = await sendToChat(tab.id, { type: "manual_capture" });
    lastStatus.textContent = response?.status || response?.error || "Capture did not complete.";
  } catch (err) {
    lastStatus.textContent = /receiving end does not exist|could not establish connection/i.test(err.message)
      ? "Refresh this ChatGPT or Claude tab, then try Capture now again."
      : `Error: ${err.message}`;
  } finally {
    captureBtn.disabled = false;
    captureBtn.innerHTML = orig;
  }
});

document.querySelector("#identify-message").addEventListener("click", async () => {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !["chatgpt.com", "claude.ai"].includes(new URL(tab.url || "").hostname)) {
      lastStatus.textContent = "Open a ChatGPT or Claude conversation first.";
      return;
    }
    await sendToChat(tab.id, { type: "identify_message" });
    window.close();
  } catch (err) { lastStatus.textContent = `Error: ${err.message}`; }
});

optionsBtn.addEventListener("click", () => api.runtime.openOptionsPage());

openLink.addEventListener("click", async () => {
  try {
    const config = await settings();
    await api.tabs.create({ url: conversationWebsite(config.appUrl) });
  } catch (error) {
    lastStatus.textContent = `Could not open Continuum: ${error.message} Check the website address in Settings.`;
  }
});

init();
