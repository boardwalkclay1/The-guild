# The Guild

Static site in `public/`, API in `functions/` and `server/`, deployed on Cloudflare Pages with a D1 database.

## One-time Cloudflare setup

1. **Storage & Databases → D1 → Create** a database, for example `guild-db`.
2. **Workers & Pages → the-guild → Settings → Bindings → Add → D1 database.**
   Variable name `DB`, database `guild-db`.
3. **Settings → Variables and Secrets → Add** a *Secret* named `MASTER_PASSWORD`
   (long, and never used before). Optional variable `MASTER_USERNAME` (default `Master`).
4. Add the binding and secret for **Production** (and **Preview** if you want to test pull requests,
   ideally with a separate database), then redeploy.

Tables and the eight starting quizzes are created automatically on first use.
Check `https://<your-site>/api/health`: it should show `"database":true,"master":true`.

The Pages build output directory must be `public`, with the root directory left at the repository root
so that `functions/` is picked up.

## Using it

- Students sign up at `/pages/join`. They stay **pending** until you approve them.
- Sign in as the Master at `/pages/login` to reach `/guild/portal/master`
  (post trades, manage students, manage quizzes).
- Pages under `/guild/` require a signed-in member (terms and privacy pages stay public).

## Local development

```sh
echo 'MASTER_PASSWORD=local-only-password' > .dev.vars
npx wrangler pages dev public --d1 DB
node --test tests/api.test.mjs   # needs Node 22.13+
```
