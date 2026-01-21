# AlphaHS Server Rundown

This repo captures a snapshot of the AlphaHS server layout, services, and backup estimates to help reproduce the setup on another machine.

## What is included
- System inventory, ports, and service notes
- Directory size estimates for backup planning
- Secrets checklist (what to recreate, not stored here)
- Commands to extend the inventory

## Docs
- Inventory: `docs/INVENTORY.md`
- Backup estimate: `docs/BACKUP_ESTIMATE.md`
- Secrets checklist: `docs/SECRETS_TODO.md`
- Command reference: `docs/COMMANDS.md`

## Notes
- This repo intentionally avoids secrets and credentials.
- Some data requires `sudo` to collect; see `docs/COMMANDS.md`.
