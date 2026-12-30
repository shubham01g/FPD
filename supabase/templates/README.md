# Supabase Auth email templates

The emails Supabase Auth sends itself: sign-up confirmation, invite, magic link, email change, password reset and reauthentication. Same layout as the app's own emails (`supabase/functions/server/lib/email.ts`).

Each one is in English, Spanish, Simplified Chinese and Vietnamese. The language comes from `.Data.language`, the person's sign-in record: the sign-up page sends it, and migration `20261231120001_user_language.sql` keeps it up to date. No language means English.

They are **not** applied automatically. Paste each file, and its subject, into Supabase Dashboard › Authentication › Emails › Templates:

**Confirm sign up** — `confirmation.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Confirme su cuenta de Final Pass Down{{ else if eq (printf "%v" .Data.language) "zh" }}确认您的 Final Pass Down 账户{{ else if eq (printf "%v" .Data.language) "vi" }}Xác nhận tài khoản Final Pass Down của quý vị{{ else }}Confirm your Final Pass Down account{{ end }}
```

**Invite user** — `invite.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Le invitaron a Final Pass Down{{ else if eq (printf "%v" .Data.language) "zh" }}您受邀加入 Final Pass Down{{ else if eq (printf "%v" .Data.language) "vi" }}Quý vị được mời tham gia Final Pass Down{{ else }}You've been invited to Final Pass Down{{ end }}
```

**Magic link** — `magic_link.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Su enlace para iniciar sesión en Final Pass Down{{ else if eq (printf "%v" .Data.language) "zh" }}您的 Final Pass Down 登录链接{{ else if eq (printf "%v" .Data.language) "vi" }}Liên kết đăng nhập Final Pass Down của quý vị{{ else }}Your Final Pass Down sign-in link{{ end }}
```

**Change email address** — `email_change.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Confirme su nueva dirección de correo{{ else if eq (printf "%v" .Data.language) "zh" }}确认您的新电子邮箱地址{{ else if eq (printf "%v" .Data.language) "vi" }}Xác nhận địa chỉ email mới của quý vị{{ else }}Confirm your new email address{{ end }}
```

**Reset password** — `recovery.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Restablezca su contraseña de Final Pass Down{{ else if eq (printf "%v" .Data.language) "zh" }}重置您的 Final Pass Down 密码{{ else if eq (printf "%v" .Data.language) "vi" }}Đặt lại mật khẩu Final Pass Down của quý vị{{ else }}Reset your Final Pass Down password{{ end }}
```

**Reauthentication** — `reauthentication.html`

```
{{ if eq (printf "%v" .Data.language) "es" }}Su código de confirmación de Final Pass Down{{ else if eq (printf "%v" .Data.language) "zh" }}您的 Final Pass Down 确认验证码{{ else if eq (printf "%v" .Data.language) "vi" }}Mã xác nhận Final Pass Down của quý vị{{ else }}Your Final Pass Down confirmation code{{ end }}
```

Variables: `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}`, `{{ .NewEmail }}`. There is no date function, so the footer has no year.
