# Supabase-configuratie

Wat er in Supabase is ingesteld en **niet** uit de code of migraties blijkt:
instellingen in het dashboard, cron-taken, e-mailsjablonen en welke migraties
zijn uitgevoerd. Werk dit bestand bij als je in het dashboard iets wijzigt.

> Deze repo is openbaar. Zet hier nooit sleutels, wachtwoorden, persoonlijke
> e-mailadressen of het project-ID neer — alleen *waar* iets staat en *hoe*
> het is ingesteld.

Laatst bijgewerkt: 23 december 2026

---

## Project

| | |
|---|---|
| Projectnaam | `planning_app` (project-ID: zie `.env.local`) |
| Regio | West-EU (Londen) |
| Plan | Free |
| Oud project | archief, niet aanraken (zie `CONTEXT.md`) |
| Productie-URL app | https://planning.byggr.nl (Vercel) |

---

## Migraties

Uitgevoerd via de **SQL Editor** (niet via `supabase db push`). Status:

| Migratie | Status |
|---|---|
| 001 t/m 024 | uitgevoerd |
| 025_audit_log_beveiliging_bewaartermijn | uitgevoerd in december 2026 (uitkomst: 0 regels ouder dan 12 maanden; ingepland als cron-taak op 23 dec 2026) |

Een overzicht per migratie staat in `CONTEXT.md` → *Migraties*.

> Gebruik **geen** `supabase db push`: de CLI kent de handmatig uitgevoerde
> migraties niet en zou 001–024 opnieuw proberen uit te voeren.

---

## Extensies

Database → Extensions

| Extensie | Status | Waarvoor |
|---|---|---|
| `pg_cron` | aan (sinds 23 dec 2026) | nachtelijke opschoning audit log |

---

## Cron-taken

Integrations → Cron → Jobs

| Naam | Schema | Wat |
|---|---|---|
| `opschonen-audit-log` | `0 3 * * *` (03:00 UTC = 04:00 NL-tijd) | `select public.opschonen_audit_log();` |

Aangemaakt op 23 dec 2026 met:

```sql
select cron.schedule(
  'opschonen-audit-log',
  '0 3 * * *',
  $$ select public.opschonen_audit_log(); $$
);
```

`opschonen_audit_log()` (migratie 025) verwijdert **alleen** regels uit
`audit_log` die ouder zijn dan 12 maanden. Projecten, monteurs, toewijzingen
en gebruikers worden niet aangeraakt. De logging begon in juni 2026, dus de
taak verwijdert pas vanaf ongeveer juni 2027 echt iets.

Controleren:

```sql
-- staat de taak erin?
select jobname, schedule, active from cron.job;

-- is hij gedraaid?
select status, start_time, return_message
from cron.job_run_details
order by start_time desc limit 5;
```

Stoppen: `select cron.unschedule('opschonen-audit-log');`

De bewaartermijn van 12 maanden staat ook in `public/privacy.html` en
`docs/privacyverklaring.md`. Pas die mee aan als je de termijn wijzigt.

---

## Audit log

Tabel `audit_log`, gevuld door triggers (migratie 016 en 019) op
`projecten`, `monteurs`, `toewijzingen` en `prognose_projecten`.

Per wijziging: actie (INSERT/UPDATE/DELETE), tabel, record-id, gebruiker,
tijdstip en een volledige kopie van het record vóór en na de wijziging.

- Alleen leesbaar voor de rol `admin`; niet zichtbaar in de app.
- Gebruikers kunnen er niet zelf in schrijven (migratie 025).
- Wijzigingen via het dashboard of de SQL Editor worden ook gelogd, maar met
  een lege `user_id`.

---

## Authentication

### URL Configuration

Authentication → URL Configuration

| Instelling | Waarde |
|---|---|
| Site URL | `https://planning.byggr.nl` — **moet exact zo**, de links in de e-mails worden hiermee opgebouwd |
| Redirect URLs | `https://planning.byggr.nl/**` (plus eventueel `http://localhost:5173/**` voor ontwikkeling) — nog controleren |

