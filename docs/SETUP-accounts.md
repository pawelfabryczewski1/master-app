# Switch on accounts

Accounts are off. The app then has no sign-in and everything stays on the phone. Switching them on needs a Supabase project (the free plan is enough to begin) and a sender for emails.

**Use a project of its own, never the one of another app.** Users, roles and sign-in rules belong to one app.

## 1. Create the project
supabase.com → New project, region in the EU. Copy the project id from its address (`https://<id>.supabase.co`). Database → Extensions → switch on `pg_cron` for the nightly clean-up (optional).

## 2. An email sender
Supabase's own sender only reaches members of your project. For everyone else you need an SMTP account from an email provider, usually with a domain of your own.

## 3. GitHub → Settings → Secrets and variables → Actions
| Kind | Name | Value |
|---|---|---|
| secret | `SUPABASE_ACCESS_TOKEN` | supabase.com → Account → Access tokens |
| variable | `SUPABASE_PROJECT_REF` | The project id |
| variable | `SUPABASE_ANON_KEY` | Project Settings → API keys → **Publishable key** (`sb_publishable_…`). It is public by design. The build refuses a secret key |
| variable | `SUPER_ADMIN_EMAIL` | Your address: you are invited as the first Super Admin |
| secrets | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SENDER` | From the email provider |
| variable, optional | `PASSWORD_MIN_LENGTH`, `PASSWORD_RULE` | Default `10` and `lower_upper_digits`. Others: `none`, `letters_digits`, `lower_upper_digits_symbols` |
| variable | `ACCOUNTS_ENABLED` | `true`. **Set this one last: it is the switch** |

Variables are visible to people who can see the repository's settings, secrets are not.

## 4. Run it
Actions → **Deploy accounts to Supabase** → Run workflow. It creates the tables and rules, sets the sign-in options and sends you the invitation. Then run **Test and deploy to GitHub Pages**. Open the link in the email, choose a password, and look at Settings → Administration. Go through [TEST-accounts.md](TEST-accounts.md).

To switch accounts off again: `ACCOUNTS_ENABLED` to `false` and run the Pages workflow. The data on the server stays.

## How it works
| Part | Does |
|---|---|
| Supabase Auth | Passwords, email confirmation, reset, two-step verification, sessions |
| `supabase/migrations/20261224000000_access.sql` | Profiles, roles, permissions, invitations, audit log, settings. The database itself refuses what someone may not do |
| Two Auth hooks in the same file | No access for suspended or locked accounts; registration by invitation, with approval, or open |
| `supabase/functions/access` | Sign-in with a lock after failed attempts; invitations, suspending, deleting |
| `src/core/access` | Shows only what someone may use, also offline |

Five roles are built in: Super Admin, Administrator, Coach, Standard user and Viewer. `roleNames` in `src/app/config.ts` gives them other names. Own roles are made in Administration.

## Limits
- What people create in the app stays on their own phone. Accounts decide who may use what; they don't share content yet.
- Someone who calls Supabase directly skips the lock after failed attempts, but still meets Supabase's own limits, and a locked address gets no access.
- After suspending someone, their phone notices within 15 minutes; the server refuses them at once.
