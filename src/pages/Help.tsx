import { Link } from "react-router-dom";
import {SetupVideo, setupTutorials} from '../components/SetupVideo';

export function Help() {
  return <div className="content inner-page docs-page setup-help">
    <span className="eyebrow">HELP / GET STARTED</span>
    <h1>Connect your tools.<br /><em>Continue your work.</em></h1>
    <p className="page-intro">Follow these steps once, then let your permitted AI tools read and save project progress in Continuum.</p>
    <section aria-labelledby="walkthrough-title" className="help-video-section">
      <h2 id="walkthrough-title">Watch the setup walkthrough</h2>
      <p>Real website recording with a disposable test workspace. Sign-in, private token entry and IDE trust prompts are not recorded. The video shows the setup guide and project/connection screens; follow the written commands below in your own terminal.</p>
      <video controls preload="none" playsInline poster="/help/continuum-setup-0.3.0-poster.jpg" aria-label="Continuum setup walkthrough" width="1280" height="720">
        <source src="/help/continuum-setup-0.3.0.webm" type="video/webm" />
        <track kind="captions" src="/help/continuum-setup-0.3.0.vtt" srcLang="en" label="English" default />
        Your browser cannot play this video. Follow the written steps below.
      </video>
      <p><a href="/help/continuum-setup-0.3.0.webm" download>Download the walkthrough</a> · <a href="#setup-steps">Read the complete steps</a></p>
    </section>
    <section className="help-tool-videos" aria-labelledby="tool-videos-title">
      <h2 id="tool-videos-title">A separate video for each setup</h2>
      <p>These recordings demonstrate version 0.3.0. Use the updated 0.4.0 written commands for independent IDE credentials and guided local storage. Each recording includes English captions and a downloadable video.</p>
      <nav className="help-chapters" aria-label="Setup videos">
        {setupTutorials.map(tutorial => <a key={tutorial.id} href={`#video-${tutorial.id}`}>{tutorial.title}</a>)}
      </nav>
      {setupTutorials.map(tutorial => <div key={tutorial.id} id={`video-${tutorial.id}`}>
        <SetupVideo id={tutorial.id} headingId={`help-video-${tutorial.id}`} />
        <p><Link to={`/app/tools?tool=${tutorial.id}`}>Open {tutorial.title.toLowerCase()} in Tools setup</Link></p>
      </div>)}
    </section>
    <nav className="help-chapters" aria-label="Setup chapters">
      <a href="#help-account">1. Account and storage</a><a href="#help-project">2. Project and access</a><a href="#help-install">3. Install</a><a href="#help-connect">4. Connect an IDE</a><a href="#help-verify">5. Verify</a><a href="#help-troubleshoot">Troubleshooting</a>
    </nav>
    <div id="setup-steps" className="help-steps">
      <section id="help-account"><h2>1. Sign in and connect your storage</h2>
        <p><Link to="/signin">Sign in to Continuum</Link>. If you are asked to connect your database, open <Link to="/storage">My database setup</Link> and follow its steps. For a new, empty Supabase project, download and apply the schema there. Existing databases need a reviewed upgrade, not a fresh schema replay.</p>
        <p>Use your project URL and publishable/anon key. Your personal database account is separate from your Supabase dashboard login and database administrator password. Keep RLS enabled and keep service-role keys out of the website, extension and IDE.</p>
      </section>
      <section id="help-project"><h2>2. Create a project and scoped connection</h2>
        <p>Open <Link to="/app/projects">Projects</Link>, choose New project and save a name. Then open <Link to="/app/connections">Connections</Link> and create access for your IDE.</p>
        <p>For project progress sharing, enable Retrieval and Writing and grant only that project. For read-only access, enable Retrieval only. For browser capture, create a separate Capture credential. Leave Global access off unless you need it.</p>
        <p>Copy the token privately when it is issued. Never paste it into an AI chat, a video or source control. A scoped token is different from a Supabase API key.</p>
      </section>
      <section id="help-install"><h2>3. Install the published CLI</h2>
        <p>Install Node.js 22.16 or newer, then open a terminal. These commands work in PowerShell, macOS and Linux shells; installation has been verified on Windows.</p>
        <pre className="standalone-code"><code>{'npm install -g "@manicharan.reddy/continuum@0.4.0"\ncontinuum --version'}</code></pre>
        <p>The version should be 0.4.0. Installation adds the <code>continuum</code> command. It does not start chat capture or change IDE settings.</p>
      </section>
      <section id="help-connect"><h2>4. Sign in, bind the project and connect an IDE</h2>
        <p>For Personal Supabase, choose your IDE and project on <Link to="/app/tools?tool=mcp">Tools setup</Link>, authorize its own connection and copy the terminal credential. For Local storage, follow the <Link to="/local">guided Local storage setup</Link>.</p>
        <pre className="standalone-code"><code>{'continuum login --ide codex --project YOUR_PROJECT_UUID\ncontinuum sync bind YOUR_PROJECT_UUID --ide codex\ncontinuum mcp on --ide codex\ncontinuum setup-ide --approve --ide codex --hooks codex\ncontinuum sync pull --ide codex'}</code></pre>
        <p>Run the generated commands from your project folder and paste the terminal credential only into the private login prompt. Repeat with an independent credential for each IDE.</p>
        <p>Restart the IDE. In Codex, open <code>/hooks</code> and review/trust the exact Continuum hooks. Setup preserves unrelated MCP entries. Claude Code needs its installed CLI; Kiro registration is manual and uses <code>continuum mcp serve</code>.</p>
      </section>
      <section id="help-verify"><h2>5. Confirm that sharing works</h2>
        <ol><li>Diagnose must report a valid token, a connected credential and the intended permissions.</li><li>Ask the first agent: “Read this project's latest Continuum context before working, and save verified progress when finished.”</li><li>Check the write acknowledgement: it must contain <code>persisted: true</code>, an update ID and a revision.</li><li>Switch to the second agent on the same project and request a fresh read. It should retrieve the saved update and revision.</li></ol>
        <p>Explicit Codex/Cursor sharing is verified. Cursor's asynchronous startup hook may miss the first model request; ask for a fresh MCP read when context is absent. Stop hooks retry already-authored reports; they do not invent progress or guarantee publication after every turn.</p>
        <p>For automatic browser chat capture, follow <Link to="/app/tools?tool=extension">Browser extension setup</Link>. The extension is separate from the npm package. Verify captured messages and later updates in Conversations. Unsigned Firefox builds are temporary developer installations.</p>
      </section>
      <section id="help-troubleshoot"><h2>If something does not work</h2>
        <dl><dt>“Looking for funding” after npm install</dt><dd>Installation succeeded. The notice is optional. Hide it with <code>npm config set fund false</code>.</dd>
          <dt>“continuum” is not recognized</dt><dd>Close and reopen the terminal after installation. Check Node/npm installation and your npm executable path.</dd>
          <dt>Login rejected or connection unavailable</dt><dd>Confirm the selected storage destination, use a current scoped token from that database, and run <code>continuum diagnose</code>. Do not switch databases as a workaround.</dd>
          <dt>Cannot publish progress</dt><dd>Verify Writing and project access, and check whether the credential/device was revoked. Retain the same retry identifier until persistence is acknowledged.</dd>
          <dt>A checkpoint was queued while offline</dt><dd>Reconnect and run <code>continuum sync flush --agent codex</code> using the same agent label. Supported lifecycle reads retry one queued report per invocation. There is no always-running retry daemon.</dd>
          <dt>The extension was updated</dt><dd>Reload the extension and refresh the provider tab. Check capture authorization, provider toggle, pause state and destination project.</dd></dl>
      </section>
    </div>
  </div>;
}
