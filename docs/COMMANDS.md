# Command Reference

## Extended inventory (requires sudo)
```
sudo ss -ltnup
sudo du -h --max-depth=2 /srv
sudo du -h --max-depth=2 /var/log
sudo du -h --max-depth=2 /etc/nginx
sudo ls -la /etc/nginx
```

## Service checks
```
ps aux | grep -Ei 'wolf|alphapulse|node'
ss -ltn
```

## API checks
```
curl -s http://127.0.0.1:5056/api/server/health | jq
curl -s http://127.0.0.1:5055/health | jq
```
