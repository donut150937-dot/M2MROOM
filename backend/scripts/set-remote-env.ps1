# ถามที่อยู่ฐานข้อมูล Supabase แล้วบันทึกลง backend/.env.vercel (ไม่ต้องเปิดแก้ไฟล์เอง)
# ใช้: powershell -ExecutionPolicy Bypass -File backend/scripts/set-remote-env.ps1 [-Then seed|push]
param([string]$Then = '')

$envFile = Join-Path $PSScriptRoot '..\.env.vercel'
if (-not (Test-Path $envFile)) { New-Item -ItemType File $envFile | Out-Null }

Write-Host ''
Write-Host 'วางค่า DATABASE_URL จาก Supabase (พอร์ต 6543) แล้วกด Enter:' -ForegroundColor Cyan
$db = (Read-Host).Trim().Trim('"')
Write-Host 'วางค่า DIRECT_URL จาก Supabase (พอร์ต 5432) แล้วกด Enter:' -ForegroundColor Cyan
$direct = (Read-Host).Trim().Trim('"')

if ($db -notmatch '^postgres' -or $direct -notmatch '^postgres') { Write-Host 'ค่าต้องขึ้นต้นด้วย postgresql://  ลองใหม่อีกครั้ง' -ForegroundColor Red; exit 1 }
if ($db -match 'YOUR-PASSWORD' -or $direct -match 'YOUR-PASSWORD') { Write-Host 'ยังมี [YOUR-PASSWORD] อยู่ ให้แทนด้วยรหัสผ่านฐานข้อมูลก่อน' -ForegroundColor Red; exit 1 }
if ($db -notmatch 'connection_limit=') { $db += $(if ($db -match '\?') { '&' } else { '?' }) + 'connection_limit=1' }
if ($db -notmatch 'pgbouncer=') { $db += '&pgbouncer=true' }
$direct = ($direct -replace '[?&](connection_limit|pgbouncer)=[^&]*', '') -replace '[?&]$', ''

$lines = @(Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -notmatch '^\s*(DATABASE_URL|DIRECT_URL)\s*=' })
$lines = @("DATABASE_URL=`"$db`"", "DIRECT_URL=`"$direct`"") + $lines
[System.IO.File]::WriteAllLines((Resolve-Path $envFile), $lines, (New-Object System.Text.UTF8Encoding $false))
Write-Host 'บันทึกลง backend/.env.vercel แล้ว' -ForegroundColor Green

if ($Then) {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    $nodeDir = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Directory -Filter 'node-v*' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($nodeDir) { $env:Path = $nodeDir.FullName + ';' + $env:Path }
  }
  Push-Location (Join-Path $PSScriptRoot '..')
  npm run "remote:$Then"
  Pop-Location
}
