export const rentalKeys = ["boat", "car", "stay"] as const;
export type Rental = (typeof rentalKeys)[number];
export type Segment = "marketplace" | Rental | "medical" | "estate" | "list";

export function selectSegment(
  requested: string | undefined,
  visible: Segment[],
): Segment {
  return visible.find((key) => key === requested) ?? visible[0] ?? "list";
}

export function publisherKey(listing: {
  publisherId?: string;
  provider?: string;
}) {
  if (typeof listing.publisherId === "string" && listing.publisherId.trim())
    return "id:" + listing.publisherId.trim();
  if (typeof listing.provider !== "string") return "";
  const name = listing.provider.trim().toLocaleLowerCase("tr-TR");
  return name ? "name:" + name : "";
}

export function visibleListings<
  T extends { publisherId?: string; provider?: string },
>(items: T[], blocked?: string[]) {
  if (!blocked) return [];
  return items.filter((item) => {
    const publisher = publisherKey(item);
    return publisher && !blocked.includes(publisher);
  });
}

export function canRequest(cta?: {
  enabled: boolean;
  status: string;
  reservationMode: string;
  externalUrl: string | null;
  whatsappTarget: string | null;
}) {
  if (cta?.enabled !== true || cta.status !== "AVAILABLE") return false;
  if (
    cta.reservationMode === "EXTERNAL_BOOKING" ||
    cta.reservationMode === "WHATSAPP_ASSISTED"
  ) {
    return !!(
      cta.externalUrl?.match(/^https?:\/\/[^/\s]+/i) ||
      cta.whatsappTarget?.replace(/\D/g, "")
    );
  }
  return true;
}

// NewsCard guarantees a publisher name, but not an ID. Use the same name
// in the directory and on sponsored cards, separate from rental providers.
export function newsPublisherKey(item: {
  publisherName?: string;
  publicationName?: string;
  sourceName?: string;
  sourceUrl?: string;
  publisherId?: string;
}) {
  const provider = item.publisherName || item.publicationName || item.sourceName;
  const key = publisherKey({ provider }) || publisherKey({ publisherId: item.publisherId });
  if (key) return "news:" + key;
  try {
    return item.sourceUrl ? "news:host:" + new URL(item.sourceUrl).hostname : "";
  } catch {
    return "";
  }
}
