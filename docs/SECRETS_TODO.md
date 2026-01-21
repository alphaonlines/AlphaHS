# Secrets Checklist (Do Not Store Here)

This repo does not store secrets. Use this list to re-create them on another machine.

## Environment variables
- `CF_API_TOKEN` (wolf-api)
- `CF_ZONE_ID` (wolf-api)
- Any service-specific tokens used by `alphapulse-pos` or other apps

## Files likely containing secrets or private keys
- `/home/alphahs/.ssh/` (SSH keys)
- `/home/alphahs/wg-client-*.conf` (WireGuard client configs)
- `/home/alphahs/.cloudflared/` (Cloudflare Tunnel creds, if used)
- `/etc/nginx/` (may reference SSL cert paths)
- `/etc/letsencrypt/` (if Let's Encrypt is used)
- `/srv/alphapulse/` or `/srv/wolf-api/` config files containing tokens

## Action items
- Recreate secrets on the target machine using your secret manager.
- Set env vars in the service start scripts or systemd/PM2 configs.
- Validate nginx TLS and proxy configs after restoring.
