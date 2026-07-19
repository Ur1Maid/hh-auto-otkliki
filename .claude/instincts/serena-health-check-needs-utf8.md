---
name: serena-health-check-needs-utf8
confidence: 0.9
created: 2026-07-19
tags: [windows, serena, python, encoding]
---

# Action
Перед `serena project health-check` в PowerShell устанавливай `$env:PYTHONUTF8='1'`.

# Evidence
Serena 1.6.0 на Windows с кодировкой cp1252 успешно завершает внутренние проверки, но падает
при печати Unicode checkmark с `UnicodeEncodeError`; с переменной окружения команда завершается
с exit 0.

# Examples
```powershell
$env:PYTHONUTF8='1'
serena project health-check
```

```powershell
$env:PYTHONUTF8='1'; serena project health-check
```
