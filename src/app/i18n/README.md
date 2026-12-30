# Languages

The site is in English. Every other language (Spanish, Simplified Chinese, Vietnamese) is finished here but **hidden** until it is switched on: no language menu, no translated pages, no translated emails, whatever the visitor's browser prefers.

## Switch a language on or off

One row in the database, `admin_settings`. No new build or deploy. People see it the next time they open or reload a page.

```sql
-- on: Spanish. Several: 'es,zh'
insert into public.admin_settings (key, value) values ('languages_live', 'es')
on conflict (key) do update set value = excluded.value;

-- off: English only again. Everyone's own choice is kept for later.
delete from public.admin_settings where key = 'languages_live';
```

The site reads it through `/public/platform` (`setLiveLanguages` in `translate.ts`), the emails through `liveLanguages` (`supabase/functions/server/lib/platformSettings.ts`). Both need the release that has them, and the saved choice needs migration `20261231120001`.

## Add a language

1. `lang/<code>.json`: every sentence of the site. `npm run i18n:check` lists what is missing, and `npm run build` stops until nothing is.
2. A line in `LANGUAGES` (`translate.ts`).
3. Carlos and Josh: `src/app/guides/carlosGuide.<code>.ts` and `joshGuide.<code>.ts`, a line each in `useGuidePack.ts`, and their questions in `guides.test.ts`.
4. Emails: `supabase/functions/server/lib/email<Code>.ts`, and a line in `EMAIL_LANGUAGES` (`email.ts`). The type check then asks for its reminder lines (`reminderDelivery.ts`). `emailTranslations.test.ts` lists every sentence that is missing.
5. Sign-in emails: `supabase/templates/`, pasted into the Supabase dashboard.
6. `GLOSSARY.<code>.md`, and a native speaker reads it before it is switched on.
