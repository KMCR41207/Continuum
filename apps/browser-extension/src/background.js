import { api, settings, save } from "./lib/storage.js";
import { upload, testConnection, disconnect } from "./lib/api.js";
import { restoreChatTabs } from "./lib/chat-tabs.js";
import { normalizedConversation, contentHash, withoutAttachments, chatPath } from "./lib/normalizer.js";

let serial = Promise.resolve();
async function connectionKey(config) {
  return contentHash({endpoint:config.endpoint,token:config.token,key:config.supabaseKey,project:config.project || ''});
}
async function connectionStatus(config) {
  const configured = Boolean(config.token?.startsWith('ctm_') && config.endpoint);
  const key = await connectionKey(config);
  const saved = config.connectionStatus;
  const fresh = saved?.key === key && Number.isFinite(saved.checkedAt) && Date.now()-saved.checkedAt >= 0 && Date.now()-saved.checkedAt < 300000;
  const state = !configured ? 'unconfigured' : fresh ? saved.state : saved?.key === key ? 'stale' : 'configured';
  const capture = config.lastCapture;
  return {configured,connectionState:state,validating:state==='validating',authenticated:state==='authenticated',
    connected:state==='authenticated',lastCaptureSucceeded:capture?.key===key && capture.succeeded===true,
    lastCaptureAt:capture?.key===key ? capture.at : null};
}
async function markConnection(config,state) {
  await save({connectionStatus:{key:await connectionKey(config),state,checkedAt:Date.now()}});
}

function destinationKey(endpoint, project, url, credential) {
  return JSON.stringify([endpoint, project || "", url, credential]);
}

async function record(status) {
  const config = await settings();
  await save({ history: [{ at: new Date().toISOString(), status }, ...config.history].slice(0, 50) });
}

