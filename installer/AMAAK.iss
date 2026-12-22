#define MyAppName "AMAAK"
#define MyAppVersion GetEnv("AMAAK_VERSION")
#define SourceDir GetEnv("AMAAK_SOURCE_DIR")
#define OutputDir GetEnv("AMAAK_OUTPUT_DIR")

[Setup]
AppId={{com.amaak.studio}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=AMAAK
DefaultDirName={localappdata}\Programs\AMAAK
DefaultGroupName=AMAAK
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64
UninstallDisplayIcon={app}\AMAAK.exe
SetupIconFile={#SourceDir}\build\icon.ico
OutputDir={#OutputDir}
OutputBaseFilename=AMAAK_Offline_Enterprise_Setup
Compression=lzma2/normal
SolidCompression=no
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
Uninstallable=yes
VersionInfoVersion=1.9.2.0
VersionInfoProductVersion=1.9.2
VersionInfoProductName=AMAAK Offline Enterprise
VersionInfoDescription=AMAAK Offline Enterprise Installer

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "{#SourceDir}\dist\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\AMAAK"; Filename: "{app}\AMAAK.exe"
Name: "{autodesktop}\AMAAK"; Filename: "{app}\AMAAK.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\AMAAK.exe"; Description: "Launch AMAAK"; Flags: postinstall nowait skipifsilent
