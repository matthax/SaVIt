@echo off
rem VI Save Manager: starts it in the background (no window; it keeps copying saves while you play) and opens it in
rem your browser. If it is already running, this just opens it. Stop it from Settings, Stop the app.
node "%~dp0server.mjs" --daemon --open %*
if errorlevel 1 pause
