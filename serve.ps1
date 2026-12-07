# Simple local web server
#   This PC only:            powershell -ExecutionPolicy Bypass -File serve.ps1
#   Tablets on same Wi-Fi:   powershell -ExecutionPolicy Bypass -File serve.ps1 -Lan
#   (-Lan needs a one-time URL reservation + firewall rule, see README.md)
param([int]$Port = 8080, [switch]$Lan)
$root = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
if ($Lan) { $listener.Prefixes.Add("http://+:$Port/") } else { $listener.Prefixes.Add("http://localhost:$Port/") }
try { $listener.Start() } catch {
  Write-Host "Cannot start server: $($_.Exception.Message)" -ForegroundColor Red
  if ($Lan) { Write-Host "For -Lan, run the one-time setup in README.md (admin PowerShell), or run this script as administrator." -ForegroundColor Yellow }
  exit 1
}
Write-Host "Game running at http://localhost:$Port/  (Ctrl+C to stop)"
if ($Lan) {
  $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
    Select-Object -ExpandProperty IPAddress
  foreach ($ip in $ips) { Write-Host "On the tablet open:  http://${ip}:$Port/" -ForegroundColor Green }
}
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.md' = 'text/plain; charset=utf-8'; '.webmanifest' = 'application/manifest+json' }
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq '') { $path = 'index.html' }
    $full = [IO.Path]::GetFullPath((Join-Path $root $path))
    $res = $ctx.Response
    if ($full.StartsWith($root) -and (Test-Path $full -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($full)
      $ext = [IO.Path]::GetExtension($full).ToLower()
      $res.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $res.Headers.Add('Cache-Control', 'no-cache')
      $res.ContentLength64 = $bytes.Length
      try { if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) } } catch { }
    } else { $res.StatusCode = 404 }
    try { $res.Close() } catch { }
  }
} finally { $listener.Stop() }
