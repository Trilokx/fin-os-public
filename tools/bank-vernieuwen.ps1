<#
.SYNOPSIS
  Banktoestemming (Enable Banking) vernieuwen vanaf een Windows-pc, in een keer.

.DESCRIPTION
  Enable Banking stuurt na het inloggen bij de bank terug naar https://localhost:5006: het enige
  geregistreerde redirect-adres. Dit script maakt dat adres op deze pc bereikbaar met een
  SSH-tunnel naar de server en zet de controles eromheen:

    1. controleert of de server bereikbaar is en poort 5006 hier vrij is;
    2. legt op de server een momentopname vast (mac/finos.sh bankkoppeling voor);
    3. opent de tunnel naar 127.0.0.1:5006 op de server (niet "localhost": dat kan daar via IPv6
       bij een ander proces uitkomen) en opent Actual in de browser;
    4. wacht tot jij in Actual opnieuw hebt gekoppeld (see docs/OPERATIONS.md);
    5. controleert op de server en legt de nieuwe vervaldatum vast
       (mac/finos.sh bankkoppeling na --schrijf) en sluit de tunnel.

  Wachtwoorden en het inloggen bij de bank doe je zelf in de browser; dit script vraagt of bewaart
  niets daarvan.

.PARAMETER Server
  SSH-doel van de server. Standaard $env:FINOS_SERVER, anders "mac" (uit ~/.ssh/config).
  Buiten het thuisnetwerk: het Tailscale-adres, bijvoorbeeld gebruiker@100.x.y.z.

.PARAMETER Map
  De Fin OS-map op de server. Standaard ~/finos.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\bank-vernieuwen.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\bank-vernieuwen.ps1 -Server user@server
#>
[CmdletBinding()]
param(
  [string]$Server = $(if ($env:FINOS_SERVER) { $env:FINOS_SERVER } else { 'mac' }),
  [string]$Map = '~/finos'
)

$ErrorActionPreference = 'Stop'
$Poort = 5006

function Stap([string]$tekst) { Write-Host "`n== $tekst" -ForegroundColor Cyan }
function Fout([string]$tekst) { Write-Host "FOUT: $tekst" -ForegroundColor Red; exit 1 }
function OpServer([string]$opdracht) {
  # Uitvoer naar het scherm, zodat alleen de exitcode wordt teruggegeven.
  & ssh -o BatchMode=yes -o ConnectTimeout=15 $Server "cd $Map && $opdracht" | Out-Host
  return $LASTEXITCODE
}

Stap "Server $Server bereikbaar?"
& ssh -o BatchMode=yes -o ConnectTimeout=15 $Server 'echo ok' | Out-Null
if ($LASTEXITCODE -ne 0) {
  Fout "Geen SSH-verbinding met $Server. Buiten het thuisnetwerk: -Server <gebruiker>@<tailscale-ip>."
}

Stap "Poort $Poort vrij op deze pc?"
$bezet = Get-NetTCPConnection -LocalPort $Poort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($bezet) {
  $proces = Get-Process -Id $bezet.OwningProcess -ErrorAction SilentlyContinue
  $naam = if ($proces) { $proces.ProcessName } else { 'onbekend' }
  Write-Host "Poort $Poort is bezet door $naam (PID $($bezet.OwningProcess))."
  Write-Host 'De bank stuurt terug naar https://localhost:5006; dat moet hier bij Actual uitkomen.'
  $antwoord = Read-Host "Dat proces afsluiten? (j/n)"
  if ($antwoord -ne 'j') { Fout "Sluit $naam zelf af en start dit script opnieuw." }
  Stop-Process -Id $bezet.OwningProcess
  Start-Sleep -Seconds 3
  if (Get-NetTCPConnection -LocalPort $Poort -State Listen -ErrorAction SilentlyContinue) {
    Fout "Poort $Poort is nog bezet."
  }
}

Stap 'Momentopname op de server'
if ((OpServer 'bash mac/finos.sh bankkoppeling voor') -ne 0) { Fout 'Momentopname mislukt; er is niets veranderd.' }

Stap 'Tunnel openen'
$tunnel = Start-Process ssh -PassThru -WindowStyle Hidden -ArgumentList @(
  '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30',
  '-L', "${Poort}:127.0.0.1:${Poort}", $Server)
try {
  $open = $false
  for ($i = 0; $i -lt 20 -and -not $open; $i++) {
    Start-Sleep -Seconds 1
    if ($tunnel.HasExited) { Fout "De tunnel stopte meteen (exitcode $($tunnel.ExitCode))." }
    try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', $Poort); $c.Close(); $open = $true } catch { }
  }
  if (-not $open) { Fout 'De tunnel komt niet op.' }

  Start-Process "https://localhost:$Poort/bank-sync"
  Write-Host @"

Actual is geopend in je browser (https://localhost:$Poort/bank-sync).
  1. Accepteer de certificaatwaarschuwing en log in. Een verse browser downloadt eerst het
     budget; dat kan een paar minuten duren.
  2. Kaart Enable Banking -> Link bank account -> land, bank, personal -> Koppel bank in browser.
     Log in bij de bank en bevestig.
  3. Koppelscherm: per rekening 'Banksynchronisatie instellen' en kies de BESTAANDE rekening.
     Nooit 'Nieuwe rekening aanmaken', nooit 'Accounts ontkoppelen'. Dan 'Rekeningen koppelen'.
     Twee rekeningen met dezelfde naam? Het saldo in de kolom Saldo hoort bij het laatste
     banksaldo van die rekening in Actual.
  4. Herhaal 2 en 3 voor elke bank (ING, PayPal).
"@
  Read-Host 'Druk op Enter als alle rekeningen opnieuw gekoppeld zijn' | Out-Null

  Stap 'Controle en vervaldatum vastleggen'
  $code = OpServer 'bash mac/finos.sh bankkoppeling na --schrijf'
  if ($code -ne 0) {
    Write-Host 'De controle vond een probleem; er is niets vastgelegd. Laat de tunnel open en los het in Actual op,' -ForegroundColor Yellow
    Write-Host "of draai later op de server: bash mac/finos.sh bankkoppeling na --schrijf" -ForegroundColor Yellow
    Read-Host 'Druk op Enter om de tunnel te sluiten' | Out-Null
    exit 1
  }
  Write-Host "`nKlaar. Fin OS toont de nieuwe datum na de volgende keten (of: bash mac/finos.sh sync)." -ForegroundColor Green
}
finally {
  if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue }
}
