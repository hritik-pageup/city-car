# KartaView Street View integration

**Target** — Add street imagery to an existing Next.js App Router application using TypeScript. Reuse the current map, search, styling and authentication where available. The examples assume a server-capable deployment. For a static export, move the two read endpoints to an existing Laravel or NestJS backend.

**First milestone** — Select a location, display the closest suitable public photo, then move along the same route while the map follows. Enable 360° viewing only for compatible panoramic assets. A standard photograph supports zoom and frame navigation but cannot show what was behind the camera.

This is an implementation plan with starter snippets. Repository paths are proposed. Live imagery coverage, response samples and browser compatibility still need testing in the target project.

## 1. Check coverage before building the UI

Run these public requests in Postman or a terminal. The first uses an example point in Jabalpur. The second uses coordinates from KartaView's documentation for comparison.

```bash
curl -fsS 'https://api.kartaview.org/2.0/photo/?lat=23.1815&lng=79.9864&radius=100&join=sequence'
curl -fsS 'https://api.kartaview.org/2.0/photo/?lat=-6.193932715082624&lng=106.84937065233879&radius=100&join=sequence'
```

1. Check HTTP status and the API's own status. Inspect `result.data`, the pagination metadata and one photo. Save a small sanitized fixture for tests.
2. Take a returned sequence ID and run the sequence request in section 3. Open a public processed image and check whether it depicts the correct road. Confirm that browser image loading works on the deployed origin.
3. Repeat at the actual entrances or roads your project needs. Record distance, capture date, usable frame count and whether panoramas exist. A city-centre hit says little about another road.
4. For an empty successful search, offer a wider search up to 500 m. Show the distance and let the user choose. Never silently replace the requested address with an unrelated nearby street.
5. If coverage is poor, show the feature only at verified locations. Keep an option to add a separate source of owned imagery later.

**Decision** — Proceed with sequence navigation where adjacent frames exist. Offer a single photo when only one is usable. If 360° is mandatory, validate a real panorama from each required location before committing to that experience.

## 2. Fit the feature into the project

Install only missing dependencies with the project's package manager.

```bash
npm install maplibre-gl pannellum
```

Use MapLibre only if a map is missing. Import its CSS once in the app layout. Load Pannellum's browser bundle and stylesheet only when needed. For example, serve the installed distribution's JS and CSS together under a versioned local public path, preserving licence notices. Avoid loading a second copy on reopen.

| Proposed file | Responsibility |
|---|---|
| `app/api/street-view/nearby/route.ts` | Validate coordinates and return ranked candidates |
| `app/api/street-view/sequence/[id]/route.ts` | Return normalized, ordered frames and paging information |
| `lib/kartaview/server.ts` | Fixed upstream host, timeouts, quota handling and response validation |
| `lib/kartaview/frame.ts` | Shared types, distance calculation and field conversion |
| `components/street-view/StreetViewPanel.tsx` | Client-side controls, state and keyboard handling |
| `components/street-view/Panorama.tsx` | Browser-only panorama initialization and teardown |
| `components/street-view/StreetMap.tsx` | Optional map, coverage layer, active marker and direction |
| `tests/street-view/` | Sanitized fixtures, adapter tests and browser tests |

Use the existing location page as the entry point. Add a **Street View** button beside the map. Pass the selected coordinates into the panel. Keep the original page mounted so closing the panel restores its state. No new database is needed for this read-only scope.

## 3. API contracts

Use `https://api.kartaview.org/2.0/` as the fixed upstream base. The left column describes routes to implement in your app.

| App request | KartaView request |
|---|---|
| `GET /api/street-view/nearby?lat=23.1815&lng=79.9864&radius=100` | `GET photo/?lat=23.1815&lng=79.9864&radius=100&join=sequence` |
| `GET /api/street-view/sequence/6187609?page=1` | `GET photo/?sequenceId=6187609&page=1&itemsPerPage=50` |

The sequence ID is a documentation example. Always use the selected photo's real sequence ID. Other documented options include `sequence/{id}` for metadata and `sequence/{id}/photos` for the photo list. Prefer the paged photo query for long journeys. The documented maximum is 150 items per page.

### Shared application model

```ts
export type Frame = {
  id: string
  sequenceId: string
  index: number
  lat: number
  lng: number
  heading: number | null
  capturedAt: string | null
  imageUrl: string
  fieldOfView: number | null
  credit: string
  sourceUrl: string
}

export type Nearby = { candidates: (Frame & { distanceM: number })[] }
export type RoutePage = { frames: Frame[], page: number, hasMore: boolean }
```

Keep provider-specific parsing in the server adapter. Preserve IDs as strings. Convert numeric strings explicitly, rejecting missing, blank or non-finite coordinates and indices. Map `sequenceIndex` to `index`. Use public processed imagery such as `fileurlProc` after verifying its availability. If the nearby result lacks the processed URL, hydrate it from the sequence or photo details. Skip unavailable or unprocessed assets. Preserve source credit and capture time. A missing heading should hide the direction arrow.

### Starter server helper

```ts
import 'server-only'

export async function getPhotos(params: Record<string, string>) {
  const url = new URL('https://api.kartaview.org/2.0/photo/')
  url.search = new URLSearchParams(params).toString()
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  })
  if (response.status === 429) {
    throw new Error('KARTA_RATE_LIMIT')
  }
  if (!response.ok) throw new Error('KARTA_UPSTREAM')
  const payload: unknown = await response.json()
  return payload
}
```

