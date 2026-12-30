$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot

function Invoke-Step {
    param([string]$Name, [scriptblock]$Command)

    Write-Host "`n==> $Name"
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "Startup failed at '$Name' (exit code $LASTEXITCODE). See the output above."
    }
}

try {
    $key = Get-Content -LiteralPath '.env' -ErrorAction SilentlyContinue |
        Where-Object { $_ -match '^\s*OCM_API_KEY\s*=' } |
        Select-Object -First 1
    if (-not $key -or $key -match '^\s*OCM_API_KEY\s*=\s*["'']?(your-key-here)?["'']?\s*(#.*)?$') {
        throw 'Set OCM_API_KEY in .env before starting. See .env.example and README.md.'
    }

    Invoke-Step 'Start MiniStack and StackDeck' { docker compose up -d --wait }
    Invoke-Step 'Install dependencies' { .\bin\npm.cmd ci --no-audit --no-fund }
    Invoke-Step 'Deploy and run initial sync' { .\bin\npm.cmd run deploy }
    Invoke-Step 'Upload website to S3' { .\bin\npm.cmd run upload }
}
finally {
    Pop-Location
}
