; The CLI folder, with `hearthscale` and `hearthd`, on the user PATH, the
; start at sign-in and the sandbox on uninstall, and the uninstaller's
; first page.
!include "LogicLib.nsh"
!include "StrFunc.nsh"
!include "WinMessages.nsh"
; Each pass declares only the function it uses; NSIS treats an unused one
; as an error.
!ifdef BUILD_UNINSTALLER
  ${UnStrRep}
!else
  ${StrRep}
!endif

; A shell reads its environment when it starts, so the broadcast is what
; makes `hearthscale` and `hearthd` resolve in the next one rather than
; after the next sign-in.
!macro broadcastEnvironment
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

; The entry is taken out of Path before it is put back, so it survives one
; install and never accumulates over an update. Every entry is surrounded
; by ';' first, so one replacement matches the first entry and the last
; alike.
!macro customInstall
  ReadRegStr $0 HKCU "Environment" "Path"
  ${StrRep} $1 ";$0;" ";$INSTDIR\bin;" ";"
  StrCpy $1 $1 -1
  StrCpy $1 $1 "" 1
  ${If} $1 == ""
    WriteRegExpandStr HKCU "Environment" "Path" "$INSTDIR\bin"
  ${Else}
    WriteRegExpandStr HKCU "Environment" "Path" "$1;$INSTDIR\bin"
  ${EndIf}
  !insertmacro broadcastEnvironment
!macroend

!macro customUnInstall
  ReadRegStr $0 HKCU "Environment" "Path"
  ${UnStrRep} $1 ";$0;" ";$INSTDIR\bin;" ";"
  StrCpy $1 $1 -1
  StrCpy $1 $1 "" 1
  ${If} $1 == ""
    DeleteRegValue HKCU "Environment" "Path"
  ${Else}
    WriteRegExpandStr HKCU "Environment" "Path" "$1"
  ${EndIf}
  !insertmacro broadcastEnvironment
  ; The start at sign-in goes with the program, but an update keeps it.
  ; Electron names the entry after the app's user model id.
  ${IfNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
    !insertmacro removeSandbox
  ${EndIf}
!macroend

; The sandbox is the computer's, not the program's: one account, its
; firewall filters, its grants and its helper folder serve every Windows
; user of the computer who runs Hearthscale. So the uninstaller asks, and
; the helper asks Windows for administrator rights to take it all back. A
; dismissed prompt leaves the sandbox as it was. The set-up writes its
; registry key before its last step, so a set-up that stopped part way is
; offered too. The helper goes with the program, so a removal that fails
; says how to try again.
!macro removeSandbox
  SetRegView 64
  ClearErrors
  EnumRegKey $0 HKLM "SOFTWARE\Hearthscale\Sandbox" 0
  ${IfNot} ${Errors}
  ${AndIf} ${FileExists} "$INSTDIR\resources\hearthp\srt-win.exe"
    MessageBox MB_YESNO|MB_ICONQUESTION "Remove the Hearthscale sandbox from this computer too? Windows asks for administrator rights. Choose No if another account on this computer uses Hearthscale." /SD IDNO IDNO keepSandbox
      ExecWait '"$INSTDIR\resources\hearthp\srt-win.exe" uninstall' $1
      ${If} $1 != 0
      ${AndIf} $1 != 10
        MessageBox MB_OK|MB_ICONEXCLAMATION "Part of the Hearthscale sandbox stays on this computer. To remove it, install Hearthscale again, then uninstall it." /SD IDOK
      ${EndIf}
    keepSandbox:
  ${EndIf}
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Your data stays on this computer."
  !define MUI_WELCOMEPAGE_TEXT "Uninstalling removes Hearthscale's program files. It does not touch your sessions, apps, grants, models or settings, which stay in:$\r$\n$\r$\n%LOCALAPPDATA%\Hearthscale$\r$\n$\r$\nDelete that folder by hand if you want them gone."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
