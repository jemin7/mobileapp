import * as Location from "expo-location";
import NetInfo from "@react-native-community/netinfo";

const DEFAULT_REVERSE_GEOCODE_TIMEOUT_MS = 7_000;
const MAX_CACHE_ENTRIES = 50;

const addressCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | undefined>>();

function toCoordinateCacheKey(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

function setCachedAddress(key: string, address: string): void {
  if (addressCache.size >= MAX_CACHE_ENTRIES && !addressCache.has(key)) {
    const oldestKey = addressCache.keys().next().value;
    if (oldestKey !== undefined) {
      addressCache.delete(oldestKey);
    }
  }
  addressCache.set(key, address);
}

function formatPlacemark(place: Location.LocationGeocodedAddress | undefined): string | undefined {
  if (!place) return undefined;

  const street = [place.streetNumber, place.street]
    .filter(Boolean)
    .join(" ");

  const parts = [
    place.name,
    street,
    place.district,
    place.city,
    place.subregion,
    place.region,
    place.postalCode,
    place.country,
  ]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));

  return [...new Set(parts)].join(", ") || undefined;
}

async function runReverseGeocodeWithTimeout(
  latitude: number,
  longitude: number,
  timeoutMs: number,
): Promise<string | undefined> {
  const network = await NetInfo.fetch();
  if (!network.isConnected || network.isInternetReachable === false) {
    return undefined;
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    const placemarks = await Promise.race([
      Location.reverseGeocodeAsync({ latitude, longitude }),
      new Promise<Location.LocationGeocodedAddress[]>((resolve) => {
        timeoutId = setTimeout(() => resolve([]), timeoutMs);
      }),
    ]);

    return formatPlacemark(placemarks[0]);
  } catch (error) {
    console.warn(
      "[HRMS_LOCATION_DIAG] Device reverse geocoding failed; backend will try.",
      error,
    );
    return undefined;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export function resolveAddressFromCoordinates(
  latitude: number,
  longitude: number,
  timeoutMs = DEFAULT_REVERSE_GEOCODE_TIMEOUT_MS,
): Promise<string | undefined> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return Promise.resolve(undefined);
  }

  const key = toCoordinateCacheKey(latitude, longitude);
  const cached = addressCache.get(key);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing;
  }

  const request = runReverseGeocodeWithTimeout(latitude, longitude, timeoutMs)
    .then((address) => {
      if (address) {
        setCachedAddress(key, address);
      }
      return address;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === request) {
        inFlightRequests.delete(key);
      }
    });

  inFlightRequests.set(key, request);
  return request;
}
