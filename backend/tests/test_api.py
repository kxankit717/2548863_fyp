import os
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

os.environ["DATABASE_URL"] = "sqlite:///./test_data.db"
os.environ["SECRET_KEY"] = "test-key-not-for-production-long-enough-48-characters"

import app.main as main
from fastapi.testclient import TestClient

from app.main import Base, app, engine


def setup_function():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def test_signup_login_and_add_transaction():
    with TestClient(app) as client:
        created = client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "taylor@example.com", "password": "a-good-password"},
        )
        assert created.status_code == 201
        assert created.json()["name"] == "Taylor"
        assert "httponly" in created.headers["set-cookie"].lower()

        transaction = client.post(
            "/api/transactions",
            json={
                "kind": "expense",
                "amount": "18.25",
                "category": "Food",
                "note": "Lunch",
                "occurred_on": "2026-12-01",
            },
        )
        assert transaction.status_code == 201
        assert transaction.json()["amount"] == 18.25
        assert transaction.json()["currency"] == "NPR"
        assert client.get("/api/transactions").json()[0]["note"] == "Lunch"

    with TestClient(app) as client:
        signed_in = client.post(
            "/api/auth/login",
            json={"email": "TAYLOR@example.com", "password": "a-good-password"},
        )
        assert signed_in.status_code == 200
        assert client.get("/api/transactions").status_code == 200


def test_transactions_require_an_account_and_reject_invalid_amounts():
    with TestClient(app) as client:
        assert client.get("/api/transactions").status_code == 401
        client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "taylor@example.com", "password": "a-good-password"},
        )
        response = client.post(
            "/api/transactions",
            json={
                "kind": "expense",
                "amount": "0",
                "category": "Food",
                "note": "",
                "occurred_on": "2026-12-01",
            },
        )
        assert response.status_code == 422


def test_transaction_can_be_edited_and_deleted():
    with TestClient(app) as client:
        client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "manage@example.com", "password": "a-good-password"},
        )
        created = client.post(
            "/api/transactions",
            json={
                "kind": "expense",
                "amount": "18.25",
                "category": "Food",
                "note": "Lunch",
                "occurred_on": "2026-12-01",
            },
        )
        transaction_id = created.json()["id"]
        edited = client.put(
            f"/api/transactions/{transaction_id}",
            json={
                "kind": "expense",
                "amount": "20",
                "category": "Shopping",
                "note": "Groceries",
                "occurred_on": "2026-12-02",
            },
        )
        assert edited.status_code == 200
        assert edited.json()["amount"] == 20
        assert edited.json()["note"] == "Groceries"

        deleted = client.delete(f"/api/transactions/{transaction_id}")
        assert deleted.status_code == 204
        assert client.get("/api/transactions").json() == []
        assert client.get("/api/dashboard").json()["expenses"] == 0


def test_forecast_average_then_linear_regression():
    with TestClient(app) as client:
        client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "forecast@example.com", "password": "a-good-password"},
        )
        current = date.today()
        for offset, amount in zip((2, 1, 0), (100, 200, 300)):
            month_index = current.year * 12 + current.month - 1 - offset
            year, month_zero_based = divmod(month_index, 12)
            response = client.post(
                "/api/transactions",
                json={
                    "kind": "expense",
                    "amount": amount,
                    "category": "Food",
                    "note": "Monthly expense",
                    "occurred_on": date(year, month_zero_based + 1, 15).isoformat(),
                },
            )
            assert response.status_code == 201

        forecast = client.get("/api/forecast")
        assert forecast.status_code == 200
        assert forecast.json()["method"] == "linear_regression"
        assert forecast.json()["months_used"] == 3
        assert forecast.json()["predicted_expense"] == 400
        assert [row["amount"] for row in forecast.json()["history"]] == [100, 200, 300]


