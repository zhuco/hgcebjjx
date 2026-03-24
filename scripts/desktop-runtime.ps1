param(
  [Parameter(Mandatory = $true)]
  [string]$Command
)

$scriptPath = Join-Path $PSScriptRoot 'desktop-runtime.mjs'
node $scriptPath $Command
exit $LASTEXITCODE
