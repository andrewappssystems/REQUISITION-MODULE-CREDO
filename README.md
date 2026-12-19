# Credo Requisition System — Web App

React + Supabase web application replacing the Google Sheets system.

## Stack
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS
- **Backend/DB:** Supabase (PostgreSQL + Auth + RLS)
- **State:** TanStack Query (React Query)
- **PDF:** pdf-lib (browser-side, no server needed)
- **Hosting:** Vercel

---

## Setup (step by step)

### 1. Create a Supabase project
1. Go to https://supabase.com and sign in
2. Click "New project", name it `credo-requisition`
3. Choose a region close to Uganda — **Europe West** or **Middle East** has lowest latency
4. Set a strong database password and save it

### 2. Run the database migrations
1. In your Supabase project, go to **SQL Editor**
2. Run each migration file in order:
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_functions.sql`
   - `supabase/migrations/003_rls.sql`
   - `supabase/migrations/004_views.sql`
   - `supabase/migrations/005_profiles_default_role.sql`
   - `supabase/migrations/006_fix_auth_profile_trigger.sql`
   - `supabase/migrations/007_workflow_audit.sql`
   - `supabase/migrations/008_add_finance_role.sql`
   - `supabase/migrations/009_enable_finance_access.sql`
   - `supabase/migrations/010_fix_status_and_request_edits.sql`
   - `supabase/migrations/011_finance_revenue_edits.sql`
   - `supabase/migrations/012_add_occupancy_manager_role.sql`
   - `supabase/migrations/013_occupancy.sql`
   - `supabase/migrations/014_arrears.sql`
   - `supabase/migrations/015_occupancy_unit_roll.sql`
   Run `008_add_finance_role.sql` by itself and let it finish before running
   `009_enable_finance_access.sql`; PostgreSQL requires the new enum value to
   commit before policies can use it.
   Run `012_add_occupancy_manager_role.sql` by itself and let it commit before
   deploying code that uses the new role.
   Run migrations `013`, `014`, and `015` in order after `012`; `015` provides
   the security-invoker unit roll and tenant edit/move-in functions used by the
   Occupancy page.
   Apply `supabase/migrations/029_bulk_unit_onboarding.sql` after migrations
   through `028` to enable atomic bulk unit onboarding.
   Apply `supabase/migrations/030_estate_locations.sql` after `029` to enable
   Estate locations in Occupancy.
3. Then run the seed file:
   - `supabase/seed/001_seed.sql`

### 3. Create your first admin user
1. In Supabase → **Authentication → Users** → **Invite user**
2. Enter your email (e.g. andrew@credomgt.com)
3. Accept the invite email, set your password
4. In **SQL Editor**, run this to make yourself a manager:
   ```sql
   update profiles set role = 'manager' where email = 'andrew@credomgt.com';
   ```

### 4. Set up the frontend
```bash
# Clone / copy the project files
cd credo-web

# Install dependencies
npm install

# Copy env file and fill in your Supabase credentials
cp .env.example .env
```

Edit `.env`:
```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

Get these from: **Supabase Dashboard → Project Settings → API**

### 5. Run locally
```bash
npm run dev
# Opens at http://localhost:5173
```

### 6. Deploy to Vercel
```bash
# Install Vercel CLI once
npm install -g vercel

# Deploy
vercel

# Set environment variables in Vercel dashboard:
# VITE_SUPABASE_URL  and  VITE_SUPABASE_ANON_KEY
```
Or connect your GitHub repo in the Vercel dashboard for automatic deploys on every push.

---

## Migrate existing data from Google Sheets

### Export from Google Sheets
1. MASTER LOG → File → Download → CSV
2. PROPERTIES → File → Download → CSV
3. REVENUE → File → Download → CSV

### Import into Supabase
In **SQL Editor**, use the Supabase CSV import:
1. **Table Editor → estates** → Import CSV (map columns)
2. **Table Editor → requisitions** → Import CSV (map columns)
3. **Table Editor → revenue_entries** → Import CSV (map columns)

Existing Req IDs (REQ-2026-W34-001 etc.) copy straight across — nothing renumbers.

---

## User roles

| Role | Access |
|---|---|
| `field_officer` | Submit requests, view own submissions, dashboard |
| `office_staff` | All above + full Master Log, Report View, Revenue |
| `manager` | Everything + Properties, Inactive Properties, Settings, Users management |
| `finance` | Revenue entry and rent history only |
| `occupancy_manager` | Occupancy module |

### Rent collection cut-over

