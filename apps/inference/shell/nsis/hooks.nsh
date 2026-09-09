; The uninstaller names the data it leaves behind before it removes
; anything: the program files go, the inference data root stays. A silent
; uninstall shows nothing and takes `/SD`, without which NSIS skips the
; message box and falls through to the Abort below.
!macro NSIS_HOOK_PREUNINSTALL
  MessageBox MB_OKCANCEL "Your data stays on this computer.$\r$\n$\r$\nUninstalling removes Hearthscale Server's program files. It does not touch your models, settings or approvals, which stay in:$\r$\n$\r$\n%LOCALAPPDATA%\Hearthscale\inference$\r$\n$\r$\nDelete that folder by hand if you want them gone." /SD IDOK IDOK +2
    Abort
!macroend
