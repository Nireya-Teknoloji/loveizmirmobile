type QueueResult = "accepted" | "failed" | "deleted";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Both account operations return MemberEnvelope. A resolved promise alone
// does not confirm that the server accepted the request.
export async function submitAccountRequest(
  submit: () => Promise<unknown>,
): Promise<QueueResult> {
  try {
    const response = await submit();
    if (
      !isRecord(response) ||
      response.error !== null ||
      !isRecord(response.meta) ||
      !isRecord(response.data)
    )
      return "failed";
    const data = response.data;
    const nestedRequest = isRecord(data.request) ? data.request : undefined;
    const request = nestedRequest ?? data;
    const flags = [
      data.success,
      data.queued,
      data.accepted,
      data.ok,
      request.queued,
    ];
    const status = String(request.status ?? data.status ?? "").toUpperCase();
    if (
      flags.includes(false) ||
      data.error ||
      request.error ||
      ["FAILED", "REJECTED", "ERROR", "CANCELLED"].includes(status)
    ) {
      return "failed";
    }
    // Sunucu hesabı beklemeden sildi (POST /me/delete-account, onay metniyle).
    if (data.deleted === true) return "deleted";
    if (nestedRequest && "state" in nestedRequest) {
      const { state } = nestedRequest;
      return typeof state === "string" &&
        ["QUEUED", "PROCESSING", "COMPLETED"].includes(state.toUpperCase())
        ? "accepted"
        : "failed";
    }
    return flags.includes(true) ||
      ["ACCEPTED", "PENDING", "QUEUED", "REQUESTED"].includes(status)
      ? "accepted"
      : "failed";
  } catch {
    return "failed";
  }
}
