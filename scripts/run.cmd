@echo off
setlocal EnableExtensions

set "ENTRY=%~dp0wrap-git-bash.js"
set "NODE_OPTIONS="
set "NODE_EXE="

if defined NODE_BIN (
  if exist "%NODE_BIN%" if not exist "%NODE_BIN%\*" set "NODE_EXE=%NODE_BIN%"
)
if defined NODE_EXE goto :run

where node >nul 2>nul
if not errorlevel 1 (
  set "NODE_EXE=node"
  goto :run
)

if not defined NODE_EXE if defined FNM_DIR if exist "%FNM_DIR%\aliases\default\node.exe" set "NODE_EXE=%FNM_DIR%\aliases\default\node.exe"
if not defined NODE_EXE if defined APPDATA if exist "%APPDATA%\fnm\aliases\default\node.exe" set "NODE_EXE=%APPDATA%\fnm\aliases\default\node.exe"
if not defined NODE_EXE if defined USERPROFILE if exist "%USERPROFILE%\AppData\Roaming\fnm\aliases\default\node.exe" set "NODE_EXE=%USERPROFILE%\AppData\Roaming\fnm\aliases\default\node.exe"
if not defined NODE_EXE if defined NVM_SYMLINK if exist "%NVM_SYMLINK%\node.exe" set "NODE_EXE=%NVM_SYMLINK%\node.exe"
if not defined NODE_EXE if defined VOLTA_HOME if exist "%VOLTA_HOME%\bin\node.exe" set "NODE_EXE=%VOLTA_HOME%\bin\node.exe"
if not defined NODE_EXE if defined LOCALAPPDATA if exist "%LOCALAPPDATA%\Volta\bin\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Volta\bin\node.exe"
if not defined NODE_EXE if defined USERPROFILE if exist "%USERPROFILE%\scoop\shims\node.exe" set "NODE_EXE=%USERPROFILE%\scoop\shims\node.exe"
if not defined NODE_EXE if defined ProgramFiles if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "C:\Program Files (x86)\nodejs\node.exe" set "NODE_EXE=C:\Program Files (x86)\nodejs\node.exe"

if defined NODE_EXE goto :run

>&2 echo Error: Node.js not found.
>&2 echo Install Node.js and ensure it is available in PATH, or set NODE_BIN to node.exe.
exit /b 127

:run
"%NODE_EXE%" "%ENTRY%" %*
exit /b %ERRORLEVEL%
