import { describe, expect, it } from 'vitest'
import { isGoogleMapsUrl } from './googleMaps'

describe('isGoogleMapsUrl', () => {
  it.each([
    'https://www.google.com/maps/place/Kampala',
    'https://google.co.ug/maps/search/estate',
    'https://maps.google.com/?q=Kampala',
    'https://maps.app.goo.gl/example',
    'https://goo.gl/maps/example',
    'HTTPS://MAPS.APP.GOO.GL/example',
  ])('accepts Google Maps link %s', url => {
    expect(isGoogleMapsUrl(url)).toBe(true)
  })

  it.each([
    'http://maps.google.com/',
    'https://google.com.evil.example/maps',
    'https://google.com/maps-malicious',
    'https://example.com/maps',
  ])('rejects non-Google Maps link %s', url => {
    expect(isGoogleMapsUrl(url)).toBe(false)
  })
})
