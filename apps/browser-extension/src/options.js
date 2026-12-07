import { api, settings, save } from "./lib/storage.js";
import { testConnection, fetchProjects, isSupabaseEndpoint, assertPublicKey } from "./lib/api.js";
import { conversationWebsite } from "./lib/website.js";
import {pairRuntime,runtimeEndpoint} from './lib/runtime.js';

const form = document.querySelector("#settings");
const statusEl = document.querySelector("#status");
const historyEl = document.querySelector("#history");
const projectSelect = document.querySelector("#project-select");
// Every checkbox preference saved to storage.
const TOGGLES = ["consent", "chatgpt", "claude", "captureFiles", "auto", "paused"];
document.querySelector('#runtime-origin').textContent=api.runtime.getURL('').replace(/\/$/,'');
document.querySelector('#pair-runtime').addEventListener('click',async()=>{
  const code=document.querySelector('#runtime-code');
  try{
    const endpoint=runtimeEndpoint(form.elements.endpoint.value);
    if(!await api.permissions.request({origins:[endpoint+'/*']}))throw Error('Runtime permission was not granted');
    const paired=await pairRuntime(endpoint,code.value,document.querySelector('#runtime-provider').value);
    await save(paired);code.value='';location.reload();
  }catch(error){code.value='';setStatus(error.message,'err');}
});

function setStatus(text, type) {
  statusEl.textContent = text;
  statusEl.className = ["show", type].filter(Boolean).join(" ");
}

// ── Load saved settings ───────────────────────────────────────────────────────
const config = await settings();

form.elements["endpoint"].value = config.endpoint || "http://127.0.0.1:3101";
form.elements["token"].value = config.token || "";
form.elements["supabaseKey"].value = config.supabaseKey || "";
form.elements["appUrl"].value = config.appUrl;
const workspaceLink = document.querySelector('#workspace-link');
function updateWorkspaceLink(value) {
  try { workspaceLink.href = conversationWebsite(value); }
  catch { workspaceLink.removeAttribute('href'); }
}
updateWorkspaceLink(config.appUrl);
const consentSummary = document.querySelector('#consent-summary');
function describeConsent() {
  const providers = ['chatgpt','claude'].filter(name=>form.elements[name].checked);
  let destination = 'Choose a destination';
  try { destination = new URL(form.elements.endpoint.value).origin; } catch {}
  const project = projectSelect.selectedOptions[0]?.textContent || 'Global (no project)';
  consentSummary.textContent = `Capture visible messages, chat titles and source addresses${form.elements.captureFiles.checked ? ', plus attachment names and links (no file contents)' : ''} from ${providers.join(', ') || 'no providers selected'} and send them to ${destination}, project: ${project}. Changing this selection requires authorization again.`;
}

for (const name of TOGGLES) {
  if (form.elements[name]) form.elements[name].checked = Boolean(config[name]);
}
describeConsent();

historyEl.textContent = config.history.length > 0
  ? config.history.map((item) => `${item.at}\n  ${item.status}`).join("\n\n")
  : "No history yet.";
if (config.queueNotice) setStatus(config.queueNotice);

// ── Load projects ─────────────────────────────────────────────────────────────
async function loadProjects(cfg) {
  while (projectSelect.options.length > 1) projectSelect.remove(1);
  if (!cfg.token || !cfg.endpoint) return;
  try {
    const projects = await fetchProjects(cfg);
    projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === cfg.project) opt.selected = true;
      projectSelect.appendChild(opt);
    });
    if (!cfg.project) projectSelect.value = "";
  } catch { /* non-fatal */ }
}
await loadProjects(config);

