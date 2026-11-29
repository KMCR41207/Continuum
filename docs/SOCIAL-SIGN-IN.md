# Google and GitHub account access

Both Sign in and Create account use the same provider buttons. Supabase signs in an existing identity or creates its account on the first authorized login. Continuum then uses its existing workspace onboarding.

The website reads enabled providers from Supabase Auth's public settings. Buttons stay disabled until their provider is configured. No frontend feature flag or OAuth client secret is needed in `.env`. Keep email sign-in available during setup.

## Addresses for this installation

- Website: `http://127.0.0.1:5173`
- Website return URL: `http://127.0.0.1:5173/auth/callback`
- Provider callback: `https://vqpgclsyyivozgmgoueg.supabase.co/auth/v1/callback`

These two callback addresses have different purposes. Google and GitHub return to the Supabase callback. Supabase then returns to the website callback.

## Supabase

In Authentication → URL Configuration, allow the exact website return URL and set the website's Site URL. Retain `/app` and `/auth/password` redirects for existing email confirmation and password recovery. Add the production website's exact addresses when deploying.

In Authentication → Sign In / Providers, configure Google and GitHub with their respective client IDs and client secrets. Store the secrets only in Supabase provider settings. A Supabase service-role key cannot replace either provider's OAuth credentials.

## Google

Create a Google Cloud project for Continuum, configure its OAuth branding and audience, and create a Web application OAuth client. Use the website origin as its authorized JavaScript origin and the Supabase callback as its authorized redirect URI. Choose an appropriate support/contact email controlled by the owner. If the app is in testing, add the accounts that will test it. Public availability depends on Google's consent-screen publishing and verification requirements.

Continuum requests only `openid email profile`. Configure the resulting client ID and secret under the Google provider in Supabase.

## GitHub

Register an OAuth app under GitHub Settings → Developer settings → OAuth Apps:

- Name: Continuum
- Homepage: the website origin
- Callback: the Supabase callback above
- Description: Sign in to Continuum, a personal AI memory workspace.

Use an exact callback, with wildcard matching disabled. Create its client secret and configure the client ID and secret under GitHub in Supabase. Continuum requests `user:email`; it does not request repository scopes.

## Verification

Use a separate browser session to test both Sign in and Create account. Verify each provider redirects to its real authorization screen, then returns to `/auth/callback` and opens the workspace after authorization. Test cancellation and denied access as well. The shared Supabase client uses PKCE and automatically exchanges the callback code; the callback page does not exchange it a second time.

On 29 November 2026, 149 application tests passed, including seven social-auth tests. TypeScript and the production build passed. The live sign-in/sign-up screens correctly showed Google and GitHub as being set up, and a cancelled callback showed a recoverable error.

The owner subsequently created the separate Google project `Continuum` (`continuum-516215`) and completed its branding. A dedicated `Continuum Web` OAuth client was created with the local website origin and exact Supabase callback above. The existing Livaani client was not modified. A GitHub OAuth application named `Continuum` was also registered with that same callback, wildcard matching disabled and device flow disabled. GitHub account-owner verification completed and its client secret was generated. No paid service, free trial or billing activation was used.

The owner entered and saved the provider credentials. The Supabase dashboard subsequently showed both Google and GitHub enabled, and a fresh incognito website session showed both social login buttons active. Credentials belong only in Supabase's provider settings, never chat, frontend environment variables or this repository.

Live browser checks reached Google's genuine account sign-in page and GitHub's genuine account sign-in page from their respective website buttons. A return-address mismatch was found: Supabase's Site URL and sole redirect wildcard used `localhost`, while the website used `127.0.0.1`. The Site URL was corrected to `http://127.0.0.1:5173`; exact redirects for `/auth/callback`, `/app` and `/auth/password` on that origin were added and verified saved. The existing localhost redirect was retained.

Google's final account login, provider consent, successful callback exchange and testing-audience access still require verification beyond its account picker. Reaching a provider login page does not establish that its saved client secret or final token exchange works. Application tests likewise do not establish successful external authorization. GitHub's complete callback was subsequently verified as described below.

## Account selection and official logos

The sign-in and sign-up buttons use official, locally served Google and GitHub artwork. Both OAuth requests include `prompt=select_account`, supported by [Google](https://developers.google.com/identity/protocols/oauth2/web-server) and [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps). The provider presents accounts signed in to that browser profile; an incognito session cannot reuse the regular profile's provider sessions. Continuum does not read or publish a list of workspace members on the public login page.

Live checks on 29 November confirmed the updated logos render and Google shows the account chooser with the regular browser's existing accounts. The current `127.0.0.1` workspace session was preserved; `localhost` was used for an independent login attempt in the same browser profile. The GitHub authorization attempt exposed a configuration mistake: its saved Client ID was the Google Client ID, causing GitHub's 404 response. After the owner corrected the GitHub credentials, the browser displayed GitHub's account picker for the existing signed-in account. The owner continued authorization and the browser returned to `http://localhost:5173/app`, displaying first-workspace onboarding. This verifies GitHub authorization, the secret-backed code exchange, a website session and entry to onboarding; no workspace was created by the agent. The existing `127.0.0.1` workspace session was not signed out. Seven social-auth unit tests and the production build passed after adding the account-picker parameter.

Official setup references: [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Supabase GitHub sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).
