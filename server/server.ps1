# =============================================================
#  CS2 turnaj server - vsetko v jednom (spusta sa cez SERVER.bat)
#  1. stiahne / aktualizuje server   2. token a hesla (iba raz)
#  3. skusi nastavit router (UPnP)   4. vypise, ako sa pripojit
# =============================================================
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
Set-Location $here
$Host.UI.RawUI.WindowTitle = 'CS2 TURNAJ SERVER - NEZATVARAJ'
function Say($text, $color = 'White') { Write-Host $text -ForegroundColor $color }

Say ''
Say '  ==========================================' Cyan
Say '     CS2 TURNAJ SERVER' Cyan
Say '  ==========================================' Cyan

# ---------- 1) SteamCMD (oficialny nastroj od Valve) ----------
if (-not (Test-Path "$here\steamcmd\steamcmd.exe")) {
  Say "`nStahujem SteamCMD..." Yellow
  Invoke-WebRequest 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip' -OutFile "$here\steamcmd.zip"
  Expand-Archive "$here\steamcmd.zip" "$here\steamcmd" -Force
  Remove-Item "$here\steamcmd.zip"
}

# ---------- 2) Server: prvy raz stiahnut, inak aktualizovat ----------
if (-not (Test-Path "$here\cs2\game\bin\win64\cs2.exe")) {
  Say "`nPrvy raz stahujem CS2 server. Je to asi 60 GB, trva to 10-30 minut. Pockaj..." Yellow
} else {
  Say "`nKontrolujem aktualizacie servera..." Yellow
}
& "$here\steamcmd\steamcmd.exe" +force_install_dir "$here\cs2" +login anonymous +app_update 730 +quit | Out-Host
if (-not (Test-Path "$here\cs2\game\bin\win64\cs2.exe")) {
  Say "`nServer sa nepodarilo stiahnut. Skontroluj internet a miesto na disku a skus znova." Red
  exit 1
}

# ---------- 2b) Yplay: fun mody a lobby (Metamod + CounterStrikeSharp + Yplay) ----------
$csgo = "$here\cs2\game\csgo"
$yplayOk = $false
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try {
  if (-not (Test-Path "$csgo\addons\metamod")) {
    Say "`nInstalujem Metamod (potrebny pre Yplay)..." Yellow
    $mm = (Invoke-RestMethod 'https://mms.alliedmods.net/mmsdrop/2.0/mmsource-latest-windows').ToString().Trim()
    Invoke-WebRequest "https://mms.alliedmods.net/mmsdrop/2.0/$mm" -OutFile "$here\mm.zip"
    Expand-Archive "$here\mm.zip" $csgo -Force
    Remove-Item "$here\mm.zip"
  }
  if (-not (Test-Path "$csgo\addons\counterstrikesharp\dotnet")) {
    Say "`nInstalujem CounterStrikeSharp (potrebny pre Yplay)..." Yellow
    $rel = Invoke-RestMethod 'https://api.github.com/repos/roflmuffin/CounterStrikeSharp/releases/latest' -Headers @{ 'User-Agent' = 'cs2-turnaj' }
    $asset = $rel.assets | Where-Object { $_.name -like '*with-runtime*windows*' } | Select-Object -First 1
    Invoke-WebRequest $asset.browser_download_url -OutFile "$here\css.zip"
    Expand-Archive "$here\css.zip" $csgo -Force
    Remove-Item "$here\css.zip"
  }
  # Yplay plugin - pri kazdom starte skopirujeme najnovsi z repozitara
  $plug = "$csgo\addons\counterstrikesharp\plugins\Yplay"
  New-Item -ItemType Directory -Force $plug | Out-Null
  Copy-Item "$here\yplay\Yplay.dll" $plug -Force
  # Update CS2 riadok s Metamodom v gameinfo.gi zmaze -> kontrolujeme ho pri kazdom starte
  $gi = "$csgo\gameinfo.gi"
  $txt = Get-Content $gi -Raw
  if ($txt -notmatch 'csgo/addons/metamod') {
    $txt = $txt -replace '(Game_LowViolence\s+csgo_lv[^\r\n]*)', "`$1`r`n`t`t`tGame`tcsgo/addons/metamod"
    Set-Content $gi $txt -NoNewline
    Say 'gameinfo.gi upraveny (Metamod).' Green
  }
  $yplayOk = $true
} catch {
  Say "`nYplay sa nepodarilo nainstalovat: $($_.Exception.Message)" Yellow
  Say 'Turnaj funguje aj bez neho. Ak chces Yplay, nainstaluj Visual C++ Redistributable x64 a skus znova.' Yellow
}

# ---------- 3) Token od Steamu (iba raz) ----------
$tokenFile = "$here\token.txt"
$token = if (Test-Path $tokenFile) { (Get-Content $tokenFile -Raw).Trim() } else { '' }
while (-not $token) {
  Say "`nPotrebujem token od Steamu (iba raz)." Cyan
  Say '  1. Teraz sa otvori stranka Steamu (prihlas sa).'
  Say '  2. Do policka App ID napis 730, do Memo napis turnaj a klikni Create.'
  Say '  3. Skopiruj dlhy kod Login Token a vloz ho sem (pravy klik mysou = vlozit).'
  Start-Process 'https://steamcommunity.com/dev/managegameservers'
  $token = (Read-Host "`nToken").Trim()
  if ($token) { Set-Content $tokenFile $token }
}

