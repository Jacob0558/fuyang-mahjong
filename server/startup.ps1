param([switch]$Remove)
$ErrorActionPreference='Stop'
$dir=[Environment]::GetFolderPath('Startup')
if(-not $dir){throw 'No user startup folder.'}
$link=Join-Path $dir 'Fuyang Mahjong - Hong Kong.lnk'
$wsh=New-Object -ComObject WScript.Shell
$tag='Fuyang Mahjong | Hong Kong table (current user)'
if((Test-Path -LiteralPath $link) -and $wsh.CreateShortcut($link).Description -ne $tag){throw 'A different shortcut uses that name.'}
if($Remove){
  if(Test-Path -LiteralPath $link){Remove-Item -LiteralPath $link}
  Write-Output 'Automatic start disabled. Running games were left untouched.'
  exit
}
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$app=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'hongkong.js')).Path
$exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$cmd="& '"+$node.Replace("'","''")+"' '"+$app.Replace("'","''")+"' --autostart"
$shortcut=$wsh.CreateShortcut($link)
$shortcut.TargetPath=$exe
$shortcut.Arguments='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "'+$cmd+'"'
$shortcut.WorkingDirectory=$PSScriptRoot
$shortcut.Description=$tag
$shortcut.IconLocation=$node+',0'
$shortcut.WindowStyle=7
$shortcut.Save()
$check=$wsh.CreateShortcut($link)
if($check.TargetPath -ne $exe -or $check.Arguments -ne $shortcut.Arguments){throw 'Unable to verify shortcut.'}
Write-Output 'Enabled automatic start at sign-in for this Windows user.'
