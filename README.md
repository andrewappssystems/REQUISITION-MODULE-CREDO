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
| `manager` | Everything + Properties, Settings, Users management |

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
  pages/        Login, Dashboard, NewRequest, MasterLog,
                ReportView, Revenue, Estates, Settings, Users
  types/        All TypeScript interfaces
supabase/
  migrations/   001_schema  002_functions  003_rls  004_views
  seed/         001_seed (categories, payment methods, estates)
```

---

## Adding more estates

Either:
- **UI:** Manager → Properties → Add property
- **SQL:** Insert directly into the `estates` table

---

## Inviting team members

1. Supabase Dashboard → Authentication → Users → **Invite user**
2. They receive an email, set a password, and their profile row is created automatically
3. Default role is `field_officer` — update in the app under Users, or via SQL:
   ```sql
   update profiles set role = 'office_staff' where email = 'hellena@credomgt.com';
   ```
