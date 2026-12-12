@echo off
title मालवी किराना स्टोर - बिलिंग ऐप सर्वर
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 8080
pause
