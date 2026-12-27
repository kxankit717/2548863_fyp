from __future__ import annotations

import csv
import io
import json
import logging
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Annotated, Literal
from urllib.error import URLError
from urllib.request import Request as UrlRequest, urlopen
from uuid import uuid4

import pandas as pd
import stripe
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from jose import JWTError, jwt
from pwdlib import PasswordHash
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sklearn.linear_model import LinearRegression
from sqlalchemy import Date, DateTime, ForeignKey, Numeric, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

CURRENCY_CODE = "NPR"
STRIPE_CURRENCY = "usd"
EXCHANGE_RATE_URL = "https://open.er-api.com/v6/latest/NPR"
DISPLAY_CURRENCIES = {"NPR", "USD", "EUR", "GBP", "INR"}
logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://fyp:fyp_dev_only@localhost:5434/fyp"
    secret_key: str = Field(min_length=48)
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
engine_options = {"connect_args": {"check_same_thread": False}} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, pool_pre_ping=True, **engine_options)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
password_hash = PasswordHash.recommended()


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    transactions: Mapped[list[Transaction]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    category: Mapped[str] = mapped_column(String(80))
    note: Mapped[str] = mapped_column(String(255), default="")
    occurred_on: Mapped[date] = mapped_column(Date, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    user: Mapped[User] = relationship(back_populates="transactions")


class PaymentAttempt(Base):
    __tablename__ = "payment_attempts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    amount_npr: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    amount_usd_cents: Mapped[int] = mapped_column()
    exchange_rate: Mapped[Decimal] = mapped_column(Numeric(16, 10))
    category: Mapped[str] = mapped_column(String(80))
    note: Mapped[str] = mapped_column(String(255), default="")
    occurred_on: Mapped[date] = mapped_column(Date)
    stripe_session_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    transaction_id: Mapped[int | None] = mapped_column(ForeignKey("transactions.id"), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class Registration(Credentials):
    name: str = Field(min_length=1, max_length=100)


class TransactionInput(BaseModel):
    kind: Literal["expense", "deposit"]
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    category: str = Field(min_length=1, max_length=80)
    note: str = Field(default="", max_length=255)
    occurred_on: date


class UserOutput(BaseModel):
    id: int
    name: str
    email: EmailStr

    model_config = ConfigDict(from_attributes=True)


def get_db():
    with SessionLocal() as db:
        yield db


def create_access_token(user_id: int) -> str:
    expires = datetime.now(timezone.utc) + timedelta(days=7)
    return jwt.encode({"sub": str(user_id), "exp": expires}, settings.secret_key, algorithm="HS256")


def set_session_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        "access_token",
        create_access_token(user.id),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
        path="/",
    )


def require_user(
    db: Annotated[Session, Depends(get_db)],
    access_token: Annotated[str | None, Cookie()] = None,
) -> User:
    if not access_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in.")
    try:
        payload = jwt.decode(access_token, settings.secret_key, algorithms=["HS256"])
        user_id = int(payload["sub"])
    except (JWTError, KeyError, TypeError, ValueError):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Your session has expired. Please sign in.",
        ) from None
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account not found.")
    return user


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Artha Pragya Expense Tracker API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    with engine.connect() as connection:
        connection.execute(select(1))
    return {"status": "ok"}


@app.post("/api/auth/register", response_model=UserOutput, status_code=status.HTTP_201_CREATED)
def register(payload: Registration, response: Response, db: Annotated[Session, Depends(get_db)]):
    email = str(payload.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with that email already exists.")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Name is required.")
    user = User(name=name, email=email, password_hash=password_hash.hash(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    set_session_cookie(response, user)
    return user


@app.post("/api/auth/login", response_model=UserOutput)
def login(payload: Credentials, response: Response, db: Annotated[Session, Depends(get_db)]):
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is None or not password_hash.verify(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.")
    set_session_cookie(response, user)
    return user


@app.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> Response:
    response.delete_cookie(
        "access_token",
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.get("/api/auth/me", response_model=UserOutput)
def me(user: Annotated[User, Depends(require_user)]):
    return user


def transaction_dict(item: Transaction) -> dict:
    return {
        "id": item.id,
        "kind": item.kind,
        "amount": float(item.amount),
        "currency": CURRENCY_CODE,
        "category": item.category,
        "note": item.note,
        "occurred_on": item.occurred_on.isoformat(),
    }


def exchange_rate(target: str) -> tuple[Decimal, str]:
    if target not in DISPLAY_CURRENCIES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unsupported display currency.")
    if target == CURRENCY_CODE:
        return Decimal("1"), "Same currency"

    request = UrlRequest(EXCHANGE_RATE_URL, headers={"User-Agent": "ArthaPragya/1.0"})
    try:
        with urlopen(request, timeout=8) as response:
            data = json.loads(response.read())
    except (URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The exchange-rate service is unavailable. Try again later.",
        ) from error

    try:
        if data.get("result") != "success" or data.get("base_code") != CURRENCY_CODE:
            raise ValueError("Unexpected exchange-rate response.")
        rate = Decimal(str(data["rates"][target]))
    except (KeyError, TypeError, ValueError, InvalidOperation) as error:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The exchange-rate service returned an invalid rate.",
        ) from error

    if not rate.is_finite() or rate <= 0:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The exchange-rate service returned an invalid rate.")
    return rate, str(data.get("time_last_update_utc", "Update time unavailable"))


@app.get("/api/currency/rate")
def get_currency_rate(
    target: str,
    _user: Annotated[User, Depends(require_user)],
):
    rate, updated_at = exchange_rate(target.upper())
    return {"base": CURRENCY_CODE, "target": target.upper(), "rate": float(rate), "updated_at": updated_at}


@app.get("/api/transactions")
def list_transactions(user: Annotated[User, Depends(require_user)], db: Annotated[Session, Depends(get_db)]):
    items = db.scalars(
        select(Transaction)
        .where(Transaction.user_id == user.id)
        .order_by(Transaction.occurred_on.desc(), Transaction.id.desc())
    )
    return [transaction_dict(item) for item in items]


@app.put("/api/transactions/{transaction_id}")
def update_transaction(
    transaction_id: int,
    payload: TransactionInput,
    user: Annotated[User, Depends(require_user)],
    db: Annotated[Session, Depends(get_db)],
):
    item = db.scalar(select(Transaction).where(Transaction.id == transaction_id, Transaction.user_id == user.id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transaction not found.")
    paid_attempt = db.scalar(
        select(PaymentAttempt.id).where(
            PaymentAttempt.transaction_id == transaction_id,
            PaymentAttempt.status == "succeeded",
        )
    )
    if paid_attempt is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Stripe-confirmed transactions cannot be edited.")
    for key, value in payload.model_dump().items():
        setattr(item, key, value)
    db.commit()
    db.refresh(item)
    return transaction_dict(item)


@app.delete("/api/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    transaction_id: int,
    user: Annotated[User, Depends(require_user)],
    db: Annotated[Session, Depends(get_db)],
):
    item = db.scalar(select(Transaction).where(Transaction.id == transaction_id, Transaction.user_id == user.id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transaction not found.")
    paid_attempt = db.scalar(
        select(PaymentAttempt.id).where(
            PaymentAttempt.transaction_id == transaction_id,
            PaymentAttempt.status == "succeeded",
        )
    )
    if paid_attempt is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Stripe-confirmed transactions cannot be deleted.")
    db.delete(item)
    db.commit()


def user_transactions(db: Session, user_id: int) -> list[Transaction]:
    return list(
        db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user_id)
            .order_by(Transaction.occurred_on.desc(), Transaction.id.desc())
        )
    )


def analytics(db: Session, user_id: int) -> tuple[list[Transaction], Decimal, Decimal]:
    items = user_transactions(db, user_id)
    income = sum((item.amount for item in items if item.kind == "deposit"), Decimal("0"))
    expenses = sum((item.amount for item in items if item.kind == "expense"), Decimal("0"))
    return items, income, expenses


@app.get("/api/dashboard")
def dashboard(user: Annotated[User, Depends(require_user)], db: Annotated[Session, Depends(get_db)]):
    items, income, expenses = analytics(db, user.id)
    return {
        "balance": float(income - expenses),
        "income": float(income),
        "expenses": float(expenses),
        "recent": [transaction_dict(item) for item in items[:6]],
    }


@app.get("/api/reports/monthly")
def monthly_report(user: Annotated[User, Depends(require_user)], db: Annotated[Session, Depends(get_db)]):
    items, _, _ = analytics(db, user.id)
    current = date.today().replace(day=1)
    month_starts = []
    for offset in range(5, -1, -1):
        month = current.month - offset
        year = current.year + (month - 1) // 12
        month = (month - 1) % 12 + 1
        month_starts.append(date(year, month, 1))

    month_keys = {month.strftime("%Y-%m") for month in month_starts}
    grouped = defaultdict(lambda: {"income": Decimal("0"), "expenses": Decimal("0")})
    categories: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for item in items:
        key = item.occurred_on.strftime("%Y-%m")
        if key in month_keys:
            grouped[key]["income" if item.kind == "deposit" else "expenses"] += item.amount
        if item.kind == "expense":
            categories[item.category] += item.amount

    return {
        "months": [
            {
                "month": month.strftime("%b"),
                "key": month.strftime("%Y-%m"),
                "income": float(grouped[month.strftime("%Y-%m")]["income"]),
                "expenses": float(grouped[month.strftime("%Y-%m")]["expenses"]),
            }
            for month in month_starts
        ],
        "categories": [
            {"name": name, "value": float(amount)}
            for name, amount in sorted(categories.items())
        ],
    }


@app.get("/api/forecast")
def forecast(user: Annotated[User, Depends(require_user)], db: Annotated[Session, Depends(get_db)]):
    items = user_transactions(db, user.id)
    expense_rows = [
        {"month": item.occurred_on.strftime("%Y-%m"), "amount": float(item.amount)}
        for item in items
        if item.kind == "expense"
    ]
    frame = pd.DataFrame(expense_rows, columns=["month", "amount"])
    if frame.empty:
        return {
            "predicted_expense": 0.0,
            "method": "not_enough_data",
            "months_used": 0,
            "history": [],
        }

    monthly = frame.groupby("month", as_index=False)["amount"].sum().sort_values("month").reset_index(drop=True)
    values = monthly["amount"].tolist()
    if len(values) >= 3:
        model = LinearRegression()
        model.fit([[index] for index in range(len(values))], values)
        predicted = max(0.0, float(model.predict([[len(values)]])[0]))
        method = "linear_regression"
    else:
        predicted = float(sum(values) / len(values))
        method = "average"

    history = [
        {"month": row.month, "amount": round(float(row.amount), 2)}
        for row in monthly.itertuples(index=False)
    ]
    return {
        "predicted_expense": round(predicted, 2),
        "method": method,
        "months_used": len(values),
        "history": history,
    }


@app.get("/api/reports/export")
def export_report(user: Annotated[User, Depends(require_user)], db: Annotated[Session, Depends(get_db)]):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["date", "type", "category", "description", "amount"])
    for item in user_transactions(db, user.id):
        writer.writerow([item.occurred_on.isoformat(), item.kind, item.category, item.note, item.amount])
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="artha-pragya-transactions.csv"'},
    )


def object_value(item, key: str, default=None):
    if isinstance(item, dict):
        return item.get(key, default)
    return getattr(item, key, default)


@app.post("/api/payments/checkout")
def create_checkout_session(
    payload: TransactionInput,
    request: Request,
    user: Annotated[User, Depends(require_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if not settings.stripe_secret_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Stripe is not configured. Add STRIPE_SECRET_KEY to backend/.env.",
        )

    origin = request.headers.get("origin", "").rstrip("/")
    allowed_origins = {item.strip().rstrip("/") for item in settings.cors_origins.split(",") if item.strip()}
    if origin not in allowed_origins:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Checkout must be started from an allowed app origin.")

    rate, _ = exchange_rate(STRIPE_CURRENCY.upper())
    amount_usd_cents = int(
        (payload.amount * rate * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    )
    if amount_usd_cents < 50:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "The converted amount is below Stripe's minimum USD charge of $0.50.",
        )

    attempt = PaymentAttempt(
        user_id=user.id,
        kind=payload.kind,
        amount_npr=payload.amount,
        amount_usd_cents=amount_usd_cents,
        exchange_rate=rate,
        category=payload.category,
        note=payload.note,
        occurred_on=payload.occurred_on,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    stripe.api_key = settings.stripe_secret_key
    title = "Wallet top-up" if payload.kind == "deposit" else "Expense payment"
    try:
        checkout = stripe.checkout.Session.create(
            mode="payment",
            payment_method_types=["card"],
            line_items=[
                {
                    "price_data": {
                        "currency": STRIPE_CURRENCY,
                        "unit_amount": amount_usd_cents,
                        "product_data": {"name": title},
                    },
                    "quantity": 1,
                }
            ],
            client_reference_id=attempt.id,
            metadata={"payment_attempt_id": attempt.id},
            success_url=f"{origin}/payments/success/{attempt.id}",
            cancel_url=f"{origin}/payments/cancelled",
        )
    except stripe.StripeError as error:
        attempt.status = "failed"
        db.commit()
        logger.exception("Stripe Checkout session creation failed")
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Stripe could not start Checkout. Check your test-mode key and try again.",
        ) from error

    checkout_id = object_value(checkout, "id")
    checkout_url = object_value(checkout, "url")
    if not checkout_id or not checkout_url:
        attempt.status = "failed"
        db.commit()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Stripe returned an incomplete Checkout session.")

    attempt.stripe_session_id = checkout_id
    db.commit()
    return {
        "attempt_id": attempt.id,
        "checkout_url": checkout_url,
        "amount_npr": float(attempt.amount_npr),
        "amount_usd": amount_usd_cents / 100,
        "exchange_rate": float(rate),
    }


@app.get("/api/payments/{attempt_id}")
def get_payment_attempt(
    attempt_id: str,
    user: Annotated[User, Depends(require_user)],
    db: Annotated[Session, Depends(get_db)],
):
    attempt = db.scalar(
        select(PaymentAttempt).where(
            PaymentAttempt.id == attempt_id,
            PaymentAttempt.user_id == user.id,
        )
    )
    if attempt is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment attempt not found.")
    return {
        "id": attempt.id,
        "status": attempt.status,
        "kind": attempt.kind,
        "amount_npr": float(attempt.amount_npr),
        "amount_usd": attempt.amount_usd_cents / 100,
        "currency": CURRENCY_CODE,
    }


def record_paid_checkout(checkout, db: Session) -> None:
    metadata = object_value(checkout, "metadata", {}) or {}
    attempt_id = object_value(metadata, "payment_attempt_id")
    if not attempt_id:
        return

    attempt = db.scalar(
        select(PaymentAttempt)
        .where(PaymentAttempt.id == attempt_id)
        .with_for_update()
    )
    if attempt is None or attempt.status == "succeeded":
        return

    if (
        attempt.status != "pending"
        or object_value(checkout, "id") != attempt.stripe_session_id
        or object_value(checkout, "client_reference_id") != attempt.id
        or object_value(checkout, "payment_status") != "paid"
        or object_value(checkout, "mode") != "payment"
        or object_value(checkout, "currency") != STRIPE_CURRENCY
        or object_value(checkout, "amount_total") != attempt.amount_usd_cents
    ):
        logger.warning("Ignoring Stripe Checkout event that did not match a pending payment attempt.")
        return

    transaction = Transaction(
        user_id=attempt.user_id,
        kind=attempt.kind,
        amount=attempt.amount_npr,
        category=attempt.category,
        note=attempt.note,
        occurred_on=attempt.occurred_on,
    )
    db.add(transaction)
    db.flush()
    attempt.transaction_id = transaction.id
    attempt.status = "succeeded"
    db.commit()


@app.post("/api/payments/webhook")
async def stripe_webhook(request: Request, db: Annotated[Session, Depends(get_db)]):
    if not settings.stripe_webhook_secret:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Stripe webhook is not configured. Add STRIPE_WEBHOOK_SECRET to backend/.env.",
        )
    signature = request.headers.get("stripe-signature")
    if not signature:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Missing Stripe-Signature header.")
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(payload, signature, settings.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError) as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid Stripe webhook signature.") from error

    event_type = object_value(event, "type")
    checkout = object_value(object_value(event, "data", {}), "object", {})
    if event_type in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
        record_paid_checkout(checkout, db)
    elif event_type == "checkout.session.expired":
        session_id = object_value(checkout, "id")
        attempt = db.scalar(select(PaymentAttempt).where(PaymentAttempt.stripe_session_id == session_id))
        if attempt is not None and attempt.status == "pending":
            attempt.status = "expired"
            db.commit()
    elif event_type == "checkout.session.async_payment_failed":
        session_id = object_value(checkout, "id")
        attempt = db.scalar(select(PaymentAttempt).where(PaymentAttempt.stripe_session_id == session_id))
        if attempt is not None and attempt.status == "pending":
            attempt.status = "failed"
            db.commit()

    return {"received": True}


@app.post("/api/transactions", status_code=status.HTTP_201_CREATED)
def add_transaction(
    payload: TransactionInput,
    user: Annotated[User, Depends(require_user)],
    db: Annotated[Session, Depends(get_db)],
):
    item = Transaction(user_id=user.id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return transaction_dict(item)
