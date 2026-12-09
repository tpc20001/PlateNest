# PlateNest：做出一個 PlateNest.exe（單一檔案，可以直接傳給朋友），放到桌面
param([switch]$NoStart, [switch]$CI, [string]$Edition = '', [string]$Repo = '')
$ErrorActionPreference = 'Stop'
$env:PYTHONIOENCODING = 'utf-8'
function Rest($a) { if ($a.Count -gt 1) { return $a[1..($a.Count-1)] } else { return @() } }
$kit = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }

Step '[1/4] Python'
function Get-Py {
    foreach ($c in @(@('py','-3.12'),@('py','-3.11'),@('py','-3.13'),@('py','-3.10'),@('python'))) {
        try { $ra = Rest $c; $v = (& $c[0] @ra -c "import sys;print(f'{sys.version_info[0]}.{sys.version_info[1]}')" 2>$null); if ($v -match '^3\.(10|11|12|13)$') { return ,$c } } catch {}
    }
    $cand = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'; if (Test-Path $cand) { return ,@($cand) }
    return $null
}
$py = Get-Py
if (-not $py) {
    Write-Host 'Installing Python 3.11.9 (per-user)...' -ForegroundColor Yellow
    $inst = Join-Path $env:TEMP 'python-3.11.9-amd64.exe'
    Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe' -OutFile $inst -UseBasicParsing
    Start-Process -FilePath $inst -ArgumentList '/quiet InstallAllUsers=0 PrependPath=0 Include_test=0' -Wait
    $py = Get-Py; if (-not $py) { throw 'Python install finished but Python was not found.' }
}

Step '[2/4] Build tools'
$envDir = Join-Path $env:LOCALAPPDATA 'PlateNestBuilder'
$venvPy = Join-Path $envDir '.venv\Scripts\python.exe'
New-Item -ItemType Directory -Force -Path $envDir | Out-Null
if (-not (Test-Path $venvPy)) { $ra = Rest $py; & $py[0] @ra -m venv (Join-Path $envDir '.venv'); if ($LASTEXITCODE -ne 0) { throw 'venv failed' } }
& $venvPy -m pip install --disable-pip-version-check -q --upgrade pip pyinstaller
if ($LASTEXITCODE -ne 0) { throw 'pip failed' }

Step '[3/4] Build PlateNest.exe (one file)'
$work = Join-Path $envDir 'work'; if (Test-Path $work) { Remove-Item $work -Recurse -Force }
$stage = Join-Path $work 'web'
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Copy-Item (Join-Path $kit 'web\*') $stage -Recurse -Force
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'core') | Out-Null
Copy-Item (Join-Path $kit 'core\*.js') (Join-Path $stage 'core') -Force
New-Item -ItemType Directory -Force -Path (Join-Path $kit 'web\core') | Out-Null
Copy-Item (Join-Path $kit 'core\*.js') (Join-Path $kit 'web\core') -Force
# update.json：GitHub 更新來源、版本種類（dev＝開發版可接手機；customer＝客戶正式版）
$uj = Join-Path $stage 'update.json'
$u = Get-Content $uj -Raw -Encoding UTF8 | ConvertFrom-Json
if ($Repo) { $u.repo = $Repo }
if ($Edition) { $u.edition = $Edition }
[IO.File]::WriteAllText($uj, ($u | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
Write-Host ('  repo=' + $u.repo + '  edition=' + $u.edition)
& $venvPy -m PyInstaller --noconfirm --clean --onefile --windowed --name PlateNest --icon (Join-Path $kit 'PlateNest.ico') `
    --add-data ($stage + ';web') --add-data ((Join-Path $kit 'build\cacert_pem.txt') + ';.') --distpath (Join-Path $work 'dist') --workpath (Join-Path $work 'build') --specpath $work `
    (Join-Path $kit 'build\nestapp.py')
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed' }
$exe = Join-Path $work 'dist\PlateNest.exe'
if (-not (Test-Path $exe)) { throw 'EXE was not created' }
Copy-Item $exe (Join-Path $kit 'PlateNest.exe') -Force
if ($CI) { Write-Host ('Done (CI): ' + (Join-Path $kit 'PlateNest.exe')) -ForegroundColor Green; exit 0 }

Step '[4/4] Copy to Desktop'
$desk = [Environment]::GetFolderPath('Desktop')
Copy-Item $exe (Join-Path $desk 'PlateNest.exe') -Force
Write-Host ''
Write-Host ('Done: ' + (Join-Path $desk 'PlateNest.exe') + '  (this one file can be sent to friends)') -ForegroundColor Green
if (-not $NoStart) { Start-Process (Join-Path $desk 'PlateNest.exe') }
