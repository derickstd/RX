type Position = [number, number]
type Ring = Position[]
type PolygonCoordinates = Ring[]
type MultiPolygonCoordinates = PolygonCoordinates[]

type DistrictGeometry =
  | { type: 'Polygon'; coordinates: PolygonCoordinates }
  | { type: 'MultiPolygon'; coordinates: MultiPolygonCoordinates }

type DistrictFeature = {
  properties: { district: string }
  geometry: DistrictGeometry
}

export type DistrictBoundaryCollection = { features: DistrictFeature[] }

let boundariesPromise: Promise<DistrictBoundaryCollection> | null = null

function isPosition(value: unknown): value is Position {
  return Array.isArray(value) && value.length >= 2 &&
    typeof value[0] === 'number' && Number.isFinite(value[0]) &&
    typeof value[1] === 'number' && Number.isFinite(value[1])
}

function isRing(value: unknown): value is Ring {
  return Array.isArray(value) && value.length >= 4 && value.every(isPosition)
}

function isPolygonCoordinates(value: unknown): value is PolygonCoordinates {
  return Array.isArray(value) && value.length > 0 && value.every(isRing)
}

function isMultiPolygonCoordinates(value: unknown): value is MultiPolygonCoordinates {
  return Array.isArray(value) && value.length > 0 && value.every(isPolygonCoordinates)
}

function isDistrictBoundaryCollection(value: unknown): value is DistrictBoundaryCollection {
  if (!value || typeof value !== 'object' || !('features' in value) || !Array.isArray(value.features)) return false
  return value.features.every(feature => {
    if (!feature || typeof feature !== 'object' || !('properties' in feature) || !('geometry' in feature)) return false
    const properties = feature.properties
    const geometry = feature.geometry
    if (!properties || typeof properties !== 'object' || !('district' in properties) || typeof properties.district !== 'string') return false
    if (!geometry || typeof geometry !== 'object' || !('type' in geometry) || !('coordinates' in geometry)) return false
    if (geometry.type === 'Polygon') return isPolygonCoordinates(geometry.coordinates)
    if (geometry.type === 'MultiPolygon') return isMultiPolygonCoordinates(geometry.coordinates)
    return false
  })
}

function loadBoundaries() {
  if (!boundariesPromise) {
    boundariesPromise = fetch('/uganda-districts-2020.geojson')
      .then(async response => {
        if (!response.ok) throw new Error(`Could not load district boundaries (${response.status}).`)
        const data: unknown = await response.json()
        if (!isDistrictBoundaryCollection(data)) throw new Error('The local district boundary data is invalid.')
        return data
      })
      .catch(error => {
        boundariesPromise = null
        throw error
      })
  }
  return boundariesPromise
}

function ringContains(ring: Ring, longitude: number, latitude: number) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > latitude) !== (yj > latitude) && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function polygonContains(coordinates: PolygonCoordinates, longitude: number, latitude: number) {
  return ringContains(coordinates[0], longitude, latitude) &&
    !coordinates.slice(1).some(ring => ringContains(ring, longitude, latitude))
}

export function findDistrictInBoundaries({ features }: DistrictBoundaryCollection, latitude: number, longitude: number) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null
  }
  for (const feature of features) {
    const geometry = feature.geometry
    const matches = geometry.type === 'Polygon'
      ? polygonContains(geometry.coordinates, longitude, latitude)
      : geometry.coordinates.some(polygon => polygonContains(polygon, longitude, latitude))
    if (matches) return feature.properties.district
  }
  return null
}

export async function findUgandaDistrict(latitude: number, longitude: number) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null
  }
  return findDistrictInBoundaries(await loadBoundaries(), latitude, longitude)
}
