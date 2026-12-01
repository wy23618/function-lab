$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (-not (Test-Path 'node_modules/vite')) {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'Frontend dependency installation failed.' }
}
Write-Host 'Local photo recognition uses DeepSeek via https://func.hellovian.com/ and requires internet access.'
npm.cmd run dev
exit $LASTEXITCODE