# ---------- 4) Hesla (iba raz) ----------
$pwFile = "$here\hesla.txt"
if (-not (Test-Path $pwFile)) {
  Say "`nNastavime hesla (iba raz). Zmenis ich zmazanim suboru hesla.txt." Cyan
  $p = Read-Host 'Heslo pre hracov (Enter = bez hesla)'
  $a = ''
  while (-not $a) { $a = Read-Host 'Heslo pre teba ako admina (povinne)' }
  Set-Content $pwFile @($p, $a)
}
$pwLines = @(Get-Content $pwFile)
$pw = if ($pwLines.Count -gt 0) { $pwLines[0] } else { '' }
$admin = $pwLines[1]
Copy-Item "$here\turnaj.cfg" "$here\cs2\game\csgo\cfg\turnaj.cfg" -Force
Set-Content "$here\cs2\game\csgo\cfg\hesla.cfg" "sv_password `"$pw`"`r`nrcon_password `"$admin`""

# ---------- 5) Router: automaticke presmerovanie portov (UPnP) ----------
$local = $null
try { $local = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1).IPv4Address.IPAddress } catch {}
$upnp = $false
if ($local) {
  try {
    $nat = New-Object -ComObject HNetCfg.NATUPnP
    $maps = $nat.StaticPortMappingCollection
    if ($maps) {
      foreach ($m in @(@(27015, 'UDP'), @(27015, 'TCP'), @(27020, 'UDP'), @(8095, 'TCP'))) {
        try { $maps.Remove($m[0], $m[1]) } catch {}
        $null = $maps.Add($m[0], $m[1], $m[0], $local, $true, 'CS2 turnaj')
      }
      $upnp = $true
    }
  } catch {}
}

# ---------- 6) Verejna IP a co poslat kamaratom ----------
$public = try { (Invoke-RestMethod 'https://api.ipify.org' -TimeoutSec 5).ToString().Trim() } catch { 'NEZISTENA' }
# Yplay config: heslo panela = admin heslo, adresa a heslo do hry ako turnaj
if ($yplayOk) {
  $cfgDir = "$csgo\addons\counterstrikesharp\configs\plugins\Yplay"
  New-Item -ItemType Directory -Force $cfgDir | Out-Null
  $ycfg = [ordered]@{ PanelPort = 8095; PanelPassword = $admin; JoinAddress = "${public}:27015"; ServerPassword = $pw; TournamentPort = 3000; ConfigVersion = 1 }
  [IO.File]::WriteAllText("$cfgDir\Yplay.json", ($ycfg | ConvertTo-Json))
}

$map = Read-Host "`nNa akej mape? (Enter = de_mirage)"
if (-not $map) { $map = 'de_mirage' }

$cmdNet = if ($pw) { "password $pw; connect ${public}:27015" } else { "connect ${public}:27015" }
$cmdLan = if ($pw) { "password $pw; connect ${local}:27015" } else { "connect ${local}:27015" }
$info = @"
AKO SA PRIPOJIT NA TURNAJ
=========================
V CS2 stlac ~ (konzola) a vloz:

  Z domu (cez internet):
    $cmdNet

  V tej istej sieti / na LAN:
    $cmdLan

  Kameraman cez GOTV (z domu):
    connect ${public}:27020

  Lobby (Yplay) - staci kliknut na HRAT:
    http://${public}:8095/join
"@
Set-Content "$here\POSLI_KAMARATOM.txt" $info
try { Set-Clipboard -Value $cmdNet } catch {}

Say "`n$info" Green
Say 'Prikaz na pripojenie z domu je skopirovany - staci ho kamaratom vlozit do chatu (Ctrl+V).' Green
Say 'Je ulozeny aj v subore POSLI_KAMARATOM.txt.' Green
if ($upnp) {
  Say "`nRouter nastaveny automaticky (UPnP) - kamarati z domu by sa mali pripojit." Green
} else {
  Say "`nRouter sa nepodarilo nastavit automaticky. V jednej sieti (LAN) to nevadi." Yellow
  Say 'Ak sa kamarati z domu nevedia pripojit, treba v routeri zapnut UPnP' Yellow
  Say "alebo presmerovat porty 27015 a 27020 na $local (napis Simonovi)." Yellow
}
Say "`nServer vypnes napisanim  quit  do tohto okna - potom sa zavru aj porty na routeri." Cyan
Say "Zapas spustis v CS2 konzole:  rcon_password TVOJE_ADMIN_HESLO  a potom  rcon mp_warmup_end" Cyan
if ($yplayOk) {
  Say "Yplay panel (fun mody, lobby): http://localhost:8095  heslo = tvoje admin heslo" Cyan
}
Say "Windows sa mozno opyta na firewall - klikni Povolit.`n" Cyan

# ---------- 7) Start servera ----------
try {
  & "$here\cs2\game\bin\win64\cs2.exe" -dedicated -console -usercon -port 27015 +game_type 0 +game_mode 1 `
    +sv_setsteamaccount $token +tv_enable 1 +map $map +exec turnaj.cfg
} finally {
  # ---------- 8) Po vypnuti: zavriet porty na routeri ----------
  if ($upnp) {
    try {
      foreach ($m in @(@(27015, 'UDP'), @(27015, 'TCP'), @(27020, 'UDP'), @(8095, 'TCP'))) { try { $maps.Remove($m[0], $m[1]) } catch {} }
      Say "`nPorty na routeri su zavrete." Green
    } catch {}
  }
}
