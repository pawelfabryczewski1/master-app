# Make another app from this one

1. On GitHub: **Use this template** (switch it on once under Settings → General → Template repository), or copy the repository.
2. `src/app/config.ts`: `id`, `name`, `description`, `defaultTheme`, `features`. **Choose the `id` once.** It is in front of everything stored on the phone, so two apps on the same address never mix.
3. `src/app/brand.ts`: the name as a drawing, and the icon. Then run `npm run icons`: it makes all icons, launch pictures and the card for the TV.
4. `src/app/texts.en.ts`: tagline, three highlights, empty Today page, terms and privacy.
5. `src/app/modules.ts`: empty the list.
6. `src/app/theme.css`: display font (or remove it). Update `ASSETS.md`.
7. `package.json` and `supabase/config.toml`: name. `README.md`: name and links.
8. GitHub → Settings → Pages → Source: **GitHub Actions**. Push to `main`.
9. Accounts are off. For accounts, use a **new Supabase project** and follow [SETUP-accounts.md](SETUP-accounts.md).
10. `npm test` must pass. Open the app next to another one from this base and check that their settings stay apart.

## Bringing improvements over
Each app has its own copy of `src/core`. Because core never contains anything of an app, `src/core` can be copied from one app to another as a whole. When the third app exists, it is worth turning core into a shared package.
