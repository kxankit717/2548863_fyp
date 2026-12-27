# Artha Pragya Expense Tracker

A gradual rebuild of the Expense Management System. This version includes the landing page, separate signup and login pages, a financial overview, transaction management, a monthly spending forecast, financial reports with CSV export, and Stripe Checkout for deposits and expenses. The Dashboard route redirects to the Overview. The chatbot and automatic expense categorization are not included.

The app ledger remains in Nepalese rupees (NPR / रु). Stripe Checkout charges the converted USD amount; a verified payment records the original NPR amount in the app. Display-currency conversions are estimates only and do not alter stored transactions or move money between currencies.

The forecast uses linear regression when there are at least three months of expense history, and the average monthly expense otherwise. Reports show the last six months of income and expenses, all-time expense totals by category, and an export of the user's transactions as CSV. Transactions can be edited or deleted, except for Stripe-confirmed entries so payment records remain consistent.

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

   Add your Stripe **test-mode** secret key to `STRIPE_SECRET_KEY`. Never use or copy the credentials embedded in the legacy PHP files. You need a Stripe account registered in a Stripe-supported country; Nepal is not currently listed for direct account signup.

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

## Test Stripe Checkout locally

1. Add your Stripe test-mode secret key as `STRIPE_SECRET_KEY` in `backend\.env`, then rebuild/restart the API:

   ```powershell
   docker compose up --build -d
   ```

2. Install and authenticate the Stripe CLI, then forward Stripe test events to the local webhook:

   ```powershell
   stripe login
   stripe listen --events checkout.session.completed --forward-to localhost:8001/api/payments/webhook
   ```

3. Copy the `whsec_...` signing secret printed by `stripe listen` into `STRIPE_WEBHOOK_SECRET` in `backend\.env`. In a second terminal, restart the API:

   ```powershell
   docker compose up -d --force-recreate api
   ```

4. Use the app's “Top up via Stripe” or “Pay expense via Stripe” button and complete Checkout with a Stripe test card such as `4242 4242 4242 4242`, a future expiry date, and any CVC.

The app saves a paid transaction only after validating Stripe's signed webhook event. Without the webhook listener and signing secret, Stripe cannot confirm the payment to the local app. Use test-mode credentials only. Exchange rates are fetched from ExchangeRate-API's free endpoint and may be delayed; converted display values are estimates, not settlement amounts.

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
