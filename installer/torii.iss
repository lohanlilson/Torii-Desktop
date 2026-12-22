; Torii for Windows — installer (Inno Setup 6)
#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

[Setup]
AppId={{6B1E3C1A-0F7E-4C8B-9A61-7D0F3B2E1A10}
AppName=Torii
AppVersion={#MyAppVersion}
AppPublisher=Lohan Lilson S. Lopes
AppPublisherURL=https://lohanlilson.github.io/torii/
DefaultDirName={localappdata}\Programs\Torii
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\out
OutputBaseFilename=Torii-Setup
SetupIconFile=..\assets\torii.ico
UninstallDisplayIcon={app}\Torii.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na área de trabalho"; GroupDescription: "Atalhos:"

[Files]
Source: "..\out\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
Type: filesandordirs; Name: "{app}\ui"
Type: filesandordirs; Name: "{app}\server"

[Icons]
Name: "{autoprograms}\Torii"; Filename: "{app}\Torii.exe"
Name: "{autodesktop}\Torii"; Filename: "{app}\Torii.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Torii.exe"; Description: "Abrir o Torii"; Flags: nowait postinstall skipifsilent
; Update from inside the app: opens Torii again on its own
Filename: "{app}\Torii.exe"; Flags: nowait; Check: WizardSilent
