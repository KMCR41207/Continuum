# Email confirmation rollout

The account and personal database have different authentication sessions. Keep their credentials and callback handling separate.

On December 20, the live account project's Site URL was correctly set to the production website. Its seven redirect URLs included the existing OAuth and password callbacks, but not `/auth/confirm`. Custom SMTP was disabled and the template editor requires it. Supabase's [default SMTP service](https://supabase.com/docs/guides/auth/auth-smtp) only delivers to organization members, so public signup cannot pass acceptance until an authorized email sender is configured. Free Supabase supports custom SMTP. Do not disable email confirmation or open project membership to public users.

## Staging rollout status

The isolated [staging website](https://continuum-v04-qa-staging.vercel.app) is deployed at `927f3df` using disposable Supabase project `esenwnpjykdhbzxpdroh`. Its Site URL and exact `/auth/confirm`, `/auth/callback`, `/auth/password` and `/storage` redirect URLs have been saved. The deployed callback and public routes passed clean-browser navigation. A fresh signup with real email delivery remains pending.

Resend is signed in on its Free plan (100 messages daily, 3,000 monthly). No sending domain was registered. The owner needs to identify an existing domain they control and authorize its DNS verification. Use a dedicated sending subdomain and the DNS records provided by Resend. The organization-wide Supabase integration was cancelled because of its broad permissions. Configure SMTP separately on staging and production using independently scoped sending-only keys.

After domain verification, set the sender to an address on the verified domain, sender name to Continuum, SMTP host to `smtp.resend.com`, port to `587` (STARTTLS), username to `resend`, and password to the appropriate private sending key in the Supabase dashboard. Disable email click tracking for authentication links. Keep credentials out of Git and chat. Configure the template below on staging first and verify actual delivery and confirmation before updating production. [Resend SMTP settings](https://resend.com/docs/send-with-smtp) · [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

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