If `app_settings.lump_sum_end_date` is missing, lump-sum collections retire on 1 January 2027. Managers can change the date or select **Never retire** in Settings; each change is audited. Lump sums count only before the configured date, and tenant payments count from that date onward. After cut-over, Rent Collected is hidden from staff and finance, while managers can view its read-only history in Settings. Existing lump-sum entries are retained.

### Inactive properties

Managers can deactivate a property from **Properties** after reviewing its
impact, confirming its name, and recording a reason. The property and its
associated operational data are hidden from other screens, reports, and totals;
no business records are deleted. Managers can review the retained summary and
reactivate the property from **Inactive properties**.

---

## File structure

```
src/
  components/
    layout/     Sidebar, Layout wrapper
    ui/         Button, Input, Card, Badge, Spinner
  context/      AuthContext (auth state + role helpers)
  hooks/        useRequisitions, useDashboard, useEstates, useSettings
  lib/
    supabase.ts  Supabase client
    api.ts       All database queries in one place
    utils.ts     Formatting, colour maps, date helpers
    pdf.ts       Browser-side PDF generation (pdf-lib)
    pdfKit.ts    Shared layout and download helpers for report PDFs
    pdfSummary.ts, pdfMarkup.ts
                 Summary and markup-analysis PDF reports
  pages/        Login, Dashboard, NewRequest, MasterLog,
                ReportView, Revenue, Estates, InactiveProperties,
                Settings, Users
  types/        All TypeScript interfaces
supabase/
  migrations/   001_schema  002_functions  003_rls  004_views
  seed/         001_seed (categories, payment methods, estates)
```

The official CREDO logo is served from `public/credo-logo.png` and is used in
the app navigation, sign-in page, and generated reports.

### Report View

Report View automatically loads the current month and provides shared date and
estate filters with three sections:

- **Report** shows pending requests grouped by estate and retains the standard
  report PDF.
- **Summary** compares rent collections overlapping the selected period with
  pending request totals, and shows positive arrears balances to users permitted
  to view arrears.
- **Markup analysis** summarizes charged amount, vendor cost and markup for
  pending and paid requests, with an option to include rejected requests. It
  includes grouped tables, a monthly trend, and the highest-markup requests.

The summary and markup PDFs use separate, lazily loaded modules and shared
helpers; the original report PDF generator remains unchanged.

---

## Adding more estates

Either:
- **UI:** Manager → Properties → Add property
- **SQL:** Insert directly into the `estates` table

---

## Initial occupancy import (1 January 2027)

The occupancy import requires the occupancy schema from migrations 013 and
015. The finance opening-position form also requires migration 018, which
depends on the arrears schema from 014. Confirm the remote schema and migration
history before applying pending SQL; do not blindly push the whole migration
backlog to a project whose CLI history is incomplete.

The one-time import reads the current occupancy workbook and updates units,
tenants, onboarding details, security deposits, and renovation records. It
matches existing estates only and will stop before writing if a workbook
estate has no match. It never creates an estate.

Run a dry run first, with the project URL and service-role key set only in the
local PowerShell session:

```powershell
$env:SUPABASE_URL = "https://your-project-ref.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "your-service-role-key"
node scripts\import-december-2026.mjs --occupancy .\OCCUPANCY_DEPARTMENT.xlsx --config .\estate-aliases.json
```

The optional JSON config maps names from the workbook to existing estate names:

```json
{
  "estateAliases": {
    "name as written in the workbook": "existing estate name in the app"
  }
}
```

Review every CSV under `import-report`, especially `estates.csv`,
`units.csv`, and `issues-to-review.csv`. Fix unmatched estate names by adding
aliases and repeat the dry run. The workbook's rent due day defaults to the
1st when it is not present; verify and correct due days in Occupancy before
rent charging starts.

Only add `--commit` after the estate matches and blocking issues are resolved.
Use the same workbook and config if retrying a partial run; rows use stable IDs
or unique unit keys so the same import can be retried. The script does not
import the arrears workbook, old balances, historical payments, follow-ups, or
paid-till dates. Finance enters each opening balance and optional paid-till
date in Arrears as of 31 December 2026. Scheduled rent charging starts on
1 January 2027.

The import uses the service-role key, which bypasses database row-level
security. Never put it in `.env`, source control, or frontend/Vercel settings.

---

## Inviting team members

Managers can add a user directly from the app's **Users** page by entering the
user's name, email, a temporary password, and a role. The account is confirmed
immediately and can sign in without an invitation email. Share temporary
passwords privately.
Managers can edit a user's name, role, or active status in the Users table.
Name changes are synchronized to both the app profile and Supabase Auth.
Office staff and managers can edit request details and amounts from the Master
Log; changes are captured in the Activity Log when migration 007 is installed.

