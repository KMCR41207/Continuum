import type { LucideIcon } from "lucide-react";
import {useState} from 'react';
import {useRecords} from '../../lib/useRecords';
import {
  ArrowRight,
  Cable,
  CheckCircle2,
  KeyRound,
  Puzzle,
  ServerCog,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { personalStorageRequired } from "../../lib/supabase";
import {SetupVideo} from '../../components/SetupVideo';
import {runtimeSelected} from '../../lib/runtimeBackend';
import {readRuntimePair} from '../../lib/runtimeStorage';

type ToolId = "extension" | "mcp" | "connectors";

type SetupStep = {
  title: string;
  description: string;
  command?: string;
  action?: { label: string; to: string };
};

type ToolGuide = {
  id: ToolId;
  label: string;
  eyebrow: string;
  description: string;
  time: string;
  icon: LucideIcon;
  requirements: string[];
  steps: SetupStep[];
  checks: string[];
};

const guides: ToolGuide[] = [
  {
    id: "extension",
    label: "Browser extension",
    eyebrow: "AUTOMATIC CHAT CAPTURE",
    description:
      "Capture visible, authorized ChatGPT or Claude conversations and keep saved chats updated as new messages appear.",
    time: "About 5 minutes",
    icon: Puzzle,
    requirements: [
      "Chrome, Edge, or Firefox",
      "A Continuum project for captured chats",
      "A scoped Capture credential, with Retrieval for the project picker",
    ],
    steps: [
      {
        title: "Download the extension",
        description:
          "Download and extract the versioned browser package linked above.",

      },
      {
        title: "Load it in your browser",
        description:
          "In Chrome or Edge, open the extensions page, enable Developer mode, choose Load unpacked, and select the extracted Chrome extension folder.",
      },
      {
        title: "Create capture access",
        description:
          "Create a connection with Conversation capture enabled. The current extension project picker also requires Retrieval. Grant only the destination project, restrict conversation history and leave Writing and Global access off. Copy the token privately when it appears.",
        action: { label: "Create scoped connection", to: "/app/connections" },
      },
      {
        title: "Connect the extension",
        description:
          "Open extension Settings. For personal storage, enter your Supabase URL and public key plus the capture token. Set the Continuum website address separately and test the connection. Select your destination and each provider, choose whether to include attachment names and links, and choose automatic or manual capture. Finally review the data and destination summary and explicitly authorize capture. Capture defaults off, and updates require reconfirmation. Settings save automatically.",
      },
      {
        title: "Capture and confirm",
        description:
          "Open a saved conversation on a supported site. The Continuum status should report capture activity. Use Capture now once, then confirm the conversation appears in Continuum; later messages update the same saved conversation.",
        action: {
          label: "Check captured conversations",
          to: "/app/conversations",
        },
      },
    ],
    checks: [
      "The extension reports Authenticated; last capture succeeds separately",
      "The correct destination project is selected",
      "A captured chat appears in Conversations",
      "Adding a message updates the existing chat instead of creating a duplicate",
    ],
  },
  {
    id: "mcp",
    label: "MCP for IDEs",
    eyebrow: "LIVE CONTEXT IN YOUR IDE",
    description:
      "Let Codex, Cursor, Claude Code, or another MCP client read the latest permitted Continuum context.",
    time: "About 4 minutes",
    icon: ServerCog,
    requirements: [
      "Node.js 22.16+ and the published Continuum CLI",
      "An MCP-compatible IDE or agent",
      "A retrieval-enabled scoped credential",
      "Writing permission when publishing project progress",
    ],
    steps: [
      {
        title: "Choose what the IDE can read",
        description:
          "Create a separate connection with Retrieval enabled. For project progress sharing, also enable Writing and select that project. Capture can remain off. For read-only access, leave Writing off.",
        action: { label: "Create MCP credential", to: "/app/connections" },
      },
      {
        title: "Sign the local CLI in",
        description:
          "Install the published CLI, configure your personal database when applicable, then run login. Review the requested scope and enter the scoped token only in the private local prompt.",
        command: "continuum login",
      },
      {
        title: "Register Continuum with your IDE",
        description:
          "Run the command for the client you use. Repeat it with cursor or claude when needed.",
        command:
          "continuum mcp on --agents codex\ncontinuum mcp on --agents cursor\ncontinuum mcp on --agents claude",
      },
      {
        title: "Restart and diagnose",
        description:
          "Restart the IDE so it loads the MCP server, then verify the saved token, connection, and permissions.",
        command: "continuum diagnose",
      },
      {
        title: "Use current conversation context",
        description:
          "Open Chat links, copy an IDE prompt, and paste it into your agent. Each get_conversation call reads the latest permitted saved messages rather than a frozen copy.",
        action: { label: "Open Chat links", to: "/app/links" },
      },
    ],
    checks: [
      "Diagnose reports a valid token and connected status",
      "The IDE lists Continuum MCP tools",
      "get_conversation can read an allowed conversation",
      "A fresh read includes newly captured messages",
    ],
  },
  {
    id: "connectors",
    label: "Connectors",
    eyebrow: "SCOPED ACCESS CONTROL",
    description:
      "Create and manage the credentials used by extensions, MCP clients, and other approved tools.",
    time: "About 3 minutes",
    icon: Cable,
    requirements: [
      "A Continuum workspace",
      "The client or source you intend to connect",
      "A clear project and permission scope",
    ],
    steps: [
      {
        title: "Start a new connection",
        description:
          "Open Connections, choose New connection, select the intended provider or client, and give the credential a name you will recognize later.",
        action: { label: "Open Connections", to: "/app/connections" },
      },
      {
        title: "Choose independent permissions",
        description:
          "Enable only what this client needs: Capture stores conversations, Retrieval reads permitted context, and Writing proposes new memories or updates.",
      },
      {
        title: "Limit the scope",
        description:
          "Select specific projects or conversations and, when available, a history window. Avoid Global access unless the client truly needs the whole workspace.",
      },
      {
        title: "Create and copy the credential",
        description:
          "Accept the authorization statement, create the connection, and copy the token immediately. Continuum shows the full token only once; never place it in chat or source control.",
      },
      {
        title: "Validate, monitor, and revoke",
        description:
          "Test the credential in the intended client, review its recent activity, and rotate or revoke it from Connections if a device is lost or the scope changes.",
        action: { label: "Review connection activity", to: "/app/connections" },
      },
    ],
    checks: [
      "The connection shows the intended permissions",
      "Only the required projects or conversations are granted",
      "The client passes its connection test",
      "Recent activity appears and revocation remains available",
    ],
  },
];

const validToolIds = new Set<ToolId>(guides.map((guide) => guide.id));

export function ToolsSetupPage() {
  const projects=useRecords<{id:string;name:string}>('projects');
  const [params, setParams] = useSearchParams();
  const [project,setProject]=useState(() => params.get("project") ?? "");
  const [allowRuntimeWrite, setAllowRuntimeWrite] = useState(false);
  const [client,setClient]=useState(() => {
    const requested = params.get("client");
    return requested && ["codex", "cursor", "claude", "kiro"].includes(requested) ? requested : "codex";
  });
  const selectedProject=projects.data.find(p=>p.id===project)||(!project ? projects.data[0] : undefined);
  const requested = params.get("tool") as ToolId | null;
  const selectedId =
    requested && validToolIds.has(requested) ? requested : "extension";
  const selected = guides.find((guide) => guide.id === selectedId) ?? guides[0];
  const SelectedIcon = selected.icon;

  function selectGuide(id: ToolId) {
    setParams({ tool: id }, { replace: true });
  }

  if(runtimeSelected()){
    const pair=readRuntimePair();
    if (!pair) return <Link to="/app/storage">Pair your storage to set up tools</Link>;
    const requestedProject = params.get("project");
    if (requestedProject && requestedProject !== pair.project_id) return <section className="app-section">
      <h1>Connect the requested project</h1>
      <p role="alert">This browser is paired with a different project. Pair the requested project before setting up an IDE.</p>
      <Link to="/app/storage">Open storage setup</Link>
    </section>;
    return <>
      <div className="page-header"><div><h1>Tools setup</h1><p>Connect tools to the selected {pair.provider} project.</p></div></div>
      <section className="app-section">
        <h2>Runtime CLI and IDE setup</h2>
        <p>Use Continuum 0.4.0 on the paired computer. Each IDE receives its own project credential.</p>
        <label htmlFor="runtime-ide">IDE</label>
        <select id="runtime-ide" value={client} onChange={event => { setClient(event.target.value); setAllowRuntimeWrite(false); }}>
          {["codex", "cursor", "claude", "kiro"].map(name => <option key={name}>{name}</option>)}
        </select>
        <label><input type="checkbox" checked={allowRuntimeWrite} onChange={event => setAllowRuntimeWrite(event.target.checked)} /> Allow this IDE to publish project updates</label>
        <pre><code>{`continuum sync bind ${pair.project_id} --ide ${client} --provider ${pair.provider} --approve${allowRuntimeWrite ? " --write" : ""}\ncontinuum mcp on --ide ${client}\ncontinuum setup-ide --approve --ide ${client}${client === "kiro" ? "" : ` --hooks ${client}`}\ncontinuum sync pull --ide ${client}`}</code></pre>
        <p>Restart the IDE and review its trust prompt. In Kiro, open <strong>MCP Servers</strong>, select <strong>Enable MCP</strong> if shown, and check that <strong>continuum-project</strong> appears before using the tools.</p>
      </section>
      <section className="app-section">
        <h2>Browser extension pairing</h2>
        <p><a href="/downloads/continuum-chrome-0.2.6.zip" download>Chrome/Edge extension 0.2.6</a> · <a href="/downloads/continuum-firefox-0.2.6.zip" download>Firefox developer extension 0.2.6 (experimental)</a></p>
        <ol>
          <li>Download and extract the extension. Load it in Chrome or Edge using Developer mode. Firefox installation is temporary until signed.</li>
          <li>Open extension Settings and copy its displayed extension origin.</li>
          <li>In a separate terminal, start <code>continuum {pair.provider === "drive" ? "drive" : "storage"} bridge --project {pair.project_id} --origin EXACT_EXTENSION_ORIGIN --port 3103 --capture --approve</code>.</li>
          <li>Enter the returned runtime address (usually http://127.0.0.1:3103) and one-use code in extension Settings. Pair the selected provider. Keep both runtimes running.</li>
          <li>Review the data, destination and providers, then approve capture.</li>
          <li>Capture an authorized conversation and use its ID to retrieve it through MCP. Keep the runtime running.</li>
        </ol>
        <Link to="/app/storage">View storage status</Link>
      </section>
    </>;
  }

  return (
    <>
      <div className="page-header tools-setup-header">
        <div>
          <span className="eyebrow">CONNECT ONCE. CONTINUE ANYWHERE.</span>
          <h1>Tools setup</h1>
          <p>
            Choose how you want to connect Continuum, then follow one focused
            setup path from installation to verification.
          </p>
        </div>
      </div>

      <section className="tools-setup-layout" aria-label="Continuum tool setup">
        <section className="app-section" style={{gridColumn:'1 / -1'}}>
          <h2>Public CLI and IDE setup</h2>
          <p>Continuum 0.4.0 requires Node 22.16 or newer. Follow the commands below from your project folder; direct personal-storage synchronization does not require cloning this repository or running a backend.</p>
          <p><Link to="/help">Watch the setup video and follow the complete guide</Link></p>
          <label>IDE<select aria-label="IDE" value={client} onChange={e=>setClient(e.target.value)}>{['codex','claude','cursor','kiro'].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Project<select aria-label="Project" value={selectedProject?.id||''} onChange={e=>setProject(e.target.value)}>{projects.data.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {personalStorageRequired && selectedProject && (
            <p><Link className="button secondary" to={`/app/connections?project=${selectedProject.id}&client=${client}`}>Authorize IDE access for this project</Link></p>
          )}
          {personalStorageRequired && selectedProject && (
            <>
              <p>Create a separate credential for this IDE. Use <strong>Copy terminal credential</strong> and paste it into the hidden login prompt.</p>
              <pre>{`npm install -g "@manicharan.reddy/continuum@0.4.0"\ncontinuum login --ide ${client} --project ${selectedProject.id}\ncontinuum sync bind ${selectedProject.id} --ide ${client}\ncontinuum mcp on --ide ${client}\ncontinuum setup-ide --approve --ide ${client}${client === "kiro" ? "" : ` --hooks ${client}`}\ncontinuum sync pull --ide ${client}`}</pre>
              {(client === "cursor" || client === "claude") && <p>Experimental native lifecycle integration. Verify retrieval and publication in your installed agent session.</p>}
            </>
          )}
          {!personalStorageRequired && <pre>{`npm install -g "@manicharan.reddy/continuum@0.4.0"\ncontinuum login\n${selectedProject?`continuum sync bind ${selectedProject.id}\n`:'# Create a project, then bind its UUID before syncing.\n'}${client==='kiro'?'# Kiro MCP command: continuum mcp serve':`continuum mcp on --agents ${client}`}\ncontinuum setup-ide --approve${client==='kiro'?'':` --hooks ${client}`}\ncontinuum diagnose`}</pre>}
          {personalStorageRequired && !selectedProject && <p>Create a project first to see its setup commands.</p>}
          <p>Approve configuration changes explicitly, then restart and trust the integration in your IDE. Claude Code must be installed. In Kiro, select <strong>Enable MCP</strong> in <strong>MCP Servers</strong> if shown and check for <strong>continuum-project</strong>. Personal users must select their own database before login and use a scoped token from it.</p>
          <p><a href="/downloads/continuum-chrome-0.2.6.zip" download>Chrome/Edge extension 0.2.6</a> · <a href="/downloads/continuum-firefox-0.2.6.zip" download>Firefox developer extension 0.2.6 (experimental)</a></p>
          <p>Extract the Chrome ZIP, enable Developer mode in Extensions, and Load unpacked. Unsigned Firefox packages support temporary developer installation only; permanent distribution needs Mozilla signing. Configure your own destination/token in Settings.</p>
          <p>Update: <code>npm install -g "@manicharan.reddy/continuum@latest"</code>. Remove adapters and hooks with <code>continuum setup-ide --approve --remove --hooks codex,cursor</code>, remove MCP entries with <code>continuum mcp off --agents codex,cursor</code>, log out, then <code>npm uninstall -g "@manicharan.reddy/continuum"</code>. Use only the clients you previously configured.</p>
        </section>
        {personalStorageRequired ? <div className="notice" style={{ gridColumn: "1 / -1" }}>
          <strong>Your tools must use your personal database.</strong>
          <p>In extension Settings, choose the direct Supabase connection and use the URL and public key from My database setup. Create its capture token in this workspace. Do not use the shared Render API for personal storage.</p>
          <p>For MCP, run configure-storage with your personal URL and public key before login, as shown above. Remove obsolete CONTINUUM_API_URL overrides. The local CLI stores your selected destination and scoped token privately; never put a service-role key in MCP settings.</p>
          <p>Optional background extraction/indexing needs a separately configured worker. It is not required for CLI/MCP project-progress synchronization. Worker deployment is an operator task; keep its server credentials out of the browser, extension and MCP client.</p>
          <Link className="text-link" to="/storage">Open My database setup</Link>
        </div> : null}
        <div className="tool-picker" role="tablist" aria-label="Setup type">
          {guides.map((guide) => {
            const Icon = guide.icon;
            const active = guide.id === selected.id;
            return (
              <button
                key={guide.id}
                id={`tool-tab-${guide.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`tool-panel-${guide.id}`}
                className={active ? "active" : ""}
                onClick={() => selectGuide(guide.id)}
              >
                <span className="tool-picker-icon" aria-hidden="true">
                  <Icon size={21} />
                </span>
                <span>
                  <strong>{guide.label}</strong>
                  <small>{guide.description}</small>
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <article
          className="tool-guide"
          id={`tool-panel-${selected.id}`}
          role="tabpanel"
          aria-labelledby={`tool-tab-${selected.id}`}
        >
          <header className="tool-guide-header">
            <div className="tool-guide-mark" aria-hidden="true">
              <SelectedIcon size={25} />
            </div>
            <div>
              <span className="eyebrow">{selected.eyebrow}</span>
              <h2>{selected.label}</h2>
              <p>{selected.description}</p>
            </div>
            <span className="tool-time">{selected.time}</span>
          </header>

          <SetupVideo key={selected.id} id={selected.id} headingId={`tool-video-${selected.id}`} />

          <aside className="tool-requirements" aria-label="Before you start">
            <KeyRound size={18} aria-hidden="true" />
            <div>
              <strong>Before you start</strong>
              <ul>
                {selected.requirements.map((requirement) => (
                  <li key={requirement}>{requirement}</li>
                ))}
              </ul>
            </div>
          </aside>

          <ol className="tool-steps">
            {selected.steps.map((step, index) => (
              <li key={step.title}>
                <span className="tool-step-number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                  {step.command ? (
                    <pre className="tool-command">
                      <code>{step.command}</code>
                    </pre>
                  ) : null}
                  {step.action ? (
                    <Link
                      className="text-link tool-step-link"
                      to={step.action.to}
                    >
                      {step.action.label}
                      <ArrowRight size={15} />
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>

          <section className="tool-verification">
            <div>
              <CheckCircle2 size={21} aria-hidden="true" />
              <h3>Setup is complete when</h3>
            </div>
            <ul>
              {selected.checks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </section>
        </article>
      </section>
    </>
  );
}
