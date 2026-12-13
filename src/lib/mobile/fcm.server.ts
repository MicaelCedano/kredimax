import "server-only";
import { createSign } from "node:crypto";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const parsed = JSON.parse(text) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return { project_id: parsed.project_id, client_email: parsed.client_email, private_key: parsed.private_key.replace(/\\n/g, "\n") };
  } catch { return null; }
}

export function isPushConfigured() { return readServiceAccount() !== null; }

let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key).toString("base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
  });
  if (!response.ok) throw new Error(`FCM_AUTH_${response.status}`);
  const body = await response.json() as { access_token: string; expires_in: number };
  cached = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

export type PushMessage = { title: string; body: string; data?: Record<string, string> };

/** Envía a cada token. Devuelve los tokens que FCM dice que ya no existen para que se borren. */
export async function sendPush(tokens: string[], message: PushMessage): Promise<{ sent: number; invalidTokens: string[] }> {
  const account = readServiceAccount();
  if (!account || tokens.length === 0) return { sent: 0, invalidTokens: [] };
  const bearer = await accessToken(account);
  const invalidTokens: string[] = [];
  let sent = 0;
  await Promise.all(tokens.map(async (token) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: {
        token,
        notification: { title: message.title, body: message.body },
        data: message.data ?? {},
        android: { priority: "HIGH", notification: { channel_id: "solicitudes", sound: "default" } },
      } }),
    });
    if (response.ok) { sent += 1; return; }
    const text = await response.text();
    if (response.status === 404 || text.includes("UNREGISTERED") || text.includes("INVALID_ARGUMENT")) invalidTokens.push(token);
  }));
  return { sent, invalidTokens };
}
