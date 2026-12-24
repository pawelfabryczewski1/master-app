# Check accounts, once they are on

Automated: `tests/access.test.ts` and `tests/accessDb.test.ts`, which runs every role against a real PostgreSQL database.

## Sign-in
- [ ] The Super Admin invitation arrives; the link asks for a password, then the app opens.
- [ ] Sign out and in. Five wrong passwords lock the address for 15 minutes.
- [ ] Forgotten password: email, new password works, the old one doesn't.
- [ ] Two-step verification in Account → Security; the next sign-in asks for the code.
- [ ] Registration open: both boxes are needed, a confirmation email comes. With approval: "Waiting for approval" until approved.
- [ ] Offline after signing in: the app still opens.

## Roles
- [ ] One account per role. Viewer: no Today. Standard user and Coach: no Administration.
- [ ] Administrator: can't give Administrator or Super Admin, can't change the Super Admin.
- [ ] Own role: create, give, take a permission away; the user loses it without signing out.

## Administration
- [ ] Search, filter, sort and page the users; suspend and reactivate several at once.
- [ ] Suspended: signed out within 15 minutes.
- [ ] Resend and cancel invitations, sign out devices, password reset, delete.
- [ ] The audit log has all of it, refused attempts too. The CSV opens in Excel.

## Without accounts
- [ ] `ACCOUNTS_ENABLED` false: no sign-in, no Account and no Administration, everything else works.
