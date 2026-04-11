$backendWorkdir = "/home/luolb/.openclaw/workspace/xiaoxiong-system/backend"
$backendLog = "/tmp/xiaoxiong-backend.log"
$healthCheck = "curl -sS -m 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1"
$bashCommand = @"
$healthCheck && exit 0
pid=`$(ss -ltnp '( sport = :3000 )' 2>/dev/null | sed -n '2s/.*pid=\([0-9]*\).*/\1/p')
[ -n "`$pid" ] && kill "`$pid" >/dev/null 2>&1 || true
cd $backendWorkdir && nohup node server.js >> $backendLog 2>&1 < /dev/null &
"@

Start-Process wsl.exe -WindowStyle Hidden -ArgumentList @(
  '-d',
  'Ubuntu',
  'bash',
  '-lc',
  $bashCommand
)
