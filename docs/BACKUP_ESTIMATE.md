# Backup Estimate (Rough)

This is a rough sizing estimate based on directory sizes gathered without full `sudo` access.

## Current estimates
- `/home/alphahs`: 15G
- `/srv`: 633M
- `/var/log`: 2.7G (partial; permission errors encountered)
- `/etc/nginx`: 120K

Approximate subtotal: ~18.3G (likely higher with full `/var/log` and other system paths).

## Recommended next scans (requires sudo)
Run these to refine the total and capture all protected folders:
```
sudo du -h --max-depth=2 /var/log
sudo du -h --max-depth=2 /etc
sudo du -h --max-depth=2 /var/lib
```

## Notes
- Large caches in `/home/alphahs` (`.cache`, `.npm`, `.nvm`, `.ollama`) can be excluded if you want a smaller backup.
- Consider using `tar` + `xz` or `zstd` for archival backups when the full scope is approved.
