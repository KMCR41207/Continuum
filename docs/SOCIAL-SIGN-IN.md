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

Both Supabase providers remain disabled until their credentials are entered and saved by the owner. The Google provider panel is prepared in the dashboard; the new credentials are available in their respective Google and GitHub tabs. Do not close Google's one-time secret dialog before saving its credential securely. Never paste either secret into chat, frontend environment variables or this repository. Computer-control credential-entry rules require the owner to enter and submit new credentials directly.

After provider configuration, verify the website return URL allowlist, the Google testing audience, and actual sign-in/account creation for each provider. Those live authorization flows remain unverified; application tests do not establish that external provider configuration works.

Official setup references: [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Supabase GitHub sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).
