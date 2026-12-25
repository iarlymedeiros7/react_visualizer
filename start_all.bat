@echo off
echo Starting IAmedeiros Pulse...

start "Pulse Render Server" cmd /c "node server/index.js"
start "Pulse Frontend" cmd /c "npm run dev"

echo Frontend: http://localhost:1212
echo Backend: http://localhost:1313
