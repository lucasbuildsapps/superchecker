# Running Mandje on a home server

A home server is a better host than a laptop: it stays on, so the daily 08:30 price refresh runs and the
app is always reachable on your network.

## With Docker (Linux, Unraid, Synology with Container Manager, TrueNAS…)
```
git clone https://github.com/lucasbuildsapps/superchecker.git
cd superchecker
docker compose up -d --build
docker compose logs -f mandje     # first start: downloads prices + Open Food Facts (~10 min)
```
Open `http://<server-ip>:8787` on your phone (same wifi). Update later with `git pull && docker compose up -d --build`.
Data lives in the `mandje-data` volume, so rebuilding keeps lists and accounts.

## Without Docker (any machine with Node 22)
```
git clone https://github.com/lucasbuildsapps/superchecker.git && cd superchecker
npm install && npm run ingest && npm run build
PORT=8787 npm start
```
Keep it running with systemd, pm2 or your NAS's task scheduler.

## Notes
- Pick a free port if 8787 is taken: change the left side of `"8787:8080"`.
- The server's firewall must allow the port from your LAN.
- Optional: put it behind your reverse proxy (Caddy/Traefik/nginx) with HTTPS; then set `TRUST_PROXY=1`.
- Optional AI assistant: put `ANTHROPIC_API_KEY=...` in a `.env` file next to `docker-compose.yml` (never commit it).
- Once it runs there, stop it on the laptop (end `node.exe` in Task Manager) and undo the laptop firewall changes.
