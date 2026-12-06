import { CURRENCY_CODE } from "@/lib/currency";

export type User = { id: number; name: string; email: string };
export type Transaction = {
  id: number;
  kind: "expense" | "deposit";
  amount: number;
  currency: typeof CURRENCY_CODE;
  category: string;
  note: string;
  occurred_on: string;
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL
    || (typeof window === "undefined"
      ? "http://127.0.0.1:8001"
      : `${window.location.protocol}//${window.location.hostname}:8001`);
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(body?.detail ?? `Request failed (${response.status})`, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
