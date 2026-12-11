import type {
  Coordinates,
  MagmaClient,
} from './contracts'

import {
  ApiTransportError,
  getEnvelope,
} from './transport'

import {
  isCoordinates,
  isHazardContext,
  isOfficialReport,
  isVolcanoList,
} from './validators'

export const magmaClient: MagmaClient = {
  async location(coords: Coordinates) {
    if (!isCoordinates(coords)) {
      throw new RangeError(
        'Koordinat tidak valid.',
      )
    }

    const requested = {
      lat: coords.lat,
      lng: coords.lng,
    }

    const query = new URLSearchParams({
      lat: String(requested.lat),
      lng: String(requested.lng),
    })

    const result = await getEnvelope(
      `/api/hazards/location?${query}`,
      isHazardContext,
    )

    if (
      result.status !== 'unavailable' &&
      (
        result.data.location.lat !== requested.lat ||
        result.data.location.lng !== requested.lng
      )
    ) {
      throw new ApiTransportError(
        'INVALID_RESPONSE',
        'Lokasi respons tidak sesuai permintaan.',
      )
    }

    return result
  },

  async volcanoes() {
    return getEnvelope(
      '/api/volcanoes',
      isVolcanoList,
    )
  },

  async activity(code: string) {
    if (
      typeof code !== 'string' ||
      !code.trim() ||
      code !== code.trim() ||
      code === '.' ||
      code === '..' ||
      code.includes('/') ||
      code.includes('\\') ||
      Array.from(code).some((character) => {
        const value = character.charCodeAt(0)
        return value <= 31 || value === 127
      })
    ) {
      throw new TypeError(
        'Kode gunung api tidak valid.',
      )
    }

    const result = await getEnvelope(
      `/api/volcanoes/${encodeURIComponent(code)}/activity`,
      isOfficialReport,
    )

    if (
      result.status !== 'unavailable' &&
      result.data.volcanoCode !== code
    ) {
      throw new ApiTransportError(
        'INVALID_RESPONSE',
        'Kode gunung api tidak sesuai permintaan.',
      )
    }

    return result
  },
}
