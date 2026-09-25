@echo off
rem The installed CLI, in a folder of its own: PATHEXT resolves a bare
rem `hearthscale` to `Hearthscale.exe` before any `.cmd` beside it, so the
rem install root is not what goes on the user PATH. The client's Electron
rem binary is the tree's only Node, and the bundle sits beside the unpacked
rem modules because an ES module resolves the keychain and the sandbox
rem helper by walking the directories above itself.
setlocal
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\Hearthscale.exe" "%~dp0..\resources\app.asar.unpacked\hearthp\hearthp.mjs" %*