### SMTP

Authentication → SMTP Settings (sinds 18 mei 2026)

| | |
|---|---|
| Provider | Resend (`smtp.resend.com`) |
| Afzender | `noreply@byggr.nl` |
| DNS | Cloudflare: SPF, DKIM, DMARC |

### E-mailsjablonen

Authentication → Email Templates

De links gebruiken `token_hash` in plaats van `{{ .ConfirmationURL }}`. De app
(`src/context/AuthContext.jsx`) controleert de link zelf met `verifyOtp`.
Voordelen: werkt ook als de mail op een ander apparaat wordt geopend, en een
virusscanner die de link vooraf opent verbruikt hem niet.

Status: aangeleverd in december 2026, **nog te testen** (en nog na te gaan of ze in het dashboard zijn overgenomen).

**Reset Password**

```html
<h2>Wachtwoord opnieuw instellen</h2>

<p>Je hebt een verzoek ingediend om je wachtwoord opnieuw in te stellen. Klik op de knop hieronder om een nieuw wachtwoord in te stellen.</p>
<br>

<p><a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery" style="display:inline-block;padding:12px 24px;background:#111;color:#fff;text-decoration:none;border-radius:8px;font-family:sans-serif;font-size:14px;">Nieuw wachtwoord instellen</a></p>
<br>

<p style="color:#888;font-size:12px;">Als je dit verzoek niet hebt ingediend, kun je deze e-mail negeren. Je wachtwoord blijft ongewijzigd.</p>
```

**Invite user**

```html
<h2>Welkom bij Planr</h2>

<p>Je bent uitgenodigd om een account aan te maken voor Planr, de personeelsplanning van je organisatie.</p>
<br>

<p><a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite" style="display:inline-block;padding:12px 24px;background:#111;color:#fff;text-decoration:none;border-radius:8px;font-family:sans-serif;font-size:14px;">Account activeren</a></p>
<br>

<p style="color:#888;font-size:12px;">Deze link is 24 uur geldig. Als je geen uitnodiging hebt verwacht, kun je deze e-mail negeren.</p>
```

> "24 uur geldig" moet overeenkomen met **Email OTP expiration**
> (Authentication → Sign In / Providers → Email). Nog controleren.

### Rollen

Rol en tenant staan in `app_metadata` van de gebruiker (`rol`, `tenant_id`),
niet in `user_metadata` — gebruikers kunnen `app_metadata` niet zelf wijzigen.
Geldige rollen (edge function `gebruikersbeheer`): `admin`, `management`, `planner`,
`gebruiker`, `monteur`, `projectleider`. Nieuwe gebruikers worden aangemaakt
via de app (Beheer → edge function `gebruikersbeheer`); de eerste admin van
een tenant via het dashboard, zie `docs/onboarding-nieuwe-tenant.md`.

---

## API

Project Settings → API

| Instelling | Waarde |
|---|---|
| Max Rows | 5000 (standaard 1000) |

---

## Edge Functions

Edge Functions in het dashboard; broncode in `supabase/functions/`.

| Functie | Waarvoor |
|---|---|
| `gebruikersbeheer` | gebruikers en profielen: lijst, uitnodigen, aanmaken, koppelen, rol wijzigen, verwijderen (alleen admin) |
| `prognose-in-opdracht` | prognose-project omzetten naar een project in de planning |

Gebruiken alleen de standaard-secrets die Supabase zelf meegeeft
(`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
Deployen: zie `README.md`.

---

## Elders ingesteld (niet in Supabase)

| Waar | Wat |
|---|---|
| Vercel → Environment Variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN` |
| Vercel → `vercel.json` | beveiligingsheaders (in de repo) |
| Resend | API-key voor SMTP, domein `byggr.nl` geverifieerd |
| Cloudflare | DNS voor `byggr.nl` (app, mail) |

---

## Back-ups

Free plan: geen automatische dagelijkse back-ups met terugzetmogelijkheid.
Zie `BACKUP_STRATEGIE.md`.
