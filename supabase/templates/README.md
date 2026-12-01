# Supabase Auth email templates

These are the emails Supabase Auth sends itself: sign-up confirmation, invite, magic link, email change, password reset and reauthentication. They use the same layout as the app's own emails (`supabase/functions/server/lib/email.ts`).

They are **not** applied automatically. Paste each one into Supabase Dashboard › Authentication › Emails › Templates, with these subjects:

| File | Template | Subject |
|---|---|---|
| `confirmation.html` | Confirm sign up | Confirm your Final Pass Down account |
| `invite.html` | Invite user | You've been invited to Final Pass Down |
| `magic_link.html` | Magic link | Your Final Pass Down sign-in link |
| `email_change.html` | Change email address | Confirm your new email address |
| `recovery.html` | Reset password | Reset your Final Pass Down password |
| `reauthentication.html` | Reauthentication | Your Final Pass Down confirmation code |

Auth emails go out through SendGrid (Dashboard › Authentication › Emails › SMTP Settings: `smtp.sendgrid.net`, port 587, username `apikey`, sender `noreply@finalpassdown.com`). Without custom SMTP, Supabase's built-in mailer only delivers to the project team's own addresses, at a few emails an hour.

Go-template variables: `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}`, `{{ .NewEmail }}`. Supabase templates have no date function, so the footer has no year.
