# Respond to User Interactions with Markers on a Map

Make markers interactive and accessible by enabling click event handling, adding
descriptive text for screen readers, and adjusting marker scale to support
mouse, touch, and keyboard navigation.

## Prerequisites

-   **Add a marker to a map**: You must have an initialized map with a valid
    `mapId` and basic `AdvancedMarkerElement` setup.

--------------------------------------------------------------------------------

## Core Concepts & Accessibility Best Practices

When a marker is configured to be clickable (or draggable), it automatically
responds to both mouse/touch input and keyboard navigation:

1.  **Keyboard Navigation**:
    -   Press `Tab` to focus on the first marker on the map.
    -   If multiple markers exist, use the **Arrow keys** to cycle focus between
        markers.
    -   Press `Enter` or `Space` to trigger the click event (e.g., opening an
        `InfoWindow`). When an associated `InfoWindow` closes, focus
        automatically returns to the marker.
    -   Press `Tab` again to move focus to the remaining map controls.
2.  **Screen Readers & Tooltips**:
    -   Specify descriptive text in the `title` option on
        `AdvancedMarkerElement`. This text is read by screen readers and
        displays as a tooltip on mouse hover.
3.  **Target Size (WCAG Compliance)**:
    -   Default markers meet the
        [WCAG AA minimum size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
        standard.
    -   To comply with the stricter
        [WCAG AAA target size](https://www.w3.org/WAI/WCAG21/Understanding/target-size.html)
        standard and reduce precision requirements on touchscreen devices,
        increase the marker scale (e.g., `scale: 1.5` on `PinElement`).

--------------------------------------------------------------------------------

## Step-by-Step Implementation

### 1. Enable Click Interactivity

To make an `AdvancedMarkerElement` interactive and focusable, set its
`gmpClickable` property to `true`.

```javascript
const pin = new PinElement({
    glyphText: '1',
    scale: 1.5, // Increase scale for better touch/click accessibility
});

const marker = new AdvancedMarkerElement({
    position: { lat: 34.8791806, lng: -111.8265049 },
    title: '1. Boynton Pass', // Accessible text for screen readers
    gmpClickable: true,       // Enables click and keyboard focus
});

marker.append(pin);
mapElement.append(marker);
```

### 2. Listen for Click Events (`gmp-click`)

Attach a `gmp-click` event listener to the marker using `addEventListener`. A
common pattern is sharing a single `InfoWindow` instance across multiple
markers.

```javascript
const infoWindow = new InfoWindow();

const clickListener = () => {
    infoWindow.close();
    infoWindow.setContent(marker.title);
    infoWindow.open(marker.map, marker);
};

marker.addEventListener('gmp-click', clickListener);
```

### 3. Remove Click Interactivity (Cleanup)

To make a marker unclickable again, either remove the `gmp-click` event listener
or set `gmpClickable` to `false`:

```javascript
// Option 1: Remove the event listener
marker.removeEventListener('gmp-click', clickListener);

// Option 2: Disable clickable behavior on the marker element
marker.gmpClickable = false;
```

--------------------------------------------------------------------------------

## Complete Examples

### Pattern A: Using the `<gmp-map>` Web Component (Recommended)

This example displays five accessible, clickable markers at `1.5x` scale that
open a shared `InfoWindow` when clicked or activated via the keyboard.

#### HTML

```html
<!DOCTYPE html>
<html>
    <head>
        <title>Advanced Marker Accessibility</title>
        <style>
            #map, gmp-map {
                height: 100%;
            }
            html, body {
                height: 100%;
                margin: 0;
                padding: 0;
            }
        </style>
        <script type="module" src="./index.js"></script>
        <script>
            (g=>{var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b.maps||(b.maps={}),r=new Set,e=new URLSearchParams,u=()=>h||(h=new Promise(async(f,n)=>{await (a=m.createElement("script"));e.set("libraries",[...r]+"");for(k in g)e.set(k.replace(/[A-Z]/g,t=>"_"+t[0].toLowerCase()),g[k]);e.set("callback",c+".maps."+q);a.src=`https://maps.${c}apis.com/maps/api/js?`+e;d[q]=f;a.onerror=()=>h=n(Error(p+" could not load."));a.nonce=m.querySelector("script[nonce]")?.nonce||"";m.head.append(a)}));d[l]?console.warn(p+" only loads once. Ignoring:",g):d[l]=(f,...n)=>r.add(f)&&u().then(()=>d[l](f,...n))})({
                key: "GOOGLE_MAPS_API_KEY"
            });
        </script>
    </head>
    <body>
        <gmp-map
            zoom="12"
            center="34.84555,-111.8035"
            map-id="4504f8b37365c3d0"
            internal-usage-attribution-ids="gmp_git_agentskills_v1">
        </gmp-map>
    </body>
</html>
```

#### JavaScript / TypeScript (`index.js`)

```javascript
const mapElement = document.querySelector('gmp-map');

