@echo off
cd /d "%~dp0"
where node >nul || (echo Install Node.js 24 terlebih dahulu. & pause & exit /b 1)
where dotnet >nul || (echo Install .NET 8 SDK terlebih dahulu. & pause & exit /b 1)
call npm ci --ignore-scripts --no-audit --no-fund || (pause & exit /b 1)
call npm run lint || (pause & exit /b 1)
call npm run test:local || (pause & exit /b 1)
call npm run build:windows-ui || (pause & exit /b 1)
dotnet publish desktop\TronPlayer.csproj -c Release -r win-x64 --self-contained true -o desktop\publish || (pause & exit /b 1)
echo Jalankan desktop\publish\TronPlayer.exe
pause
