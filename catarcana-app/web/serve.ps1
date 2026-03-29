param(
  [int]$Port = 18080,
  [string]$Root = ""
)
# Default site root = directory that contains this serve.ps1 (the web folder).
if ([string]::IsNullOrWhiteSpace($Root)) {
  $scriptDir = $PSScriptRoot
  if ([string]::IsNullOrWhiteSpace($scriptDir)) {
    $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
  }
  $Root = $scriptDir
}
$Root = [System.IO.Path]::GetFullPath($Root)

Write-Host ""
Write-Host "Local static server" -ForegroundColor DarkYellow
Write-Host "Root: $Root"
Write-Host "URL:  http://localhost:$Port/"
Write-Host "Stop: Ctrl+C in this window"
Write-Host ""

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)

try {
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "[ERROR] Cannot start listener on $prefix" -ForegroundColor Red
  Write-Host "        $($_.Exception.Message)" -ForegroundColor DarkGray
  Write-Host ""
  Write-Host "Port $Port is probably already in use. Fix:" -ForegroundColor Yellow
  Write-Host "  1) In the OTHER window running serve.ps1, press Ctrl+C." -ForegroundColor Cyan
  Write-Host "  2) Or use another port, e.g. -Port 18082" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "Find PID (run in PowerShell as Admin if needed):" -ForegroundColor DarkGray
  Write-Host "  Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue | Select LocalPort,OwningProcess" -ForegroundColor DarkGray
  Write-Host "  Stop-Process -Id <PID> -Force" -ForegroundColor DarkGray
  exit 1
}

function Close-ResponseSafe($resp) {
  try { $resp.Close() } catch { }
}

function Write-BodyAndClose($resp, [int]$statusCode, [string]$ctype, [byte[]]$body) {
  try {
    $resp.StatusCode = $statusCode
    if ($ctype) { $resp.ContentType = $ctype }
    if ($body -and $body.Length -gt 0) {
      $resp.ContentLength64 = $body.LongLength
      $resp.OutputStream.Write($body, 0, $body.Length)
    }
    else {
      $resp.ContentLength64 = 0
    }
  }
  catch {
    # Client closed early (browser cancel / prefetch) -> ignore
  }
  Close-ResponseSafe $resp
}

try {
  while ($true) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    $rawPath = $request.Url.AbsolutePath.TrimStart("/")
    if ([string]::IsNullOrWhiteSpace($rawPath)) {
      $rawPath = "index.html"
    }

    # Subfolders allowed; block ..
    $rel = $rawPath.Replace("/", [IO.Path]::DirectorySeparatorChar)
    if ($rel -match "\.\.") {
      $response.StatusCode = 403
      Close-ResponseSafe $response
      continue
    }

    $filePath = Join-Path $Root $rel
    $rootFull = [System.IO.Path]::GetFullPath($Root)
    $fileFull = [System.IO.Path]::GetFullPath($filePath)
    if (!$fileFull.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
      $response.StatusCode = 403
      Close-ResponseSafe $response
      continue
    }

    # Directory URL -> index.html inside
    if ((Test-Path -LiteralPath $filePath -ErrorAction SilentlyContinue) -and (Get-Item -LiteralPath $filePath -ErrorAction SilentlyContinue).PSIsContainer) {
      $filePath = Join-Path $filePath "index.html"
      $fileFull = [System.IO.Path]::GetFullPath($filePath)
      if (!$fileFull.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
        $response.StatusCode = 403
        Close-ResponseSafe $response
        continue
      }
    }

    if (!(Test-Path -LiteralPath $filePath)) {
      $notFound = "404 Not Found: /$rawPath"
      $buf = [System.Text.Encoding]::UTF8.GetBytes($notFound)
      Write-BodyAndClose $response 404 "text/plain; charset=utf-8" $buf
      continue
    }
    if (!(Test-Path -LiteralPath $filePath -PathType Leaf)) {
      $response.StatusCode = 404
      Close-ResponseSafe $response
      continue
    }

    $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
    $ctype = switch ($ext) {
      ".html" { "text/html; charset=utf-8" }
      ".js" { "application/javascript; charset=utf-8" }
      ".mjs" { "application/javascript; charset=utf-8" }
      ".css" { "text/css; charset=utf-8" }
      ".json" { "application/json; charset=utf-8" }
      ".png" { "image/png" }
      ".jpg" { "image/jpeg" }
      ".jpeg" { "image/jpeg" }
      ".webp" { "image/webp" }
      ".svg" { 'image/svg+xml' }
      ".ico" { "image/x-icon" }
      default { 'application/octet-stream' }
    }

    $bytes = [System.IO.File]::ReadAllBytes($filePath)
    Write-BodyAndClose $response 200 $ctype $bytes
  }
}
finally {
  try {
    if ($listener.IsListening) {
      $listener.Stop()
    }
  } catch { }
  try {
    $listener.Close()
  } catch { }
}