async function init() {
    // Request needed libraries.
    const [{ InfoWindow }, { AdvancedMarkerElement, PinElement }] =
        await Promise.all([
            google.maps.importLibrary('maps'),
            google.maps.importLibrary('marker'),
        ]);

    // Set LatLng and title text for the markers. The first marker (Boynton Pass)
    // receives the initial focus when tab is pressed. Use arrow keys to move
    // between markers; press tab again to cycle through the map controls.
    const tourStops = [
        {
            position: { lat: 34.8791806, lng: -111.8265049 },
            title: 'Boynton Pass',
        },
        {
            position: { lat: 34.8559195, lng: -111.7988186 },
            title: 'Airport Mesa',
        },
        {
            position: { lat: 34.832149, lng: -111.7695277 },
            title: 'Chapel of the Holy Cross',
        },
        {
            position: { lat: 34.823736, lng: -111.8001857 },
            title: 'Red Rock Crossing',
        },
        {
            position: { lat: 34.800326, lng: -111.7665047 },
            title: 'Bell Rock',
        },
    ];

    // Create an info window to share between markers.
    const infoWindow = new InfoWindow();

    // Create the markers.
    tourStops.forEach(({ position, title }, i) => {
        const pin = new PinElement({
            glyphText: `${i + 1}`,
            scale: 1.5,
        });
        const marker = new AdvancedMarkerElement({
            position,
            title: `${i + 1}. ${title}`,
            gmpClickable: true,
        });
        marker.append(pin);
        mapElement.append(marker);

        // Add a click listener for each marker, and set up the info window.
        marker.addEventListener('gmp-click', () => {
            infoWindow.close();
            infoWindow.setContent(marker.title);
            infoWindow.open(marker.map, marker);
        });
    });
}

void init();
```

--------------------------------------------------------------------------------

### Pattern B: Programmatic `google.maps.Map` Instantiation

If you instantiate your map programmatically on a `<div>` element rather than
using `<gmp-map>`, pass `map` and `content: pin.element` directly to
`AdvancedMarkerElement`:

Source:
[samples/advanced-markers-accessibility/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/advanced-markers-accessibility/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
async function initMap() {
    // Request needed libraries.
    const { Map, InfoWindow } = await google.maps.importLibrary("maps") as google.maps.MapsLibrary;
    const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary("marker") as google.maps.MarkerLibrary;

    const map = new Map(document.getElementById("map") as HTMLElement, {
        zoom: 12,
        center: { lat: 34.84555, lng: -111.8035 },
        mapId: '4504f8b37365c3d0',
        internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
    });

    const tourStops = [
        { position: { lat: 34.8791806, lng: -111.8265049 }, title: "Boynton Pass" },
        { position: { lat: 34.8559195, lng: -111.7988186 }, title: "Airport Mesa" },
        { position: { lat: 34.832149, lng: -111.7695277 }, title: "Chapel of the Holy Cross" },
        { position: { lat: 34.823736, lng: -111.8001857 }, title: "Red Rock Crossing" },
        { position: { lat: 34.800326, lng: -111.7665047 }, title: "Bell Rock" },
    ];

    const infoWindow = new InfoWindow();

    tourStops.forEach(({ position, title }, i) => {
        const pin = new PinElement({
            glyphText: `${i + 1}`,
            scale: 1.5,
        });

        const marker = new AdvancedMarkerElement({
            position,
            map,
            title: `${i + 1}. ${title}`,
            content: pin.element,
            gmpClickable: true,
        });

        marker.addEventListener('gmp-click', () => {
            infoWindow.close();
            infoWindow.setContent(marker.title);
            infoWindow.open(marker.map, marker);
        });
    });
}

initMap();
```

--------------------------------------------------------------------------------

## Additional Interaction Patterns

### Toggling Custom HTML Marker State on Click

When using custom HTML elements as marker content, you can respond to clicks by
toggling CSS classes and adjusting `zIndex` to bring the active marker to the
front:

Source:
[samples/advanced-markers-html/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/advanced-markers-html/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
const marker = new AdvancedMarkerElement({
    map,
    content: customHtmlElement,
    position: { lat: 37.500241, lng: -122.285284 },
    title: 'Property listing',
    gmpClickable: true,
});

marker.addEventListener('gmp-click', () => {
    const content = marker.content as HTMLElement;
    if (content.classList.contains('highlight')) {
        content.classList.remove('highlight');
        marker.zIndex = null;
    } else {
        content.classList.add('highlight');
        marker.zIndex = 1;
    }
});
```

### Responding to Drag Interactions (`gmpDraggable`)

To allow users to reposition a marker and respond when it is dropped, set
`gmpDraggable: true` and listen for the `dragend` event:

Source:
[samples/advanced-markers-draggable/index.ts](https://github.com/googlemaps/js-samples/blob/HEAD/samples/advanced-markers-draggable/index.ts?utm_campaign=gmp_git_agentskills_v1)

```typescript
const draggableMarker = new AdvancedMarkerElement({
    map,
    position: { lat: 37.390949, lng: -122.025039 },
    gmpDraggable: true,
    title: "This marker is draggable.",
});

draggableMarker.addListener('dragend', () => {
    const position = draggableMarker.position as google.maps.LatLngLiteral;
    infoWindow.close();
    infoWindow.setContent(`Pin dropped at: ${position.lat}, ${position.lng}`);
    infoWindow.open(draggableMarker.map, draggableMarker);
});
```
