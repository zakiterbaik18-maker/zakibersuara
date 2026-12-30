# Public Online Tunnel Launcher for SuaraTeks (Cloudflare Quick Tunnel — Free HTTPS, No Account Needed)
param(
  [int]$Port = 8080,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$binDir = Join-Path $root ".bin"
if (-not (Test-Path $binDir)) {
  New-Item -ItemType Directory -Path $binDir -Force | Out-Null
}

$cloudflaredExe = Join-Path $binDir "cloudflared.exe"
$pubUrlFile = Join-Path $binDir "public_url.json"
$tunnelLog = Join-Path $binDir "tunnel.log"
$tunnelErr = Join-Path $binDir "tunnel-err.log"

if (Test-Path $pubUrlFile) { Remove-Item $pubUrlFile -Force -ErrorAction SilentlyContinue }
if (Test-Path $tunnelLog) { Remove-Item $tunnelLog -Force -ErrorAction SilentlyContinue }
if (Test-Path $tunnelErr) { Remove-Item $tunnelErr -Force -ErrorAction SilentlyContinue }

if (-not (Test-Path $cloudflaredExe)) {
  Write-Host ""
  Write-Host "  [1/3] Mengunduh komponen jembatan internet resmi Cloudflare (hanya 1 kali, ~35 MB)..." -ForegroundColor Yellow
  $dlUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
  try {
    Invoke-WebRequest -Uri $dlUrl -OutFile $cloudflaredExe -UseBasicParsing
    Write-Host "        Selesai mengunduh cloudflared!" -ForegroundColor Green
  } catch {
    if (Test-Path $cloudflaredExe) { Remove-Item $cloudflaredExe -Force -ErrorAction SilentlyContinue }
    Write-Host "  Gagal mengunduh cloudflared. Pastikan internet aktif." -ForegroundColor Red
    Write-Host "  Detail: $($_.Exception.Message)" -ForegroundColor DarkGray
    exit 1
  }
}

# Find available local TCP port
$activePort = $Port
for ($p = $Port; $p -lt ($Port + 20); $p++) {
  $testListener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
  try {
    $testListener.Start()
    $testListener.Stop()
    $activePort = $p
    break
  } catch {}
}

Write-Host "  [2/3] Menyalakan server lokal SuaraTeks di port $activePort..." -ForegroundColor Cyan
$serverProc = Start-Process -FilePath "powershell.exe" -ArgumentList @(
  "-NoProfile",
  "-ExecutionPolicy", "Bypass",
  "-File", (Join-Path $root "server.ps1"),
  "-StartPort", "$activePort",
  "-NoBrowser"
) -PassThru -WindowStyle Hidden

Start-Sleep -Milliseconds 1200

Write-Host "  [3/3] Membuka link publik HTTPS agar bisa diakses orang lain..." -ForegroundColor Cyan
$tunnelProc = Start-Process -FilePath $cloudflaredExe -ArgumentList @(
  "tunnel",
  "--url", "http://127.0.0.1:$activePort",
  "--no-autoupdate"
) -RedirectStandardOutput $tunnelLog -RedirectStandardError $tunnelErr -PassThru -WindowStyle Hidden

$publicUrl = $null
try {
  for ($i = 0; $i -lt 45; $i++) {
    Start-Sleep -Milliseconds 700
    $combined = ""
    if (Test-Path $tunnelErr) { $combined += (Get-Content $tunnelErr -Raw -ErrorAction SilentlyContinue) }
    if (Test-Path $tunnelLog) { $combined += "`n" + (Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue) }

    if ($combined -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
      $publicUrl = $matches[1]
      break
    }
    if ($tunnelProc.HasExited) { break }
  }

  if (-not $publicUrl) {
    Write-Host ""
    Write-Host "  Gagal mendapatkan link publik Cloudflare. Cek koneksi internet/firewall Anda." -ForegroundColor Red
    exit 1
  }

  $jsonPayload = "{`"url`":`"$publicUrl`"}"
  [System.IO.File]::WriteAllText($pubUrlFile, $jsonPayload, [System.Text.Encoding]::UTF8)

  try { Set-Clipboard -Value $publicUrl } catch {}

  Write-Host ""
  Write-Host "  ================================================================" -ForegroundColor Green
  Write-Host "   SERVER EKSTERNAL SUARATEKS SUDAH ONLINE!" -ForegroundColor Green
  Write-Host ""
  Write-Host "   Link Publik : $publicUrl" -ForegroundColor White
  Write-Host ""
  Write-Host "   (Link sudah otomatis disalin! Tinggal Paste / Ctrl+V ke WhatsApp)" -ForegroundColor Yellow
  Write-Host "   Jangan tutup jendela ini selama orang lain masih mengakses web." -ForegroundColor DarkGray
  Write-Host "   Tekan Ctrl+C kapan saja untuk mematikan akses publik." -ForegroundColor DarkGray
  Write-Host "  ================================================================" -ForegroundColor Green
  Write-Host ""

  if (-not $NoBrowser) {
    Start-Process $publicUrl | Out-Null
  }

  while (-not $tunnelProc.HasExited -and -not $serverProc.HasExited) {
    Start-Sleep -Seconds 1
  }
} finally {
  if (Test-Path $pubUrlFile) { Remove-Item $pubUrlFile -Force -ErrorAction SilentlyContinue }
  if ($tunnelProc -and -not $tunnelProc.HasExited) { Stop-Process -Id $tunnelProc.Id -Force -ErrorAction SilentlyContinue }
  if ($serverProc -and -not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue }
}
