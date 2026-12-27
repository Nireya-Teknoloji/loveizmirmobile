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
    const flags = [data.success, data.accepted, data.ok];
    const queueFlags = [data.queued, request.queued];
    const status = String(request.status ?? data.status ?? "").toUpperCase();
    const failed = [data.status, data.state, request.status, request.state].some(
      value => typeof value === "string" &&
        ["FAILED", "REJECTED", "ERROR", "CANCELLED"].includes(value.toUpperCase()),
    );
    if (flags.includes(false) || data.error || request.error || failed) return "failed";
    // An immediate deletion may explicitly say it wasn't queued.
    if (data.deleted === true) {
      const pending = [data.state, request.state, status].some(
        value => typeof value === "string" &&
          ["QUEUED", "PENDING", "PROCESSING"].includes(value.toUpperCase()),
      );
      return queueFlags.includes(true) || pending ? "failed" : "deleted";
    }
    if (queueFlags.includes(false)) return "failed";
    if (nestedRequest && "state" in nestedRequest) {
      const { state } = nestedRequest;
      return typeof state === "string" &&
        ["QUEUED", "PROCESSING", "COMPLETED"].includes(state.toUpperCase())
        ? "accepted"
        : "failed";
    }
    return flags.includes(true) || queueFlags.includes(true) ||
      ["ACCEPTED", "PENDING", "QUEUED", "REQUESTED"].includes(status)
      ? "accepted"
      : "failed";
  } catch {
    return "failed";
  }
}
