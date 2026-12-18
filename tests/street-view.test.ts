import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCoords, parseFrame, parseFrames, rankCandidates, haversineM } from '../src/lib/kartaview/frame'

const raw = (o: Record<string, unknown> = {}) => ({
  id: '616387694', sequenceId: '2103250', sequenceIndex: '446', lat: '-6.193936', lng: '106.849297',
  heading: '0', fieldOfView: '0', shotDate: '2020-04-07 10:42:08.000', status: 'active', visibility: 'public',
  fileurlProc: 'https://storage13.openstreetcam.org/files/photo/2020/4/7/proc/a.jpg', ...o,
})

test('parses a valid photo, keeps IDs as strings', () => {
  const f = parseFrame(raw())!
  assert.equal(f.id, '616387694'); assert.equal(f.index, 446); assert.equal(f.isPanorama, false)
})
test('rejects blank/invalid coords, missing image, foreign hosts, inactive', () => {
  assert.equal(parseFrame(raw({ lat: '' })), null)
  assert.equal(parseFrame(raw({ lng: 'abc' })), null)
  assert.equal(parseFrame(raw({ lat: '91' })), null)
  assert.equal(parseFrame(raw({ fileurlProc: undefined })), null)
  assert.equal(parseFrame(raw({ fileurlProc: 'https://evil.example/x.jpg' })), null)
  assert.equal(parseFrame(raw({ status: 'deleted' })), null)
})
test('dedupes by id and sorts numerically by sequenceIndex', () => {
  const l = parseFrames([raw({ id: '2', sequenceIndex: '10' }), raw({ id: '1', sequenceIndex: '9' }), raw({ id: '2', sequenceIndex: '10' })])
  assert.deepEqual(l.map(f => f.index), [9, 10])
})
test('panorama signal from fov 360', () => assert.equal(parseFrame(raw({ fieldOfView: '360' }))!.isPanorama, true))
test('ranks one candidate per sequence by distance', () => {
  const fs = parseFrames([raw({ id: '1', lat: '0.001' }), raw({ id: '2', lat: '0.0001' }), raw({ id: '3', sequenceId: '9', lat: '0.0005' })])
  const c = rankCandidates(fs, 0, 106.849297 - 106.849297 + 106.849297)
  assert.equal(c.length, 2)
  assert.ok(c[0].distanceM <= c[1].distanceM)
})
test('parseCoords validation', () => {
  assert.deepEqual(parseCoords('1', '2', null), { lat: 1, lng: 2, radius: 100 })
  assert.equal(parseCoords('', '2', null), null)
  assert.equal(parseCoords('91', '2', null), null)
  assert.equal(parseCoords('1', '181', null), null)
  assert.equal(parseCoords('1', '2', '501'), null)
  assert.equal(parseCoords('1', '2', '1.5'), null)
})
test('haversine ~111km per degree latitude', () => {
  assert.ok(Math.abs(haversineM(0, 0, 1, 0) - 111195) < 200)
})
