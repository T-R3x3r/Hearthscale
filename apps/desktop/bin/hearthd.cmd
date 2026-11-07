@echo off
rem The Server's command, beside the CLI in the folder the installer puts
rem on the user PATH: the inference daemon the client carries.
"%~dp0..\resources\inference\hearthd.exe" %*