Call this helper with a new object containing only validated parameters. Add schema checks against the fixtures before returning data to the browser. Map a malformed payload to HTTP 502. Return an empty array only for a confirmed successful empty search.

- Require nonempty latitude from −90 to 90 and longitude from −180 to 180. Accept an integer radius of 1–500 m, default 100. Restrict sequence IDs to digits and pages to positive integers.
- Compute distances in metres using the Haversine formula. Sort by distance and offer alternate routes at junctions. MapLibre uses `[lng, lat]` while the API uses named parameters.
- Keep public access anonymous initially. If authorized access is added, store credentials server-side and follow the authentication docs. Never forward arbitrary client headers or accept a user-supplied upstream URL.

## 4. Implement the viewer

### Map and selection

1. Use the existing map style or configure a licensed tile provider. For optional coverage lines, follow the [coverage documentation](https://kartaview.org/doc/explore-imagery) and verify the current tile format and access terms. Keep click-to-search working if the overlay fails.
2. Trigger a nearby search on an explicit click or place selection. Cancel the prior request and ignore late results using a request ID. Avoid requests on every map movement.
3. Display the requested pin separately from the actual camera position. Show capture date, distance and available contributor credit.
4. Open the chosen frame immediately. Fetch its route in the background. Find the selected photo by ID so the viewer starts where the user clicked.

### Navigation and playback

- Deduplicate by photo ID and sort numerically by `sequenceIndex`. Never use the index as an array offset. Missing photos can create gaps.
- Verify the provider's ordering across page boundaries before enabling continuous playback. For a distant starting frame, use a verified ordered page lookup or a bounded scan. If the selected frame is missing, keep it visible and offer a retry. Avoid downloading the entire journey.
- Use Previous and Next buttons and arrow keys while the panel has focus. Preload the adjacent processed images. Update the map marker after each successful image load. Keep the previous frame visible during a failed load.
- At a page boundary, fetch the adjacent page once. At the final frame stop playback. Changing roads requires an explicit route choice.
- Optional autoplay advances after the next image decodes. Pause on interaction, tab hiding, errors or close. Respect reduced-motion settings.

### Flat photo or panorama

Start with an ordinary image viewer using contain-fit, zoom and reset. Use field of view 360 as a candidate signal. Verify that the processed file is a full equirectangular panorama with compatible projection and texture access. A 2:1 aspect ratio alone is insufficient.

```ts
// Run inside a client effect after loading the Pannellum browser bundle.
// Supply pannellum, container and frame from the component.
const viewer = pannellum.viewer(container, {
  type: 'equirectangular',
  panorama: frame.imageUrl,
  autoLoad: true,
  showControls: true,
})
return () => viewer.destroy()
```

Test cross-origin access from staging. WebGL can fail even when a normal image displays. On a viewer error, destroy the instance and provide a flat preview with an explanatory message. Do not expose an unrestricted image proxy.

On mobile, use a full-height sheet with touch controls and a collapsible mini-map. Keep attribution visible in fullscreen. Support Escape, labelled buttons, focus restoration and a visible close control.

## 5. Reliability and release checks

| Condition | Expected result |
|---|---|
| Valid search with no photos | Show “No street photos found nearby” and offer a wider search |
| Invalid coordinates | Return 400 without calling KartaView |
| Timeout or provider error | Show retry and preserve the last frame |
| Quota exceeded | Return 429, honor Retry-After when supplied and pause automatic requests |
| Missing asset | Skip the broken frame or offer another sequence |
| Rapid map clicks | Only the latest selection updates the viewer |
| Unsupported panorama | Display flat imagery with rotation disabled |

The [API FAQ](https://kartaview.org/doc/faq) lists 100 anonymous and 1,000 authenticated requests per hour. Confirm the applicable quota and counting method before release. With two uncached metadata requests per opening, 50 openings could consume 100 requests before pagination. Coalesce duplicate requests, rate-limit the app endpoints and reuse already loaded pages. Add shared caching only where permitted. Avoid logging precise search coordinates or tokens.

Display contributor and KartaView credit, a source link, the [CC BY-SA 4.0 licence](https://creativecommons.org/licenses/by-sa/4.0/) and any changes to imagery. Apply ShareAlike to distributed adaptations where required. Keep map-provider attribution separate. Review [KartaView terms](https://kartaview.org/terms) before production use or bulk storage.

## 6. Delivery checklist

- [ ] Verify target roads, a known covered location and an empty result. Save test fixtures.
- [ ] Implement and test both server endpoints, including quota and invalid-payload handling.
- [ ] Connect the existing location page to the flat viewer and synchronize the map pin.
- [ ] Test a middle-of-route start, duplicate IDs, gaps, page transitions and route ends.
- [ ] Verify one genuine panorama and one ordinary image in desktop and mobile browsers.
- [ ] Confirm close and reopen release map listeners, timers, WebGL resources and requests.
- [ ] Run the project's lint, type-check, test and production build commands.
- [ ] Release behind a feature flag. Monitor empty results, latency, broken images and 429s before expanding coverage.

## Developer references

- [KartaView photo parameters](https://kartaview.org/doc/photos) and [sequence pagination](https://kartaview.org/doc/sequences)
- [Authentication](https://kartaview.org/doc/authentication) and [open panoramic datasets](https://kartaview.org/landing/open-imagery)
- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) and [Pannellum configuration](https://pannellum.org/documentation/reference/)
