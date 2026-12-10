import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { findDistrictInBoundaries, type DistrictBoundaryCollection } from '../src/lib/districtLocation'

const boundaries = JSON.parse(readFileSync(resolve('public/uganda-districts-2020.geojson'), 'utf8')) as DistrictBoundaryCollection

assert.equal(findDistrictInBoundaries(boundaries, 0.3136, 32.5811), 'Kampala')
assert.equal(findDistrictInBoundaries(boundaries, -0.6072, 30.6545), 'Mbarara')
assert.equal(findDistrictInBoundaries(boundaries, 2.7747, 32.299), 'Gulu')
assert.equal(findDistrictInBoundaries(boundaries, 51.5072, -0.1276), null)
assert.equal(findDistrictInBoundaries(boundaries, Number.NaN, 32.5811), null)

console.log('All district location tests passed.')
