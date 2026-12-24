# Deploy on Dokploy

The app is four containers: web, worker, Codex and PostgreSQL. A fifth one, `migrate`, updates the database at each deploy and then stops. None of them draws or encodes video: Modal does that.

`compose.yaml` limits the running containers to about 3.7 GB of memory in total. Most of it is for Codex. The first build needs a few gigabytes of disk space.

## Set up

1. Point a domain at your Dokploy server.
2. In Dokploy, create a **Compose** service from the GitHub repository. Use the branch you want and the file `compose.yaml`.
3. Add these in the **Environment** tab. Make each random value with the command shown.

   | Name | Value |
   |---|---|
   | `APP_URL` | The full public address, such as `https://studio.example.com`. Sign-in fails if it does not match |
   | `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
   | `AUTH_SECRET` | `openssl rand -hex 32` |
   | `ENCRYPTION_KEY` | `openssl rand -base64 32`. **Keep a copy somewhere safe.** Without it, the stored service keys cannot be read |
   | `CODEX_SERVICE_TOKEN` | `openssl rand -hex 32` |

4. Add your domain in the **Domains** tab: service `web`, port `3000`, HTTPS on.
5. Deploy.
6. Create your account. Open a terminal in the `web` container and run:

   ```bash
   node build/worker/create-admin.js "Your name" you@example.com
   ```

   It shows a temporary password once. You choose your own when you first sign in.

## Connect your services

Sign in and open **Connections**. Do these in order:

1. **Skill pack:** upload the ZIP you bought. It stays on your server and in your own Modal account.
2. **Codex:** press Connect, open the link and enter the code. Turn on device code login in ChatGPT's security settings first.
3. **ElevenLabs:** paste your API key.
4. **Modal:** paste your API token and a proxy token. The app then installs its renderer in your account, which takes several minutes.

Then open **Settings**, choose a narrator and check the monthly spending limit. Also set a budget in Modal's own settings as a second safety net.

Add other people on the **People** page. Members can only watch and download.

## Check that it works

- `https://your-address/healthz` answers `ok`.
- Every container is healthy.
- The four connections are green.
- The test render, linked from the Modal connection, finishes and plays.

## Back up

| What | Where | Back up? |
|---|---|---|
| Accounts, scripts, approvals, spending, sealed keys | `database` volume | Yes |
| Finished videos and the skill pack | `videos` volume | Yes |
| Codex sign-ins and work folders | `codex` volume | No. It holds sign-in tokens that are not encrypted. Connect Codex again after a loss |
| `ENCRYPTION_KEY` | Dokploy's Environment tab | Yes, apart from the database backup |

**Database.** Run this on the server and keep the file somewhere else. Replace `<db container>` with the name shown by `docker ps`.

```bash
docker exec <db container> pg_dump -U slopmachine -Fc slopmachine > slopmachine.dump
```

**Videos.** Use Dokploy's volume backups for the `videos` volume.

**Restore.** Stop `web`, `worker` and `codex`, then run:

```bash
docker exec -i <db container> pg_restore -U slopmachine -d slopmachine --clean --if-exists < slopmachine.dump
```

Start them again and restore the `videos` volume. A video that was in progress may need **Try again**.

## Update

1. Back up the database.
2. Deploy the new version in Dokploy. Work on Modal goes on, and the worker picks it up again. A Codex turn that was running starts again.
3. If the renderer changed, the worker installs it on Modal again by itself. The Modal connection shows the progress.

## If something is wrong

| Problem | What to check |
|---|---|
| "This request came from another website" at sign-in | `APP_URL` must match the address in the browser exactly |
| "The background worker is not running" | The `worker` container's log |
| Connections says a stored key cannot be read | `ENCRYPTION_KEY` changed. Put the old one back or connect the services again |
| Codex refuses the sign-in | Device code login is off in ChatGPT's security settings |
| "This could go over the monthly spending limit" | Modal's and ElevenLabs' own usage pages first, then raise the limit in Settings |
| An admin is locked out | Create another admin with the command above, then reset the password on the People page |