def test_reports_and_csv_export_are_account_scoped():
    with TestClient(app) as client:
        client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "reports@example.com", "password": "a-good-password"},
        )
        client.post(
            "/api/transactions",
            json={
                "kind": "expense",
                "amount": "18.25",
                "category": "Food",
                "note": 'Lunch, "coffee"',
                "occurred_on": date.today().replace(day=1).isoformat(),
            },
        )
        report = client.get("/api/reports/monthly")
        assert report.status_code == 200
        assert len(report.json()["months"]) == 6
        assert report.json()["categories"] == [{"name": "Food", "value": 18.25}]

        exported = client.get("/api/reports/export")
        assert exported.status_code == 200
        assert 'Lunch, ""coffee"""' in exported.text

    with TestClient(app) as another_client:
        another_client.post(
            "/api/auth/register",
            json={"name": "Alex", "email": "another-reports@example.com", "password": "a-good-password"},
        )
        assert another_client.get("/api/reports/monthly").json()["categories"] == []
        assert another_client.get("/api/reports/export").text.count("\n") == 1


def test_stripe_checkout_records_original_npr_only_after_verified_webhook(monkeypatch):
    with TestClient(app) as client:
        registered = client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "stripe@example.com", "password": "a-good-password"},
        )
        assert registered.status_code == 201

        monkeypatch.setattr(main.settings, "stripe_secret_key", "sk_test_mock")
        monkeypatch.setattr(main.settings, "stripe_webhook_secret", "whsec_mock")
        monkeypatch.setattr(main, "exchange_rate", lambda _target: (Decimal("0.00675"), "test rate"))

        created_sessions = []

        def fake_create(**params):
            created_sessions.append(params)
            return SimpleNamespace(id="cs_test_wallet", url="https://checkout.stripe.test/session")

        monkeypatch.setattr(main.stripe.checkout.Session, "create", fake_create)
        checkout = client.post(
            "/api/payments/checkout",
            headers={"Origin": "http://localhost:3000"},
            json={
                "kind": "deposit",
                "amount": "10000",
                "category": "Income",
                "note": "Test top-up",
                "occurred_on": "2026-12-12",
            },
        )
        assert checkout.status_code == 200
        assert checkout.json()["amount_usd"] == 67.5
        assert created_sessions[0]["line_items"][0]["price_data"]["unit_amount"] == 6750

        attempt_id = checkout.json()["attempt_id"]
        assert client.get(f"/api/payments/{attempt_id}").json()["status"] == "pending"

        stripe_checkout = SimpleNamespace(
            id="cs_test_wallet",
            metadata={"payment_attempt_id": attempt_id},
            client_reference_id=attempt_id,
            payment_status="paid",
            mode="payment",
            currency="usd",
            amount_total=6750,
        )
        event = SimpleNamespace(
            type="checkout.session.completed",
            data=SimpleNamespace(object=stripe_checkout),
        )
        monkeypatch.setattr(main.stripe.Webhook, "construct_event", lambda *_args: event)

        webhook = client.post(
            "/api/payments/webhook",
            content=b"{}",
            headers={"Stripe-Signature": "test-signature"},
        )
        assert webhook.status_code == 200
        assert client.get(f"/api/payments/{attempt_id}").json()["status"] == "succeeded"

        duplicate = client.post(
            "/api/payments/webhook",
            content=b"{}",
            headers={"Stripe-Signature": "test-signature"},
        )
        assert duplicate.status_code == 200
        transactions = client.get("/api/transactions").json()
        assert len(transactions) == 1
        assert transactions[0]["amount"] == 10000
        assert transactions[0]["kind"] == "deposit"
        assert client.delete(f"/api/transactions/{transactions[0]['id']}").status_code == 409


def test_stripe_checkout_requires_a_secret_key(monkeypatch):
    with TestClient(app) as client:
        created = client.post(
            "/api/auth/register",
            json={"name": "Taylor", "email": "stripe-missing@example.com", "password": "a-good-password"},
        )
        assert created.status_code == 201
        monkeypatch.setattr(main.settings, "stripe_secret_key", "")
        response = client.post(
            "/api/payments/checkout",
            headers={"Origin": "http://localhost:3000"},
            json={
                "kind": "expense",
                "amount": "100",
                "category": "Food",
                "note": "Lunch",
                "occurred_on": "2026-12-12",
            },
        )
        assert response.status_code == 503
        assert "STRIPE_SECRET_KEY" in response.json()["detail"]
