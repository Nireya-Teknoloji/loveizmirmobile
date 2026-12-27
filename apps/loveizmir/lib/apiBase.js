// Shared by Metro, the static build and the app. Only web can use a relative base.
function parseApiBase(value, release = false) {
  if (typeof value !== "string") return null;
  const base = value.trim().replace(/\/+$/, "").replace(/^https?:/i, s => s.toLowerCase());
  if (!base || !/^https?:\/\/[^/]/i.test(base) || /[\s\\?#@]/.test(base)) return null;
  try {
    const url = new URL(base);
    if (!url.hostname || (release && url.protocol !== "https:")) return null;
    return base;
  } catch {
    return null;
  }
}

function requireReleaseBase(value) {
  const base = parseApiBase(value, true);
  if (!base) {
    throw new Error("EXPO_PUBLIC_API_BASE_URL must be an absolute HTTPS base URL for native releases.");
  }
  return base;
}

module.exports = { parseApiBase, requireReleaseBase };
