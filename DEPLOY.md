# Stellar Drop on the web

The web version is the same game as the Android app. On the server, Coolify builds the `Dockerfile` (the web build, then nginx) and serves it over HTTPS. Progress is saved in the browser, so the website and the app each keep their own.

The site is open: no key and no account.

## Settings in Coolify

| Setting | Value |
| --- | --- |
| Source | this repository, its default branch, auto-deploy on every push |
| Build pack | Dockerfile (`/Dockerfile`, base directory `/`) |
| Port | 80, reached through the proxy only. Never publish a host port. |
| Health check | `GET /version.json` |
| Environment variables, storage | none |
| Domain | the subdomain with `https://`; its DNS `A` record points to the server |

## After a deploy

`/version.json` shows the build that is live. `npm run build` on the same code writes the same id to `dist/version.json`.

A push to the default branch also publishes the APK (`.github/workflows/android.yml`). The installed app offers an update only when the build id changed, so a change to the files of the website alone (`Dockerfile`, `deploy/`, this page) does not bother players.

## Try the image on a computer

```bash
docker build -t stellar-drop .
docker run --rm -p 8080:80 stellar-drop   # http://localhost:8080
```
