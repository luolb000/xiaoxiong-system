$backendCommand = "Start-Process wsl.exe -WindowStyle Hidden -ArgumentList @('-d','Ubuntu','bash','-lc','''cd /home/luolb/.openclaw/workspace/xiaoxiong-system/backend && node server.js >> /tmp/xiaoxiong-backend.log 2>&1''')"
Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Command', $backendCommand)