async function flush() {
  const config = await settings();
  if (!config.consent || config.paused) return;
  if (!config.token) return;

  for (const item of [...config.queue]) {
    // Re-read config each iteration in case it changed
    const current = await settings();
    if (!current.consent || current.paused || !current.token) break;
    if (!current[item.provider]) continue;
    if (item.attempts >= 5) continue;
    if (item.next > Date.now()) continue;
    // Endpoint must match what was set at capture time
    if (item.endpoint !== current.endpoint) continue;
    // Never replay a previous account's transcript with a replacement token.
    // Legacy unbound items require a fresh capture under the current account.
    if (!item.credential || item.credential !== await contentHash({ token: current.token })) continue;

    try {
      // The toggle may have been switched off after this item was queued.
      const conversation = current.captureFiles === false
        ? { ...item.conversation, messages: withoutAttachments(item.conversation.messages) }
        : item.conversation;
      await upload({ ...current, project: item.project }, conversation);
      const uploaded = {...current,project:item.project};
      await markConnection(uploaded,'authenticated');
      await save({lastCapture:{key:await connectionKey(uploaded),succeeded:true,at:new Date().toISOString()}});
      const latest = await settings();
      await save({
        queue: latest.queue.filter((q) => q.hash !== item.hash),
        sent: [...latest.sent, item.hash].slice(-200),
        lastSent: Object.fromEntries(Object.entries({ ...latest.lastSent, [destinationKey(item.endpoint, item.project, item.conversation.metadata.url, item.credential)]: item.hash }).slice(-200)),
      });
      const projectName = item.projectName ? ` → ${item.projectName}` : "";
      await record(`Saved to Continuum${projectName}. Review memories in Continuum.`);
    } catch (err) {
      await markConnection(current,err.code === 'unauthorized' || err.code === 'forbidden' ? 'invalid' : 'offline');
      await save({lastCapture:{key:await connectionKey(current),succeeded:false,at:new Date().toISOString()}});
      const latest = await settings();
      const attempts = item.attempts + 1;
      const delay = Math.min(3600000, 10000 * 2 ** item.attempts);
      await save({
        queue: latest.queue.map((q) =>
          q.hash === item.hash
            ? { ...q, attempts, next: Date.now() + delay }
            : q
        ),
      });
      await record(`Capture failed (attempt ${attempts}/5): ${err.message}`);
    }
  }
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  const controls = ['set_project','flush','validate','clear_queue','disconnect','erase_extension_data'];
  if (!message || typeof message !== 'object' || !['status','capture',...controls].includes(message.type)) {
    respond({error:'Unsupported message'});return false;
  }
  const sameExtension = Boolean(api.runtime.id && sender?.id === api.runtime.id);
  const trustedPage = sameExtension && ['popup.html','options.html'].some(path=>sender.url === api.runtime.getURL(path));
  let chatSender = false;
  try {
    const url = new URL(sender?.url);
    chatSender = sameExtension && Boolean(sender.tab) && url.protocol === 'https:' && !url.username && !url.password && ['chatgpt.com','claude.ai'].includes(url.hostname);
  } catch {}
  if (controls.includes(message.type) ? !trustedPage : message.type === 'capture' ? !chatSender : !trustedPage && !chatSender) {
    respond({error:'Invalid sender'});return false;
  }
  // Status queries are read-only — handle immediately outside the serial queue
  // to avoid hanging if the queue is blocked or the SW just woke up.
  if (message.type === "status") {
    settings().then(async (config) => {
      const hasToken = Boolean(config.token && config.token.startsWith("ctm_"));
      const hasEndpoint = Boolean(config.endpoint);
      // Warn if token hasn't been refreshed in 30 days
      const tokenAge = config.tokenSavedAt
        ? (Date.now() - new Date(config.tokenSavedAt).getTime()) / (1000 * 60 * 60 * 24)
        : 0;
      const tokenStale = hasToken && tokenAge > 30;
      respond({
        active: config.consent && config[message.provider] && !config.paused,
        auto: config.auto,
        project: config.project || null,
        projectName: config.projectName || null,
        ...await connectionStatus(config),
        tokenStale,
      });
    }).catch(() => {
      respond({ connected: false, active: false, auto: false, project: null, projectName: null, tokenStale: false });
    });
    return true;
  }

  serial = serial.catch(() => {}).then(async () => {
    if (message.type === 'erase_extension_data' && message.confirmation !== 'ERASE EXTENSION DATA') return {error:'Type ERASE EXTENSION DATA to confirm. Saved storage content is not erased by this action.'};
    if (message.type === 'disconnect' || message.type === 'erase_extension_data') {
      const config = await settings();
      let revoked = !config.token;
      if(config.token)try {await disconnect(config);revoked=true;}catch{}
      const credential = await contentHash({token:config.token});
      await save({token:'',tokenSavedAt:'',supabaseKey:'',consent:false,consentRevision:0,connectionStatus:null,lastCapture:null,
        queue:config.queue.filter(item=>item.endpoint !== config.endpoint || item.credential !== credential)});
      if(message.type === 'erase_extension_data')await save({queue:[],history:[],sent:[],lastSent:{},queueNotice:''});
      return {disconnected:true,revoked,erased:message.type==='erase_extension_data',remaining:'Saved conversations, memories, projects and files in SQLite, Drive or Supabase remain. Other devices and backups remain.',...(!revoked ? {warning:'Remote revocation could not be confirmed. Revoke this credential in Connections before using it elsewhere.'} : {})};
    }
    if (message.type === 'clear_queue') {
      await save({queue:[],queueNotice:'Offline capture queue cleared. Saved content remains in your storage.'});
      return {ok:true};
    }
    if (message.type === 'validate') {
      const config = await settings();
      await markConnection(config,'validating');
      try {
        const result = await testConnection(config);
        const permissions = result?.permissions || result;
        if (!permissions || !['capture','retrieval','writing'].some(key=>typeof permissions[key] === 'boolean')) throw Error('No valid authentication acknowledgement');
        await markConnection(config,'authenticated');
        return {ok:true,permissions,...await connectionStatus(await settings())};
      } catch (error) {
        await markConnection(config,error.code === 'unauthorized' || error.code === 'forbidden' ? 'invalid' : 'offline');
        return {error:'Connection validation failed. Check credentials or network.',...await connectionStatus(await settings())};
      }
    }
    if (message.type === "capture") {
      if (!sender.tab || !sender.url) return { error: "Invalid sender" };

      const config = await settings();
      const hostname = new URL(sender.url).hostname;
      const provider =
        hostname === "chatgpt.com" ? "chatgpt" :
        hostname === "claude.ai" ? "claude" : null;

      if (!provider) return { error: "Unsupported provider" };
      if (!config.consent) return { error: "Capture not authorized. Enable consent in settings." };
      if (!config[provider]) return { error: `${provider} capture is disabled in settings.` };
      if (config.paused) return { error: "Capture is paused." };
      if (message.automatic && !config.auto) return { error: "Auto-capture is disabled." };  // Return error so test can check
      if (!config.token) return { error: "No token configured. Open extension settings." };

      let conversation;
      try {
        // MessageSender.url can retain the document's original address after
        // pushState navigation. Use the address read alongside the messages.
        const source = new URL(message.url ?? sender.url);
        if (source.origin !== new URL(sender.url).origin || source.protocol !== "https:" || source.username || source.password) {
          return { error: "Conversation address does not match the sending site." };
        }
        if (!chatPath(provider, source.href)) {
          return { status: "Waiting for this chat to get its own address.", pending: true };
        }
        // Respect "Capture files and images": strip references before they are
        // normalized, queued or hashed, so nothing about the files is uploaded.
        const messages = config.captureFiles === false ? withoutAttachments(message.messages) : message.messages;
        conversation = normalizedConversation(provider, messages, message.title, source.href, {
          providerProject: typeof message.providerProject === "string" ? message.providerProject : "",
        });
      } catch (err) {
        return { error: `Content error: ${err.message}` };
      }

      const credential = await contentHash({ token: config.token });
      const destination = destinationKey(config.endpoint, config.project, conversation.metadata.url, credential);
      const hash = await contentHash({ ...conversation, destination });

      // Duplicate check — already sent
      if (config.lastSent[destination] === hash) {
        return { status: "Already captured. No duplicate created." };
      }

      // Duplicate check — already queued
      if (!config.queue.some((q) => q.hash === hash)) {
        // A newer snapshot of the same chat supersedes any older queued one.
        const queue = config.queue.filter((q) => destinationKey(q.endpoint, q.project, q.conversation?.metadata?.url, q.credential) !== destination);
        if (queue.length >= 20) {
          return { error: "Queue full. Check network and retry later." };
        }
        await save({
          queue: [
            ...queue,
            {
              hash,
              queuedAt: Date.now(),
              credential,
              provider,
              conversation,
              endpoint: config.endpoint,
              project: config.project || null,
              projectName: config.projectName || null,
              attempts: 0,
              next: 0,
            },
          ],
        });
      }

      // Attempt immediate upload
      await flush();

      // Check if it went through
      const after = await settings();
      if (after.lastSent[destination] === hash) {
        const projectName = config.projectName ? ` → ${config.projectName}` : "";
        return { status: `Saved to Continuum${projectName}.` };
      }

      const queued = after.queue.find((q) => q.hash === hash);
      if (queued && queued.attempts > 0) {
        const last = after.history[0]?.status || "Upload failed.";
        return { error: queued.attempts >= 5 ? `${last} Open settings to retry.` : `${last} Will retry automatically.` };
      }

      return { status: "Queued for upload." };
    }

    // ── Project selection from popup/web app ──────────────────────────────
    if (message.type === "set_project") {
      const current = await settings();
      const project = message.project || '';
      await save({ project, projectName: message.projectName || "",
        ...(project !== current.project ? {consent:false,consentRevision:0} : {}) });
      return { ok: true };
    }

    // ── Manual flush trigger ───────────────────────────────────────────────
    if (message.type === "flush") {
      await flush();
      return { ok: true };
    }

    return {};
  });

  serial.then(respond, (err) =>
    respond({ error: err?.message || "Extension error. Check service worker." })
  );
  return true;  // Keep message channel open for async response
});

// Periodic retry alarm
api.alarms.create("retry", { periodInMinutes: 1 });
api.alarms.onAlarm.addListener(() => {
  serial = serial.catch(() => {}).then(flush);
});

// Keep capture credentials and queued transcripts out of content-script contexts.
// Service workers, popup and options pages are trusted extension contexts and
// retain access. Content scripts use the narrow runtime-message interface above.
async function resetStorageAccess() {
  try {
    await api.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
  } catch {
    /* unsupported or rejected: the default access level already applies */
  }
}
api.runtime.onInstalled.addListener(async details => {
  if(details?.reason === 'update')await save({consent:false,consentRevision:0,chatgpt:false,claude:false,auto:false,captureFiles:false,
    queueNotice:'Extension updated. Review the captured data, destination and providers in Settings and authorize capture again.'});
  await resetStorageAccess();
  await restoreChatTabs().catch(error=>console.warn('[Continuum] Could not reconnect open chat tabs:',error.message));
});
// Also repair older installs that exposed storage to content scripts.
void resetStorageAccess();
