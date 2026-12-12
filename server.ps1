param(
  [int]$Port = 8080,
  [switch]$NoBrowser,
  [int]$AutoExitSeconds = 0
)

$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$MimeTypes = @{
  '.html'        = 'text/html; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.js'          = 'application/javascript; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.woff2'       = 'font/woff2'
  '.woff'        = 'font/woff'
  '.ttf'         = 'font/ttf'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.ico'         = 'image/x-icon'
  '.jpg'         = 'image/jpeg'
  '.pdf'         = 'application/pdf'
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "मालवी किराना स्टोर बिलिंग सर्वर प्रारंभ: $prefix" -ForegroundColor Green

if (-not $NoBrowser) {
  Start-Process $prefix
}

$deadline = if ($AutoExitSeconds -gt 0) { (Get-Date).AddSeconds($AutoExitSeconds) } else { [DateTime]::MaxValue }

try {
  while ($listener.IsListening -and (Get-Date) -lt $deadline) {
    $async = $listener.BeginGetContext($null, $null)
    while (-not $async.AsyncWaitHandle.WaitOne(250)) {
      if ((Get-Date) -ge $deadline) { break }
    }
    if ((Get-Date) -ge $deadline) { break }

    $ctx = $listener.EndGetContext($async)
    try {
      $reqPath = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
      if ($reqPath -eq '/' -or $reqPath -eq '') { $reqPath = '/index.html' }

      $relPath = $reqPath.TrimStart('/').Replace('/', '\')
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $relPath))

      if (-not $fullPath.StartsWith($RootDir, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
        $ctx.Response.StatusCode = 404
        $bytes = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        $mime = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { 'application/octet-stream' }

        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        $ctx.Response.StatusCode = 200
        $ctx.Response.ContentType = $mime
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.Headers.Add('Cache-Control', 'no-cache')
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      # क्लाइंट कनेक्शन बंद होने पर अनदेखा करें
    } finally {
      try { $ctx.Response.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
