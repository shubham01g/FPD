# Supabase Auth email templates

The emails Supabase Auth sends itself: sign-up confirmation, invite, magic link, email change, password reset and reauthentication. Same layout as the app's own emails (`supabase/functions/server/lib/email.ts`).

Each one is in English and Spanish. The language comes from `.Data.language`, the person's sign-in record: the sign-up page sends it, and migration `20261231120001_user_language.sql` keeps it up to date. No language means English.

They are **not** applied automatically. Paste each file, and its subject, into Supabase Dashboard › Authentication › Emails › Templates:

**Confirm sign up** — `confirmation.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Confirme su cuenta de Final Pass Down{{ else }}Confirm your Final Pass Down account{{ end }}
```

**Invite user** — `invite.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Le invitaron a Final Pass Down{{ else }}You've been invited to Final Pass Down{{ end }}
```

**Magic link** — `magic_link.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Su enlace para iniciar sesión en Final Pass Down{{ else }}Your Final Pass Down sign-in link{{ end }}
```

**Change email address** — `email_change.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Confirme su nueva dirección de correo{{ else }}Confirm your new email address{{ end }}
```

**Reset password** — `recovery.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Restablezca su contraseña de Final Pass Down{{ else }}Reset your Final Pass Down password{{ end }}
```

**Reauthentication** — `reauthentication.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Su código de confirmación de Final Pass Down{{ else }}Your Final Pass Down confirmation code{{ end }}
```

Variables: `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}`, `{{ .NewEmail }}`. There is no date function, so the footer has no year.
