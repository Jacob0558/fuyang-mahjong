$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female,[System.Speech.Synthesis.VoiceAge]::Adult,0,[cultureinfo]'zh-CN')
$s.Voice.Name
$folder=(New-Item -ItemType Directory -Path runtime/voices-new -Force).FullName
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(22050,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$names=@(foreach($suit in @('万','筒','条')){foreach($digit in '一二三四五六七八九'.ToCharArray()){[string]$digit+$suit}})
$names+=@('东风','南风','西风','北风','红中','发财','白板','碰','杠','胡啦','杠上开花','抢杠胡','扎杠胡','自摸')
$s.Rate=0
for($i=0;$i -lt $names.Count;$i++){
 $s.SetOutputToWaveFile("$folder\$i.wav",$format)
 $s.Speak($names[$i]+'！')
 $s.SetOutputToNull()
}
$s.Dispose()
