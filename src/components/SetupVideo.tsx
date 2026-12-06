export const setupTutorials = [
  {
    id: 'extension',
    title: 'Browser extension setup',
    description: 'Download the browser package, create scoped capture access and connect the extension to your project.',
    limits: 'Recorded on the live website and the actual extension Settings page. Browser file-picker installation and signed-in provider chat capture are not filmed. Unsigned Firefox builds are temporary developer installations.',
    steps: [
      'Download and extract the Chrome/Edge ZIP. Open your browser Extensions page, enable Developer mode and choose Load unpacked.',
      'Create a connection with Capture. The current project picker also needs Retrieval; grant only your destination project, leave Writing and global access off and restrict conversation history.',
      'Open extension Settings. For personal storage, enter your own Supabase URL, public key and scoped capture token. Set the Continuum website address separately.',
      'The recording shows an earlier consent flow. In the updated source version, capture defaults off: test the connection, choose the destination and each provider, select optional attachment metadata and automatic capture, then explicitly authorize the displayed capture summary. Updates require reconfirmation. Settings save automatically.',
      'Open a saved supported chat. Verify it appears in Conversations and later messages update the same conversation.',
    ],
  },
  {
    id: 'mcp',
    title: 'MCP and IDE setup',
    description: 'Choose Codex, Cursor, Claude Code or Kiro, follow the project-specific commands and check saved progress.',
    limits: 'Recorded on the live website. Private CLI login and a real checkpoint readback were checked off-screen. Native IDE registration, trust prompts and automatic hooks are not demonstrated.',
    steps: [
      'Create a connection with Retrieval and Writing for project-progress sharing. Grant only the intended project.',
      'Select your IDE and project in Tools setup. Install the public CLI, configure your personal database and sign in privately.',
      'Bind the project UUID and run the displayed MCP registration and approved setup commands. Kiro registration remains manual; Claude Code requires its installed CLI.',
      'Restart your IDE and review its trust prompts. In Codex, review the exact Continuum hooks with /hooks. Run continuum diagnose.',
      'Ask one agent to publish verified progress. Confirm persisted: true and a revision, then request a fresh read from the second agent on the same project.',
    ],
  },
  {
    id: 'connectors',
    title: 'Scoped connector setup',
    description: 'Create, validate and revoke a credential with only the access your tool needs.',
    limits: 'Recorded on the live website using disposable test credentials. A Continuum connector grants scoped access; it is not provider OAuth or proof of a live provider session.',
    steps: [
      'Open Connections, choose New connection, select the intended provider or client and enter a recognizable name.',
      'Choose Capture, Retrieval and Writing independently. For read-only context, enable Retrieval alone.',
      'Grant only the required projects and history range. Review authorization, then create the credential.',
      'Copy the password-masked token privately and test the connection. Enter it only in the intended client’s private setup prompt.',
      'Review activity and expiry. Rotate to replace a token, or Disconnect and revoke when access is no longer needed.',
    ],
  },
] as const;

export type SetupTutorialId = typeof setupTutorials[number]['id'];

export function SetupVideo({id, headingId}: {id: SetupTutorialId; headingId: string}) {
  const tutorial = setupTutorials.find(item => item.id === id)!;
  const path = `/help/continuum-${id}-setup-0.3.0`;
  return <section className="setup-tutorial" aria-labelledby={headingId}>
    <h3 id={headingId}>{tutorial.title} video</h3>
    <p>{tutorial.description}</p>
    <video key={id} controls preload="none" playsInline width="1280" height="720"
      poster={`${path}-poster.jpg`} aria-label={`${tutorial.title} walkthrough`}>
      <source src={`${path}.webm`} type="video/webm" />
      <track kind="captions" src={`${path}.vtt`} srcLang="en" label="English" default />
      Follow the written steps below if your browser cannot play this video.
    </video>
    <p className="setup-tutorial-links"><a href={`${path}.webm`} download>Download this video</a><a href={`${path}.vtt`} download>Download captions</a></p>
    <p className="setup-tutorial-limits">{tutorial.limits} Sign-in and storage authentication were completed privately for a disposable account. No secret token is shown.</p>
    <details>
      <summary>Read the step-by-step instructions</summary>
      <ol>{tutorial.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </details>
  </section>;
}