// ── Save form ─────────────────────────────────────────────────────────────────
async function saveForm(authorize = false) {
  const previous = await settings();
  const data = {
    endpoint: (form.elements["endpoint"].value || "").trim(),
    token: (form.elements["token"].value || "").trim(),
    supabaseKey: (form.elements["supabaseKey"].value || "").trim(),
    appUrl: (form.elements["appUrl"].value || "").trim(),
  };
  try { data.appUrl = new URL(conversationWebsite(data.appUrl)).origin; }
  catch (error) { setStatus(error.message, "err"); return false; }
  for (const name of TOGGLES) {
    data[name] = form.elements[name]?.checked ?? false;
  }
  // Stamp when the token was saved so stale-token warnings work
  if (data.token && data.token !== config.token) {
    data.tokenSavedAt = new Date().toISOString();
  }
  const selectedOpt = projectSelect.options[projectSelect.selectedIndex];
  data.project = projectSelect.value || "";
  data.projectName = data.project ? (selectedOpt?.textContent || "") : "";
  describeConsent();
  const changed = ['endpoint','token','project','chatgpt','claude','captureFiles','auto'].some(key=>data[key] !== previous[key]);
  if (authorize && data.consent && !data.chatgpt && !data.claude) {
    form.elements.consent.checked = false;
    setStatus('Select each provider you authorize before enabling capture.', 'err');
    return false;
  }
  if (authorize && data.consent && (data.chatgpt || data.claude)) {
    data.consentRevision = 1;
  } else if (changed || !data.consent) {
    data.consent = false;
    data.consentRevision = 0;
    form.elements.consent.checked = false;
  }

  if (data.endpoint) {
    try {
      const u = new URL(data.endpoint);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Invalid protocol");
      if (isSupabaseEndpoint(u)) assertPublicKey(data.supabaseKey);
      // Only request optional host permissions for non-Supabase, non-localhost endpoints
      // (Supabase and localhost are already in host_permissions / optional_host_permissions)
      const isLocal = ["127.0.0.1", "localhost"].includes(u.hostname);
      if (!isSupabaseEndpoint(u)) {
        const granted = await api.permissions.contains({ origins: [u.origin + "/*"] });
        if (!granted && !await api.permissions.request({ origins: [u.origin + "/*"] })) {
          throw new Error("Allow access to the selected server to connect.");
        }
      }
    } catch (err) {
      setStatus(`Invalid endpoint: ${err.message}`, "err");
      return false;
    }
  }

  await save(data);
  updateWorkspaceLink(data.appUrl);
  setStatus("Saved.", "ok");
  await loadProjects(data);
  return true;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  setStatus("Saving…");
  await saveForm();
});

// Auto-save checkboxes
for (const name of TOGGLES) {
  form.elements[name]?.addEventListener("change", () => saveForm(name === 'consent'));
}

// Auto-save token (debounced)
let tokenTimer;
form.elements["token"]?.addEventListener("input", () => {
  clearTimeout(tokenTimer);
  tokenTimer = setTimeout(() => {
    if (form.elements["token"].value.length > 10) saveForm();
  }, 800);
});

form.elements["supabaseKey"]?.addEventListener("change", () => saveForm());
form.elements["endpoint"]?.addEventListener("change", () => saveForm());
form.elements["appUrl"]?.addEventListener("change", () => saveForm());

// Project change
projectSelect.addEventListener("change", async () => {
  await saveForm();
  const name = projectSelect.options[projectSelect.selectedIndex]?.textContent || "";
  setStatus(projectSelect.value ? `Project: ${name}` : "Project: global", "ok");
});

// ── Test connection ───────────────────────────────────────────────────────────
document.querySelector("#test-btn").addEventListener("click", async () => {
  setStatus("Testing…");
  try {
    if (!await saveForm()) return;
    const cfg = await settings();
    const result = await api.runtime.sendMessage({type:'validate'});
    if (!result?.authenticated) throw Error(result?.error || 'Connection not authenticated');
    const permissions = result.permissions || result;
    const perms = ["capture", "retrieval", "writing"].filter((k) => permissions[k]);
    setStatus(`✓ Connected. Permissions: ${perms.join(", ") || "none"}`, "ok");
    await loadProjects(cfg);
  } catch (err) {
    setStatus(`✗ ${err.message}`, "err");
  }
});

// ── Retry ─────────────────────────────────────────────────────────────────────
document.querySelector("#retry").addEventListener("click", async () => {
  const current = await settings();
  await save({ queue: current.queue.map((item) => ({ ...item, attempts: 0, next: 0 })) });
  await api.runtime.sendMessage({ type: "flush" });
  setStatus("Retry requested.", "ok");
});

// ── Clear ─────────────────────────────────────────────────────────────────────
document.querySelector("#clear").addEventListener("click", async () => {
  const result = await api.runtime.sendMessage({type:'clear_queue'});
  setStatus(result?.ok ? 'Offline queue cleared. Saved conversations and memories remain.' : 'Queue could not be cleared.',result?.ok ? 'ok' : 'err');
});
document.querySelector('#disconnect').addEventListener('click',async()=>{
  const result=await api.runtime.sendMessage({type:'disconnect'});
  form.elements.token.value='';form.elements.supabaseKey.value='';form.elements.consent.checked=false;
  setStatus(`${result.warning || 'Credential revoked and disconnected.'} ${result.remaining}`,result.revoked?'ok':'err');
});
document.querySelector('#erase-extension').addEventListener('click',async()=>{
  const confirmation=prompt('Deletes extension credentials, queued uploads, capture history and duplicate markers. Does NOT delete stored content in SQLite, Drive or Supabase. Type ERASE EXTENSION DATA to confirm.');
  if(confirmation!=='ERASE EXTENSION DATA')return;
  const result=await api.runtime.sendMessage({type:'erase_extension_data',confirmation});
  if(result.erased)location.reload();else setStatus(result.error || 'Erasure not acknowledged.','err');
});
