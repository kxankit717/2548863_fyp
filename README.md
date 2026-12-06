# ArthaPragya: Expense Tracker

A gradual rebuild of the Expense Management System. This first version includes the landing page, separate signup and login pages, and transaction entry. The Overview, Dashboard, and Reports workspace pages are intentionally blank. Stripe, chatbot, and other features are not included.

All transaction amounts are denominated in Nepalese rupees (NPR / रु). Changing the display currency does not convert existing numeric amounts; existing entries are treated as NPR.

## Requirements

- Node.js 20.9+
- Docker Desktop

## Run locally on Windows

1. Start Docker Desktop. In PowerShell, open this project folder and create the backend settings file:

   ```powershell
   Set-Location C:\Users\LENOVO\Documents\2548863_fyp
   Copy-Item backend\.env.example backend\.env
   ```

   Replace `SECRET_KEY` in `backend\.env` with a private random value of at least 48 characters. Generate one in PowerShell with:

   ```powershell
   [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
   ```

2. Start PostgreSQL and the FastAPI backend. The database is published on host port `5434`; the API is at `http://localhost:8001`.

   ```powershell
   docker compose up --build -d
   ```

3. In a second PowerShell terminal, install and start the frontend:

   ```powershell
   Set-Location frontend
   Copy-Item .env.local.example .env.local
   npm install
   npm run dev
   ```

4. Open the frontend URL shown by Next.js (usually `http://localhost:3000`). If the original app is already using port 3000, Next.js will choose another available port.

To stop the API and database, run `docker compose down` from the project folder. This preserves PostgreSQL data; do not use `docker compose down -v` unless you intend to delete it.

## Tests and checks

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```

```powershell
Set-Location frontend
npm run lint
npm run build
```
