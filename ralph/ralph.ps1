<#
.SYNOPSIS
  Ralph — автономный цикл Claude Code для hh-auto-otkliki.
  Каждую итерацию запускает headless `claude` с ralph/PROMPT.md: агент берёт одну задачу из
  ralph/ROADMAP.md, делает её, верифицирует (npm test + ревьюеры), коммитит, отмечает [x].

.DESCRIPTION
  Состояние между итерациями живёт только в ROADMAP.md / PROGRESS.md (агент без памяти).
  Цикл останавливается при: файле ralph/STOP, достижении -MaxIterations, или строке
  "RALPH: ALL DONE" в выводе.

.PARAMETER MaxIterations  Максимум итераций (защита от runaway). По умолчанию 30.
.PARAMETER Model          Модель оркестратора (главный цикл играет роль orchestrator). По умолчанию
                          claude-opus-4-8 (Opus планирует/делегирует; субагенты implementer=Sonnet 4.5,
                          ревьюеры=Opus 4.8 — по своим frontmatter в .claude/agents).
.PARAMETER Branch         Ветка разработки. По умолчанию ralph/auto (в главном дереве). Любая другая
                          ветка (🔀 SPLIT-майлстоун) АВТОМАТИЧЕСКИ гонится в собственном git worktree
                          <родитель клона>/<хвост>-wt — параллельные прогоны не дерутся за одно дерево
                          (см. ralph/BRANCHES.md). Существующий worktree переиспользуется.
.PARAMETER Yolo           Полный автономный режим: --dangerously-skip-permissions. ОПАСНО, см. README.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1
  powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -MaxIterations 10 -Yolo
  # 🔀 SPLIT-майлстоун — сам создаст/переиспользует worktree ../speed-apply-wt:
  powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/speed-apply -MaxIterations 10
#>
param(
  [int]$MaxIterations = 30,
  [string]$Model = "claude-opus-4-8",
  [string]$Branch = "ralph/auto",
  [switch]$Yolo
)

$ErrorActionPreference = "Stop"
$ralphDir = $PSScriptRoot
$root = Split-Path -Parent $ralphDir     # главный клон (где лежит этот скрипт)
$BaseBranch = "ralph/auto"

if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
  throw "CLI 'claude' не найден в PATH. Установи Claude Code и убедись, что 'claude' доступен."
}

# --- Изоляция майлстоунов через git worktree (0 токенов модели) ---
# Каждый 🔀 SPLIT-майлстоун гонится в СВОЁМ рабочем дереве (worktree), чтобы параллельные
# прогоны Ralph не дрались за одно дерево (git не даёт держать ветку в двух worktree сразу).
# Всё делается детерминированным shell'ом ЗДЕСЬ — агент про worktree ничего не знает и не тратит
# на это ни одного вызова. Базовая ветка ($BaseBranch) работает прямо в главном дереве.
# Путь worktree: <родитель клона>/<хвост-ветки>-wt (та же схема, что у ручных worktree:
# ralph/speed-apply → ../speed-apply-wt). Существующий worktree ПЕРЕИСПОЛЬЗУЕТСЯ (не пересоздаём).
if ($Branch -eq $BaseBranch) {
  $workDir = $root
  $cur = (git -C $root rev-parse --abbrev-ref HEAD).Trim()
  if ($cur -ne $Branch) {
    Write-Host "[ralph] Главное дерево на '$cur' → переключаю на '$Branch'." -ForegroundColor Yellow
    git -C $root checkout $Branch
  }
} else {
  $leaf = ($Branch -split '/')[-1]
  $workDir = Join-Path (Split-Path -Parent $root) ($leaf + "-wt")

  # Ветку нельзя держать в двух worktree: если она занята главным деревом — паркуем его на базу.
  $mainCur = (git -C $root rev-parse --abbrev-ref HEAD).Trim()
  if ($mainCur -eq $Branch) {
    Write-Host "[ralph] '$Branch' занята главным деревом → паркую его на '$BaseBranch' (ветка живёт в worktree)." -ForegroundColor Yellow
    git -C $root checkout $BaseBranch
  }

  if (Test-Path (Join-Path $workDir ".git")) {
    Write-Host "[ralph] Переиспользую worktree: $workDir" -ForegroundColor DarkGray
  } else {
    git -C $root show-ref --verify --quiet ("refs/heads/" + $Branch)
    if ($?) {
      Write-Host "[ralph] Создаю worktree для '$Branch': $workDir" -ForegroundColor Yellow
      git -C $root worktree add $workDir $Branch
    } else {
      Write-Host "[ralph] Новая ветка '$Branch' + worktree от '$BaseBranch': $workDir" -ForegroundColor Yellow
      git -C $root worktree add -b $Branch $workDir $BaseBranch
    }
  }
}

Set-Location $workDir

# Пути prompt/stop/logs — В РАБОЧЕМ ДЕРЕВЕ ветки (не в главном клоне): у каждого worktree свой
# ralph/PROMPT.md (идентичен), свой STOP и свои logs — прогоны в разных ветках не мешают друг другу.
$promptPath = Join-Path $workDir "ralph\PROMPT.md"
$stopFile   = Join-Path $workDir "ralph\STOP"
$logDir     = Join-Path $workDir "ralph\logs"
New-Item -ItemType Directory -Force $logDir | Out-Null

