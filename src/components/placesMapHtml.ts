import type { Region } from 'react-native-maps';
import type { MapPin } from './mapPins';

// The colors a pill needs, from useChronicleColors().
interface PillColors {
  surface: string;
  border: string;
  textPrimary: string;
  accent: string;
  textOnAccent: string;
}

// Place names come from setlist.fm. They go into HTML inside a <script>, so escape them for HTML,
// and pass each pill to JavaScript as JSON with `<` escaped: a name holding `</script>` or
// `<img onerror=...>` must stay text.
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toScriptString(text: string): string {
  return JSON.stringify(text)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const STILL_OPTIONS =
  'zoomControl:false,dragging:false,touchZoom:false,doubleClickZoom:false,scrollWheelZoom:false,boxZoom:false,keyboard:false';

// The Android map: Leaflet in a WebView, with the same pills as the iOS map. With `fit`, the
// map shows the whole of `start` (fitRegion) instead of a continent around its centre. A
// `still` map takes no touches and has no zoom buttons (the city's map card; a tap goes to the
// card).
export function buildPlacesMapHtml(
  pins: MapPin[],
  start: Region,
  colors: PillColors,
  fit = false,
  still = false,
): string {
  const south = Number(start.latitude) - Number(start.latitudeDelta) / 2;
  const north = Number(start.latitude) + Number(start.latitudeDelta) / 2;
  const west = Number(start.longitude) - Number(start.longitudeDelta) / 2;
  const east = Number(start.longitude) + Number(start.longitudeDelta) / 2;
  const view = fit
    ? `.fitBounds([[${south},${west}],[${north},${east}]])`
    : `.setView([${Number(start.latitude)},${Number(start.longitude)}],4)`;
  const markers = pins
    .map((pin) => {
      const badge =
        pin.count === undefined ? '' : `<span class="badge">${Number(pin.count)}</span>`;
      const html = `<span class="pill" title="${escapeHtml(pin.accessibilityLabel)}">${escapeHtml(pin.label)}${badge}</span>`;
      return `L.marker([${Number(pin.latitude)},${Number(pin.longitude)}],{icon:L.divIcon({className:'',html:${toScriptString(html)},iconSize:null}),zIndexOffset:${Number(pin.count ?? 0)}}).addTo(map);`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin=""/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%}
  .pill{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 4px 0 12px;
    border-radius:14px;background:${colors.surface};border:1px solid ${colors.border};
    color:${colors.textPrimary};font:600 12px sans-serif;white-space:nowrap;transform:translate(-50%,-50%)}
  .pill:not(:has(.badge)){padding-right:12px}
  .badge{min-width:20px;height:20px;padding:0 4px;box-sizing:border-box;border-radius:10px;
    background:${colors.accent};color:${colors.textOnAccent};font-weight:700;
    display:inline-flex;align-items:center;justify-content:center}
</style>
</head>
<body>
<div id="map"></div>
<script>
var map=L.map('map',{${still ? STILL_OPTIONS : 'zoomControl:true'}})${view};
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
  maxZoom:19,
  attribution:'© OpenStreetMap'
}).addTo(map);
${markers}
</script>
</body>
</html>`;
}
