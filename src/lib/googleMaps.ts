const GOOGLE_MAPS_URL_PATTERN = /^https:\/\/(?:(?:www\.)?google\.[a-z]{2,}(?:\.[a-z]{2,})?\/maps(?:[/?#]|$)|maps\.google\.[a-z]{2,}(?:\.[a-z]{2,})?\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i

export function isGoogleMapsUrl(value: string) {
  return GOOGLE_MAPS_URL_PATTERN.test(value.trim())
}
