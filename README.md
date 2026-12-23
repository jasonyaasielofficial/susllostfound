# SUSL Lost & Found
*Lost It? Find It. Return It.*

An independent personal project, not an official service of Sabaragamuwa University of Sri Lanka.

React (Vite) + Tailwind CSS 4 + Supabase (Auth, PostgreSQL, Storage) + Recharts + Lucide. Deploys to Vercel.

## 1. Create the Supabase project
1. Create a project at supabase.com.
2. In **SQL Editor**, run these files in order, once each: `supabase/migrations/001_schema.sql`, `002_security.sql`, `003_reference_data.sql`.
3. **Authentication > Providers > Email**: keep *Confirm email* **on**, minimum password length 8.
4. **Authentication > URL Configuration**: set *Site URL* to your deployed address. Add redirect URLs `http://localhost:5173/**` and `https://YOUR-APP.vercel.app/**`.
5. **Authentication > SMTP Settings**: add your own SMTP provider. Supabase's built-in mailer is for testing only (very low limits, restricted recipients), so students would not receive verification emails without this.

### Which email addresses can register
Only `sab.ac.lk` and its subdomains, plus exact email addresses configured as protected owners. **Check what addresses SUSL students really have.** To add another domain:
```sql
insert into public.allowed_email_domains values ('example.ac.lk');
```
and set `VITE_ALLOWED_DOMAIN` if the main domain differs.

## 2. Run locally
```bash
cp .env.example .env      # paste the project URL and anon key
npm install
npm run dev
```
Commit the generated `package-lock.json`.

## 3. Protected owner accounts and administration
Run `supabase/migrations/004_protected_owners.sql` after the first three migrations. Add the exact protected-owner email addresses to `public.protected_owner_emails`, then promote existing matching profiles with `role = 'admin'`, `is_owner = true`, and `is_suspended = false`. New accounts using those exact addresses receive protected-owner access on signup. Other Gmail addresses are not allowed. Owners must verify their email before signing in.

Protected owners have the existing admin tools: analytics, user and role management, item and claim moderation, categories, locations and announcements. Other admins cannot demote or suspend protected owners. For an existing project, run this migration once in the Supabase SQL Editor, then configure the owner email addresses there; for a new project, include it after `003_reference_data.sql`.

## 4. Deploy
Push to GitHub, import the repository in Vercel (framework: Vite), and add the `VITE_` variables. `vercel.json` handles page refreshes and security headers.

## 5. Daily expiry (optional)
Listings are hidden from browsing after 90 days. To also mark them `expired` every night, enable the `pg_cron` extension and run:
```sql
select cron.schedule('expire-listings', '0 19 * * *', 'select public.expire_old_listings()'); -- 00:30 Sri Lanka time
```

## Self-service account deletion
Deploy the account-deletion Edge Function with the Supabase CLI:
```bash
supabase functions deploy delete-account
```
The function requires a recent password verification, removes every object under that user's folder in the private `item-images` bucket, then deletes the Auth user. The profile, reports, claims, flags and notifications are removed by the database's foreign-key cascades. If photo cleanup fails, the function stops before deleting the account and reports the error.

## Admin user management
Deploy the administrator account-deletion Edge Function:
```bash
supabase functions deploy admin-delete-user
```
In Admin → Users, administrators can view profile details and permanently delete accounts with their reports, photos, claims, notifications and other related records. The function verifies administrator access server-side, prevents self-deletion, and refuses to delete protected owners. Users can delete their own account from their Profile page.

The function uses Supabase's server-side `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. **Never expose the service-role key in a `VITE_` variable or browser code.**

## Architecture
```
Browser (React)  --anon key + user token-->  Supabase
                                              ├ Auth (domain check trigger on sign-up)
                                              ├ PostgreSQL: row level security + workflow functions
                                              ├ Storage: private bucket, signed URLs
                                              └ Edge Function: self-service account deletion
```
The account-deletion Edge Function also uses Supabase Auth and Storage with the service-role key; it derives the account ID from the verified caller token. All browser data access is enforced by database row-level security.

| Table | Holds |
|---|---|
| profiles | name, student number, phone, role, suspension |
| items | lost and found reports |
| item_private | identifying details (reporter and admin only) |
| item_images | photo paths |
| claims | verification answers, status, collection |
| categories, locations, announcements, notifications | as named |
| item_flags | user complaints for moderation |
| allowed_email_domains | who may register |

`item_private`, `item_flags` and `allowed_email_domains` are additions to the requested tables. Security rules work per row, so secrets need a table of their own.

### Claim flow
`pending → under_review → approved → returned` (or `rejected`). The finder or an administrator reviews; nobody can review their own claim. Both people confirm the handover (an administrator's confirmation alone also completes it).

### Who sees what
- Visitors: active and returned listings with photos, without reporter identity or questions.
- Signed-in users: their own profile, reports, claims and notifications.
- Email and phone: shown only to the other party of an approved claim, according to their choice.
- Administrators: everything needed to moderate, including phone numbers. Give this role sparingly.

## Testing the database rules
`supabase/tests/run.sh` runs the migrations and security tests on a **scratch** PostgreSQL database (never your Supabase project). Run it after changing any SQL.

## Before real use: test these by hand
Register and verify, reset password, report with a photo, search and filters, claim → approve → collect → confirm with two accounts, each admin tab, mobile width and both themes.

## Not included
Campus map, email notifications (needs an Edge Function and mail provider) and anonymous reporting (it would let unverified people post, which conflicts with the university-only rule).