Choose the **Finance** role for a user who needs to log and review rent revenue.
Finance users can add, edit, and delete any rent entry in the dashboard's rent
module. They can also view the tenant roll and vacant units and onboard units,
but cannot edit existing occupancy records or access requisitions, reports,
user management, or system settings.

Choose the **Occupancy Manager** role for a user who needs access to the
occupancy module, including bulk unit onboarding.

1. Set up the Supabase CLI and link the project:
   ```bash
   npx.cmd --yes supabase@latest login
   npx.cmd --yes supabase@latest link --project-ref your-project-ref
   ```
2. Configure the Edge Function secret and deploy both user-management functions:
   ```bash
   npx.cmd --yes supabase@latest secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key --project-ref your-project-ref
   npx.cmd --yes supabase@latest functions deploy create-user --project-ref your-project-ref
   npx.cmd --yes supabase@latest functions deploy update-user --project-ref your-project-ref
   ```
   Find the service role key in **Supabase Dashboard → Project Settings → API**.
   Never add this key to the frontend `.env` or Vercel environment variables.
   Both functions must be deployed to the same project whose URL is configured
   in `VITE_SUPABASE_URL`. The Users page displays that project's ref if it
   cannot connect to a function.
3. An active manager can then create users directly from the app's **Users** page.
4. For the first manager, invite the user from Supabase Dashboard → **Authentication → Users**,
   then set their role in SQL Editor:
   ```sql
   update profiles set role = 'manager' where email = 'andrew@credomgt.com';
   ```

---

## Security

### Role access

| Role | Access |
|---|---|
| `field_officer` | Submit requisitions, view their own requests and dashboard |
| `office_staff` | Field officer access plus the Master Log, reports and revenue |
| `manager` | Full application access, including user and settings management |
| `finance` | Revenue and arrears, read-only tenant roll/vacant units, and unit onboarding; no requisitions or user management |
| `occupancy_manager` | Occupancy module only |

Estate locations accept Google Maps links only; no maps are embedded.

Only active managers can add, edit, reset passwords for, or delete user accounts.
All signed-in users are signed out after 30 minutes without activity; a warning
appears at 29 minutes and offers **Stay signed in**.

### Passwords and account deletion

Newly created users and users given a reset password must choose their own
password at their next sign-in. Passwords must be at least 10 characters, must
not match the user's email address, and must not consist of the same character
repeated.

Deleting a user permanently removes their sign-in account and profile. Their
past requests, payments and notes remain, with the creator's name retained on
the supported records. Deletion cannot be undone. Managers cannot delete their
own account or the last active manager. To stop access without deleting the
account or profile, set the user to **Inactive** instead.

### Deploying user-management functions

Set `ALLOWED_ORIGINS` to a comma-separated list of exact website origins (no
trailing paths), including localhost when local development needs the functions:

```powershell
npx.cmd --yes supabase@latest secrets set ALLOWED_ORIGINS="https://YOUR-APP.vercel.app,http://localhost:5173" --project-ref fxnulsqgdsuuebqkdujm
```

Deploy each function to the project configured in `VITE_SUPABASE_URL`:

```powershell
npx.cmd --yes supabase@latest functions deploy create-user --project-ref fxnulsqgdsuuebqkdujm
npx.cmd --yes supabase@latest functions deploy update-user --project-ref fxnulsqgdsuuebqkdujm
npx.cmd --yes supabase@latest functions deploy delete-user --project-ref fxnulsqgdsuuebqkdujm
```

The security-hardening migration (the supplied **016** content) must run before
the user-management migration (the supplied **017** content). In this
repository, those files are named `022_security_hardening.sql` and
`023_user_management.sql` because migration numbers 016 and 017 were already
used. Run them in that order. Then run each applicable block in
`supabase/tests/security_tests.sql` separately in the Supabase SQL Editor.

### Supabase dashboard settings

In the Supabase dashboard:

1. Turn off public sign-ups under **Authentication → Settings**.
2. Set **Site URL** to the production app origin, then add the production
   `/reset-password` URL and local development
   `http://localhost:5173/reset-password` under the allowed redirect URLs.
3. Configure a custom SMTP sender under **Authentication → SMTP Settings** so
   password recovery messages use the organization's address and branding.
4. Enable leaked-password protection under **Authentication → Settings** if
   the Supabase plan allows it.
