import os

os.environ["DATABASE_URL"] = "sqlite:///./test_data.db"
os.environ["SECRET_KEY"] = "test-key-not-for-production-long-enough-48-characters"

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
