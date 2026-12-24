# Email confirmation rollout

The account and personal database have different authentication sessions. Keep their credentials and callback handling separate.

On December 20, the live account project's Site URL was correctly set to the production website. Its seven redirect URLs included the existing OAuth and password callbacks, but not `/auth/confirm`. Custom SMTP was disabled and the template editor requires it. Supabase's [default SMTP service](https://supabase.com/docs/guides/auth/auth-smtp) only delivers to organization members, so public signup cannot pass acceptance until an authorized email sender is configured. Free Supabase supports custom SMTP. Do not disable email confirmation or open project membership to public users.

## Staging rollout status

The isolated [staging website](https://continuum-v04-qa-staging.vercel.app) is deployed using disposable Supabase project `esenwnpjykdhbzxpdroh`. Its Site URL and exact `/auth/confirm`, `/auth/callback`, `/auth/password` and `/storage` redirect URLs have been saved. The deployed callback and public routes passed clean-browser navigation. Real signup, email delivery, and independent-browser token-hash confirmation passed on December 23.

Resend is signed in on its Free plan (100 messages daily, 3,000 monthly). The dedicated sending domain `mail.continuum.stackweb.net` is verified. The organization-wide Supabase integration was cancelled because of its broad permissions. Staging and production use separate sending-only keys.

On December 23, a fresh disposable QA account received both a real signup confirmation and a real password recovery email from Continuum QA at the verified sending domain. The SMTP configuration on QA is working. The original confirmation template returned a PKCE code to `/auth/confirm`; a fresh independent client failed with `pkce_code_verifier_not_found`. The email address was confirmed and subsequent password login, independent Auth-client session readback, logout, recovery-token verification and password change passed. A later real browser recovery test returned HTTP 200 for the recovery request and password update, then HTTP 200 for the new password in an independent browser, reaching storage setup. Production delivery passed December 24 with the existing template. The new token-hash template is still staged.

The later fresh acceptance verified the saved QA template directly in Supabase. Signup returned HTTP 200, the original browser closed, the actual delivered token-hash link opened in a new independent browser context, verification returned HTTP 200 and storage onboarding opened. Replay in a third isolated context returned HTTP 403 and displayed recovery guidance. The test exited successfully. Physical second-device verification remains pending.

After domain verification, set the sender to an address on the verified domain, sender name to Continuum, SMTP host to `smtp.resend.com`, port to `587` (STARTTLS), username to `resend`, and password to the appropriate private sending key in the Supabase dashboard. Disable email click tracking for authentication links. Keep credentials out of Git and chat. [Resend SMTP settings](https://resend.com/docs/send-with-smtp) · [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## Continuum account project

In the account project's Authentication URL settings, set the Site URL to the published Continuum origin and allow its exact `/auth/confirm`, `/auth/callback`, `/auth/password` and `/storage` URLs. Preserve the existing approved development origins. On the [QA template page](https://supabase.com/dashboard/project/esenwnpjykdhbzxpdroh/auth/templates), choose **Confirm signup**, keep the subject `Confirm your email address`, and save this reviewed HTML body:

```html
<h2>Confirm your email address</h2>
<p>Follow this link to confirm your email address and finish signing up.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm your email</a></p>
```

The page requires an explicit confirmation click and sends the token hash to Supabase using `verifyOtp`. This does not require the original browser's PKCE verifier. Keep the existing PKCE social-login and password-recovery flows. Use the published origin as Site URL. Review the template and redirect configuration before changing the hosted account project.

Production [URL Configuration](https://supabase.com/dashboard/project/vqpgclsyyivozgmgoueg/auth/url-configuration) now has Site URL `https://continuum.stackweb.net` and five exact custom-domain paths (`/auth/confirm`, `/auth/callback`, `/auth/password`, `/storage`, `/app`). The dashboard confirmed all five additions and preserved seven previous redirects. On December 24, the owner approved and verified the new production sending-only Resend credential, restricted to `mail.continuum.stackweb.net`. The production [SMTP settings](https://supabase.com/dashboard/project/vqpgclsyyivozgmgoueg/auth/smtp) were saved with sender `noreply@mail.continuum.stackweb.net`, name `Continuum`, host `smtp.resend.com`, port `587`, username `resend` and the separate private credential. Actual production signup returned HTTP 200, the confirmation email arrived, its redirect reached the custom domain, and an independent password login returned HTTP 200 and opened storage setup (`artifacts/dec24-production-signup.mjs`, exit 0). A production browser probe returned HTTP 200 for `/auth/confirm` but no new confirmation heading or button, so the production template change depends on the compatible frontend deployment.

## Production callback switch

1. After approval, deploy the compatible callback while keeping the current email template. Verify direct navigation and refresh render the confirmation page. A successful HTTP response alone is insufficient.
2. Check the existing confirmation flow and password sign-in before replacing the signup template. Keep the prior template available in the private operator console.
3. Save the QA-reviewed signup template above. Use a fresh controlled signup and open the link on a second physical device. Confirm once, check storage onboarding, then verify replay shows recovery guidance.
4. If verification fails, restore the previous signup template first. Keep the compatible callback online for outstanding token-hash links. Preserve SMTP and the existing redirects.

## Personal Supabase

Allow the published `/storage` URL in the user's personal database project. Open the confirmation email, then sign in and connect with that personal database account. On another device, enter the project URL and publishable key again. A failed or previously used link now stays on storage setup and offers a recovery instruction. The website account credential and personal project credentials remain separate. On December 24, the new production account and separate existing QA database account both authenticated with HTTP 200, QA schema and workspace reads returned HTTP 200, no account-database REST calls were observed, and the dashboard persisted after reload. The live onboarding harness `artifacts/dec24-personal-live.mjs` exited 0 after waiting for the workspace readback.

## Acceptance

Use a deliverable test email controlled by the owner and a new browser profile without a Continuum session. Create an account, open its confirmation link in a separate browser profile, explicitly confirm, and complete storage onboarding. Repeat with an expired or already-used link and with Personal Supabase. Verify the account and personal database sessions separately and confirm the app does not fall back to the account database. Browser fixture coverage is not a substitute for this live acceptance.

References: [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords) and [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