# Аргументы прав доступа для headless-режима.
if ($Yolo) {
  $permArgs = @("--dangerously-skip-permissions")
  Write-Host "[ralph] YOLO: полный автономный режим без подтверждений." -ForegroundColor Red
} else {
  $permArgs = @("--permission-mode", "acceptEdits",
                "--allowedTools", "Read,Edit,Write,Grep,Glob,Bash,Task,TodoWrite")
}

$prompt = Get-Content -Raw $promptPath

# --- Реестр активных прогонов (центральный, git-ignored) ---
# Чтобы ВСЕГДА было видно, какая ветка/майлстоун сейчас гонится (иначе два прогона могут
# дублировать задачу). $ralphDir = ralph/ ГЛАВНОГО клона (не worktree) → прогоны ВСЕХ worktree
# сходятся в один каталог ralph/runs/. Детерминированный shell = 0 токенов модели. Параллельные
# прогоны пишут РАЗНЫЕ файлы (по хвосту ветки) → без гонок. Смотреть: Get-Content ralph/runs/*.json.
$runsDir = Join-Path $ralphDir "runs"
New-Item -ItemType Directory -Force $runsDir | Out-Null
$runFile = Join-Path $runsDir (($Branch -split '/')[-1] + ".json")
$activeMs = ""
$wtRoadmap = Join-Path $workDir "ralph\ROADMAP.md"
if (Test-Path $wtRoadmap) {
  # Майлстоун ветки берём из заголовка «## Mxx … SPLIT->ralph/<branch>» (имя ветки — ASCII,
  # надёжнее метки ▶ ACTIVE, которую первая итерация могла ещё не проставить). Фолбэк на ACTIVE.
  $pat = '^##\s+(M\d+).*' + [regex]::Escape($Branch)
  $hit = Select-String -Path $wtRoadmap -Pattern $pat | Select-Object -First 1
  if (-not $hit) { $hit = Select-String -Path $wtRoadmap -Pattern '^##\s+(M\d+).*ACTIVE' | Select-Object -First 1 }
  if ($hit) { $activeMs = $hit.Matches[0].Groups[1].Value }
}
if (Test-Path $runFile) {
  try {
    $prev = Get-Content -Raw $runFile | ConvertFrom-Json
    if ($prev.status -eq "running") {
      Write-Host "[ralph] ВНИМАНИЕ: '$Branch' уже помечен running (start $($prev.startedUtc), pid $($prev.pid), $($prev.worktree)). Возможен параллельный дубль — проверь ralph/runs/." -ForegroundColor Red
    }
  } catch {}
}
$startRec = [pscustomobject]@{
  branch = $Branch; milestone = $activeMs; status = "running"
  startedUtc = ((Get-Date).ToUniversalTime().ToString("s") + "Z"); endedUtc = $null
  pid = $PID; worktree = $workDir; model = $Model; host = $env:COMPUTERNAME
}
# UTF-8 БЕЗ BOM (PS 5.1 Set-Content -Encoding UTF8 добавляет BOM → ломает чтение node/jq).
[System.IO.File]::WriteAllText($runFile, ($startRec | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "[ralph] Реестр: $Branch / $activeMs -> running ($runFile)" -ForegroundColor DarkGray

$runOutcome = "max_iterations"
try {
for ($i = 1; $i -le $MaxIterations; $i++) {
  if (Test-Path $stopFile) {
    Write-Host "[ralph] Найден файл STOP — останавливаюсь." -ForegroundColor Yellow
    $runOutcome = "stopped"
    break
  }

  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $log = Join-Path $logDir ("iter-{0:000}-{1}.log" -f $i, $stamp)
  Write-Host "`n=== [ralph] Итерация $i / $MaxIterations ($stamp) ===" -ForegroundColor Cyan

  $headSha = (git rev-parse HEAD).Trim()

  # Headless: закрываем stdin ($null) — иначе claude ждёт ввод и пишет warning в stderr;
  # под $ErrorActionPreference=Stop любой stderr нативной команды роняет цикл, поэтому на
  # время вызова переводим EAP в Continue и возвращаем обратно после.
  $prevEAP = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $null | & claude -p $prompt --model $Model --max-turns 40 @permArgs 2>&1 |
    Tee-Object -FilePath $log
  $ErrorActionPreference = $prevEAP

  if (Select-String -Path $log -Pattern "RALPH: ALL DONE" -Quiet) {
    Write-Host "[ralph] Бэклог пуст (RALPH: ALL DONE). Готово." -ForegroundColor Green
    $runOutcome = "done"
    break
  }

  # Защита от застревания: если за итерацию не появилось нового коммита — предупреждаем.
  $newSha = (git rev-parse HEAD).Trim()
  if ($newSha -eq $headSha) {
    Write-Host "[ralph] Внимание: итерация без нового коммита (возможно BLOCKED). Смотри $log и PROGRESS.md." -ForegroundColor Yellow
  }

  Start-Sleep -Seconds 3
}
}
finally {
  # Отмечаем прогон завершённым в реестре — даже при ошибке/Ctrl-C, чтобы не остался «running».
  try {
    $rec = Get-Content -Raw $runFile | ConvertFrom-Json
    $rec.status   = $runOutcome
    $rec.endedUtc = ((Get-Date).ToUniversalTime().ToString("s") + "Z")
    [System.IO.File]::WriteAllText($runFile, ($rec | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "[ralph] Реестр: $Branch -> $runOutcome" -ForegroundColor DarkGray
  } catch {}
}

Write-Host "[ralph] Цикл завершён. Логи: $logDir" -ForegroundColor Cyan
