import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth } from "./firebase-admin.ts";
import { getOrCreateUser } from "../db/console.server.ts";

export interface VerifiedRequestUser {
  decoded: DecodedIdToken;
  uid: string;
  email: string;
  displayName: string | null;
}

export async function verifyConsoleRequest(request: Request): Promise<VerifiedRequestUser | null> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? `${decoded.uid}@unknown.local`).toLowerCase();
    const displayName = typeof decoded["name"] === "string" ? decoded["name"] : null;
    await getOrCreateUser(decoded.uid, email, displayName);
    return { decoded, uid: decoded.uid, email, displayName };
  } catch (error) {
    console.error("Failed to verify Firebase ID token:", error);
    return null;
  }
}

export function unauthorizedResponse() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export function forbiddenResponse() {
  return Response.json({ error: "Forbidden" }, { status: 403 });
}
