# Email confirmation rollout

The account and personal database have different authentication sessions. Keep their credentials and callback handling separate.

On December 20, the live account project's Site URL was correctly set to the production website. Its seven redirect URLs included the existing OAuth and password callbacks, but not `/auth/confirm`. Custom SMTP was disabled and the template editor requires it. Supabase's [default SMTP service](https://supabase.com/docs/guides/auth/auth-smtp) only delivers to organization members, so public signup cannot pass acceptance until an authorized email sender is configured. Free Supabase supports custom SMTP. Do not disable email confirmation or open project membership to public users.

## Continuum account project

In the account project's Authentication URL settings, set the Site URL to the published Continuum origin and allow its exact `/auth/confirm`, `/auth/callback` and `/auth/password` URLs. Preserve the existing approved development origins. For cross-device confirmation, use this **Confirm signup** email template link:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm your email</a>
```

The page requires an explicit confirmation click and sends the token hash to Supabase using `verifyOtp`. This does not require the original browser's PKCE verifier. Keep the existing PKCE social-login and password-recovery flows. Use the published origin as Site URL, not a local development address. Review the template and redirect configuration before changing the hosted account project.

## Personal Supabase

Allow the published `/storage` URL in the user's personal database project. Open the confirmation email, then sign in and connect with that personal database account. On another device, enter the project URL and publishable key again. A failed or previously used link now stays on storage setup and offers a recovery instruction. The website account credential and personal project credentials remain separate.

## Acceptance

Use a deliverable test email controlled by the owner and a new browser profile without a Continuum session. Create an account, open its confirmation link in a separate browser profile, explicitly confirm, and complete storage onboarding. Repeat with an expired or already-used link and with Personal Supabase. Verify the account and personal database sessions separately and confirm the app does not fall back to the account database. Browser fixture coverage is not a substitute for this live acceptance.

References: [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords) and [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
