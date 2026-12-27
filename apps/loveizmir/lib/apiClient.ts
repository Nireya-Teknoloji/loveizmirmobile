import { setAuthTokenGetter, setBaseUrl } from "@workspace/api-client-react";
import { Platform } from "react-native";

import { parseApiBase } from "./apiBase";
import * as SecureStore from "./secureStorage";

const AUTH_TOKEN_KEY = "auth_session_token";
function resolveApiBase(): string | null {
  const explicitBase = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (explicitBase) return parseApiBase(explicitBase, !__DEV__ && Platform.OS !== "web");
  if (Platform.OS === "web") return "";
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return __DEV__ && domain ? parseApiBase("https://" + domain) : null;
}

const apiBase = resolveApiBase();
export const apiConfigured = apiBase !== null;
setBaseUrl(apiBase || null);

async function readSecureToken(): Promise<string | null> {
  return SecureStore.getItem(AUTH_TOKEN_KEY);
}

setAuthTokenGetter(apiConfigured ? readSecureToken : null);

export function getApiBase(): string {
  if (apiBase === null) throw new Error("Invalid EXPO_PUBLIC_API_BASE_URL");
  return apiBase;
}

export async function getAuthToken(): Promise<string | null> {
  return readSecureToken();
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = await getAuthToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${getApiBase()}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
}
