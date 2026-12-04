# 读取 JSON 清单（[{file, text}]），用 System.Speech 中文语音逐段合成 16kHz 单声道 WAV。
# 由 server/src/audio-seed.mjs 调用，也可手动运行：
#   powershell -ExecutionPolicy Bypass -File gen-seed-audio.ps1 -Manifest manifest.json -OutDir ..\data\media\seed
param(
    [Parameter(Mandatory = $true)][string]$Manifest,
    [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Force -Path $OutDir | Out-Null }

$items = Get-Content -Raw -Encoding UTF8 $Manifest | ConvertFrom-Json

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$chosen = $null
foreach ($v in $synth.GetInstalledVoices()) {
    try {
        $info = $v.VoiceInfo
        if ($info.Culture.Name -eq 'zh-CN' -and $v.Enabled) {
            if ($info.Name -like '*Kangkang*') { $chosen = $info.Name; break }
            if (-not $chosen) { $chosen = $info.Name }
        }
    } catch { }
}
if ($chosen) {
    $synth.SelectVoice($chosen)
    Write-Output ("VOICE " + $chosen)
} else {
    Write-Output "VOICE none-zh-CN (using default)"
}
# 博物馆讲解语速略缓
$synth.Rate = -1
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono
)

$ok = 0
$fail = 0
foreach ($it in $items) {
    $out = Join-Path $OutDir $it.file
    try {
        $synth.SetOutputToWaveFile($out, $fmt)
        $synth.Speak([string]$it.text)
        $synth.SetOutputToNull()
        if ((Test-Path $out) -and (Get-Item $out).Length -gt 2048) { $ok++ } else { $fail++; Write-Output ("EMPTY " + $it.file) }
    } catch {
        $fail++
        Write-Output ("FAIL " + $it.file + " : " + $_.Exception.Message)
        try { $synth.SetOutputToNull() } catch { }
    }
}
$synth.Dispose()
Write-Output ("DONE ok=" + $ok + " fail=" + $fail + " total=" + $items.Count)
