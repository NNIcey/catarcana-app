# 将 20 张「观星喵」立绘 PNG 导入为 web/assets/cats/0.png … 19.png，并更新 cat-mascot.png
# 用法（在 PowerShell 中）：
#   cd G:\catarcana-app\web\tools
#   .\import-cat-assets.ps1
#   .\import-cat-assets.ps1 -SourceDir "D:\我的图\fortune-cats"
#
# 默认从 Cursor 工作区素材目录读取；若该目录没有图，请用 -SourceDir 指向你保存 20 张 png 的文件夹。
# 会按文件名排序后取前 20 张；若要固定顺序，可把文件命名为 01.png … 20.png。

param(
  [string]$SourceDir = "C:\Users\63201\.cursor\projects\g-catarcana-app\assets"
)

$ErrorActionPreference = "Stop"
$webRoot = Split-Path $PSScriptRoot -Parent
$catsDir = Join-Path $webRoot "assets\cats"
$mascot = Join-Path $webRoot "assets\cat-mascot.png"

if (-not (Test-Path -LiteralPath $SourceDir)) {
  throw "源目录不存在: $SourceDir`n请把 20 张 png 放进该目录，或用 -SourceDir 指定文件夹。"
}

$pngs = Get-ChildItem -LiteralPath $SourceDir -File -Filter "*.png" |
  Where-Object { $_.Name -notmatch '^(readme|\.|MP_verify)' } |
  Sort-Object Name

if ($pngs.Count -lt 20) {
  throw "需要至少 20 张 PNG，当前 $($pngs.Count) 张。目录: $SourceDir"
}

if (-not (Test-Path $catsDir)) { New-Item -ItemType Directory -Path $catsDir -Force | Out-Null }

Get-ChildItem -LiteralPath $catsDir -Filter "*.png" -ErrorAction SilentlyContinue | Remove-Item -Force

for ($i = 0; $i -lt 20; $i++) {
  $src = $pngs[$i].FullName
  $dst = Join-Path $catsDir "$i.png"
  Copy-Item -LiteralPath $src -Destination $dst -Force
}

Copy-Item -LiteralPath (Join-Path $catsDir "0.png") -Destination $mascot -Force

Write-Host "OK: 已写入 0.png … 19.png -> $catsDir"
Write-Host "OK: cat-mascot.png 已与 0.png 同步"
