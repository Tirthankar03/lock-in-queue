const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }

  return res.json();
}

export const api = {
  listEvents: () => request<import("../types").EventDto[]>("/events"),
  getEvent: (id: string) => request<import("../types").EventDto>(`/events/${id}`),
  joinQueue: (id: string, sessionId: string) =>
    request<import("../types").JoinQueueResponse>(`/events/${id}/queue/join`, {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    }),
  proceedBooking: (id: string, sessionId: string) =>
    request<{ success: boolean }>(`/events/${id}/booking/proceed`, {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    }),
};
