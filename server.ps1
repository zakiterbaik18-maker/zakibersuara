# Lightweight static HTTP server for SuaraTeks (zero external dependencies)
param(
  [int]$StartPort = 8080,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$pubUrlFile = Join-Path $root ".bin\public_url.json"

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.mjs'  = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.md'   = 'text/markdown; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
  '.wasm' = 'application/wasm'
  '.docx' = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  '.wav'  = 'audio/wav'
  '.mp3'  = 'audio/mpeg'
  '.m4a'  = 'audio/mp4'
  '.ogg'  = 'audio/ogg'
  '.webm' = 'audio/webm'
}

$blockedExts = @('.ps1', '.bat', '.cmd', '.exe', '.log')

$listener = $null
$port = $StartPort

for ($p = $StartPort; $p -lt ($StartPort + 20); $p++) {
  $candidate = New-Object System.Net.HttpListener
  $candidate.Prefixes.Add("http://127.0.0.1:$p/")
  try {
    $candidate.Start()
    $listener = $candidate
    $port = $p
    break
  } catch {
    $candidate.Close()
  }
}

if (-not $listener) {
  Write-Host "Gagal membuka port lokal ($StartPort-$($StartPort + 19))." -ForegroundColor Red
  exit 1
}

$url = "http://127.0.0.1:$port/"
Write-Host ""
Write-Host "  SuaraTeks berjalan di: $url" -ForegroundColor Cyan
Write-Host "  Tekan Ctrl+C untuk menghentikan server." -ForegroundColor DarkGray
Write-Host ""

if (-not $NoBrowser) {
  Start-Process $url | Out-Null
}

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    try {
      $rawPath = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)

      if ($rawPath -eq '/__public_url.json') {
        $jsonText = '{"url":""}'
        if (Test-Path -LiteralPath $pubUrlFile -PathType Leaf) {
          $jsonText = [System.IO.File]::ReadAllText($pubUrlFile, [System.Text.Encoding]::UTF8)
        }
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonText)
        $response.StatusCode = 200
        $response.ContentType = 'application/json; charset=utf-8'
        $response.Headers.Add('Cache-Control', 'no-store')
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
        continue
      }

      if ($rawPath -eq '/' -or [string]::IsNullOrWhiteSpace($rawPath)) {
        $rawPath = '/index.html'
      }

      $relativePath = $rawPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relativePath))
      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()

      $isDotPath = $relativePath.StartsWith('.') -or $relativePath.Contains("\.")
      if (
        (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) -or
        $isDotPath -or
        ($blockedExts -contains $ext)
      ) {
        $response.StatusCode = 403
        $bytes = [System.Text.Encoding]::UTF8.GetBytes('Forbidden')
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      } elseif (Test-Path -LiteralPath $fullPath -PathType Leaf) {
        $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        $response.StatusCode = 200
        $response.ContentType = $contentType
        $response.ContentLength64 = $bytes.Length
        $response.Headers.Add('Cache-Control', 'no-cache')
        $response.Headers.Add('X-Content-Type-Options', 'nosniff')
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $response.StatusCode = 404
        $bytes = [System.Text.Encoding]::UTF8.GetBytes('Not Found')
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      try { $response.StatusCode = 500 } catch {}
    } finally {
      try { $response.OutputStream.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
