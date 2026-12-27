import React, { createContext, useContext } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useListings, type Listing } from "@/contexts/ListingsContext";
import { usePlaces } from "@/hooks/usePlaces";
import { apiFetch } from "@/lib/apiClient";
import { useAuth } from "@/lib/auth";
import {
  publisherKey,
  rentalKeys,
  visibleListings,
} from "@/lib/serviceAvailability";

const endpoint = "/api/listings/moderation";

export function useModeration() {
  const { user, isLoading } = useAuth();
  const client = useQueryClient();
  const queryKey = [endpoint, user?.id];
  const moderation = useQuery({
    queryKey,
    enabled: !!user,
    retry: false,
    queryFn: async (): Promise<string[]> => {
      const response = await apiFetch(endpoint);
      if (!response.ok) throw new Error();
      const { blocked } = await response.json();
      if (
        !Array.isArray(blocked) ||
        !blocked.every((v) => typeof v === "string")
      )
        throw new Error();
      return blocked;
    },
  });
  // Only a confirmed guest can browse without a member's block list.
  const blocked = !user && !isLoading ? [] : moderation.data;
  const retryModeration = user && moderation.isError && !moderation.isFetching
    ? () => void moderation.refetch()
    : undefined;

  async function record(listingId: string, publisher: string, action: "report" | "block") {
    if (!user || !publisher || !listingId) throw new Error();
    const response = await apiFetch(endpoint, {
      method: "POST",
      body: JSON.stringify({ action, publisher, listingId }),
    });
    if (!response.ok || (await response.json()).accepted !== true)
      throw new Error();
    if (action === "block") {
      await client.cancelQueries({ queryKey });
      client.setQueryData<string[]>(queryKey, (old = []) => [
        ...old,
        publisher,
      ]);
    }
  }

  return { blocked, retryModeration, record };
}

function useCatalog() {
  const { blocked, retryModeration, record } = useModeration();
  const moderate = (listing: Listing, action: "report" | "block") =>
    record(listing.id, publisherKey(listing), action);
  const places = {
    boat: usePlaces("boat"),
    car: usePlaces("car"),
    stay: usePlaces("hotel"),
  };
  const listings = {
    boat: useListings("boat"),
    car: useListings("car"),
    stay: useListings("stay"),
  };
  const items = (key: keyof typeof listings) =>
    visibleListings(listings[key].items, blocked);
  const visible = rentalKeys.filter(
    (key) => places[key].items.length || items(key).length,
  );
  // Categories without places or listings have no tab for an inline retry.
  const hiddenListingFailures = rentalKeys
    .filter((key) => !visible.includes(key) && listings[key].error)
    .map((key) => ({ key, refresh: listings[key].refresh }));
  const placeFailures = rentalKeys
    .filter((key) => !places[key].items.length && places[key].error)
    .map((key) => ({ key, refresh: places[key].refresh }));

  return { places, visible, items, moderate, hiddenListingFailures, placeFailures, retryModeration };
}

const Catalog = createContext<ReturnType<typeof useCatalog> | null>(null);

export function ServiceCatalogProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const value = useCatalog();
  return <Catalog.Provider value={value}>{children}</Catalog.Provider>;
}

export function useServiceCatalog() {
  const catalog = useContext(Catalog);
  if (!catalog) throw new Error("Missing ServiceCatalogProvider");
  return catalog;
}
