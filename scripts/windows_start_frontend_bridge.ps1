$scriptPath = "\\wsl.localhost\Ubuntu\home\luolb\.openclaw\workspace\xiaoxiong-system\scripts\windows_frontend_bridge.py"
$logDir = "D:\codex\tmp"
$stdoutLog = Join-Path $logDir "xiaoxiong-bridge-stdout.log"
$stderrLog = Join-Path $logDir "xiaoxiong-bridge-stderr.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$existing = Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match [regex]::Escape("windows_frontend_bridge.py") }

foreach ($process in $existing) {
  try {
    Stop-Process -Id $process.ProcessId -Force -ErrorAction Stop
  } catch {
  }
}

$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python) {
  $python = (Get-Command py -ErrorAction SilentlyContinue).Source
}

if (-not $python) {
  throw "Python executable not found."
}

$arguments = @($scriptPath)
if ($python -match "\\py(\.exe)?$") {
  $arguments = @("-3", $scriptPath)
}

$process = Start-Process -FilePath $python `
  -ArgumentList $arguments `
  -WindowStyle Hidden `
  -RedirectStandardOutput $stdoutLog `
  -RedirectStandardError $stderrLog `
  -PassThru

$deadline = (Get-Date).AddSeconds(20)
$started = $false
do {
  Start-Sleep -Milliseconds 500
  try {
    $response = Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5173/api/health -TimeoutSec 3
    if ($response.StatusCode -eq 200) {
      $started = $true
      break
    }
  } catch {
  }
} while ((Get-Date) -lt $deadline)

if (-not $started) {
  throw "Frontend bridge failed to start. See $stdoutLog and $stderrLog"
}

Write-Output "Frontend bridge started. PID=$($process.Id)"
