@echo off
rem The installed CLI, in a folder of its own: PATHEXT resolves a bare
rem `hearthscale` to `Hearthscale.exe` before any `.cmd` beside it, so the
rem install root is not what goes on the user PATH. The command is the
rem platform's program, which finds its helpers beside itself.
"%~dp0..\resources\hearthp\hearthp.exe" %*
