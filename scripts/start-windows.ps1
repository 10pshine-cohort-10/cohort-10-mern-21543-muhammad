# Run from any directory. The native MySQL fallback applies only to this local installation.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not (Test-Path -LiteralPath '.env')) { throw 'Configure .env first; see docs/database.md.' }
if (-not (Test-Path -LiteralPath 'node_modules/.bin/vite.cmd')) {
    npm ci
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
$config = ConvertFrom-StringData ((Get-Content .env | Where-Object { $_ -match '^DB_(HOST|PORT)=' }) -join [Environment]::NewLine)
$localInstall = Join-Path $env:LOCALAPPDATA 'InternshipNotes'
$server = Join-Path $localInstall 'mysql-8.4.7-winx64/bin/mysqld.exe'
$data = Join-Path $localInstall 'data'
function Test-LocalDatabasePort {
    try {
        $client = [Net.Sockets.TcpClient]::new('127.0.0.1', 33307)
        $client.Dispose()
        return $true
    } catch { return $false }
}
if ($config.DB_HOST -eq '127.0.0.1' -and $config.DB_PORT -eq '33307' -and
    (Test-Path $server) -and (Test-Path $data) -and -not (Test-LocalDatabasePort)) {
    Start-Process -WindowStyle Hidden -FilePath $server -ArgumentList @('--no-defaults', "--datadir=`"$data`"", '--bind-address=127.0.0.1','--port=33307','--mysqlx=OFF')
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if (Test-LocalDatabasePort) { break }
        Start-Sleep -Seconds 1
    }
}
npm run db:setup -w server
if ($LASTEXITCODE) { exit $LASTEXITCODE }
npm run dev
exit $LASTEXITCODE
