// Project PLATEAU (MLIT Japan) on-demand 3D Tiles building height & metadata service (nationwide: 446 cities/wards).
// Directly fetches official tileset.json & b3dm batch tables (CORS: *) using a compact 66KB bbox index.
import plateauRawIndex from '../data/plateauJapanIndex.json';

const DEG_TO_RAD = Math.PI / 180;
const PLATEAU_ASSET_BASE = 'https://assets.cms.plateau.reearth.io/assets/';

// Compact index entries: [code, south, west, north, east, shortAssetPath]
const PLATEAU_AREAS = plateauRawIndex.map(([code, s, w, n, e, shortPath]) => ({
  code,
  bbox: [s, w, n, e],
  url: `${PLATEAU_ASSET_BASE}${shortPath}/tileset.json`
}));

const tilesetCache = new Map();
const tileBuildingsCache = new Map();
const textDecoder = new TextDecoder('utf-8');

function boxesOverlap(s1, w1, n1, e1, s2, w2, n2, e2) {
  return !(n1 < s2 || s1 > n2 || e1 < w2 || w1 > e2);
}

export function hasPlateauCoverage(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  // Fast reject outside Japan's overall geographic extent (including Okinawa & Hokkaido)
  if (lat < 24.0 || lat > 46.0 || lng < 122.5 || lng > 146.5) return false;
  return PLATEAU_AREAS.some((a) => {
    const [as, aw, an, ae] = a.bbox;
    return lat >= as && lat <= an && lng >= aw && lng <= ae;
  });
}

export function isPlateauBbox(bbox) {
  if (!bbox) return false;
  if (bbox.north < 24.0 || bbox.south > 46.0 || bbox.east < 122.5 || bbox.west > 146.5) return false;
  return PLATEAU_AREAS.some((a) => {
    const [as, aw, an, ae] = a.bbox;
    return boxesOverlap(bbox.south, bbox.west, bbox.north, bbox.east, as, aw, an, ae);
  });
}

export const isNagoyaBbox = isPlateauBbox;

function getOverlappingAreas(south, west, north, east) {
  return PLATEAU_AREAS.filter((a) => {
    const [as, aw, an, ae] = a.bbox;
    return boxesOverlap(south, west, north, east, as, aw, an, ae);
  });
}

async function loadWardTileset(ward, signal) {
  if (tilesetCache.has(ward.code)) return tilesetCache.get(ward.code);
  const promise = fetch(ward.url, { signal })
    .then((r) => {
      if (!r.ok) throw new Error(`PLATEAU tileset HTTP ${r.status}`);
      return r.json();
    })
    .catch((err) => {
      tilesetCache.delete(ward.code);
      throw err;
    });
  tilesetCache.set(ward.code, promise);
  return promise;
}

function readBinaryProp(prop, index, view, binStart) {
  if (Array.isArray(prop)) return prop[index];
  if (!prop || typeof prop !== 'object' || prop.byteOffset == null) return null;
  const off = binStart + prop.byteOffset;
  switch (prop.componentType) {
    case 'DOUBLE': return view.getFloat64(off + index * 8, true);
    case 'FLOAT': return view.getFloat32(off + index * 4, true);
    case 'BYTE': return view.getInt8(off + index);
    case 'UNSIGNED_BYTE': return view.getUint8(off + index);
    case 'SHORT': return view.getInt16(off + index * 2, true);
    case 'UNSIGNED_SHORT': return view.getUint16(off + index * 2, true);
    case 'INT': return view.getInt32(off + index * 4, true);
    case 'UNSIGNED_INT': return view.getUint32(off + index * 4, true);
    default: return null;
  }
}

function parseB3dmBuildings(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (view.byteLength < 28) return [];
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'b3dm') return [];

  const ftJsonLen = view.getUint32(12, true);
  const ftBinLen = view.getUint32(16, true);
  const btJsonLen = view.getUint32(20, true);
  if (btJsonLen === 0) return [];

  const btStart = 28 + ftJsonLen + ftBinLen;
  const binStart = btStart + btJsonLen;
  const btStr = textDecoder.decode(new Uint8Array(arrayBuffer, btStart, btJsonLen)).trim();
  const bt = JSON.parse(btStr);

  const ids = bt.gml_id || bt['uro:BuildingIDAttribute_uro:buildingID'];
  const count = Array.isArray(ids) ? ids.length : 0;
  if (count === 0) return [];

  const out = [];
  for (let i = 0; i < count; i++) {
    const rawH = readBinaryProp(bt['bldg:measuredHeight'], i, view, binStart);
    const height = typeof rawH === 'number' && Number.isFinite(rawH) && rawH > 0
      ? Math.round(rawH * 10) / 10
      : null;
    if (height === null) continue;

    const lng = readBinaryProp(bt._x, i, view, binStart);
    const lat = readBinaryProp(bt._y, i, view, binStart);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const rawFloors = readBinaryProp(bt['bldg:storeysAboveGround'], i, view, binStart);
    const groundFloors = typeof rawFloors === 'number' && rawFloors > 0 && rawFloors < 200 ? rawFloors : null;

    const xmin = readBinaryProp(bt._xmin, i, view, binStart);
    const xmax = readBinaryProp(bt._xmax, i, view, binStart);
    const ymin = readBinaryProp(bt._ymin, i, view, binStart);
    const ymax = readBinaryProp(bt._ymax, i, view, binStart);

    out.push({
      id: ids[i],
      name: (Array.isArray(bt['gml:name']) && bt['gml:name'][i]) || '',
      usage: (Array.isArray(bt['bldg:usage']) && bt['bldg:usage'][i]) || '',
      address: (Array.isArray(bt['bldg:address']) && bt['bldg:address'][i]) || '',
      surveyYear: (Array.isArray(bt['uro:BuildingDetailAttribute_uro:surveyYear']) && bt['uro:BuildingDetailAttribute_uro:surveyYear'][i]) || '2022',
      height,
      groundFloors,
      lat,
      lng,
      xmin: Number.isFinite(xmin) ? xmin : lng,
      xmax: Number.isFinite(xmax) ? xmax : lng,
      ymin: Number.isFinite(ymin) ? ymin : lat,
      ymax: Number.isFinite(ymax) ? ymax : lat
    });
  }
  return out;
}

function collectTileUrls(root, baseUrl, southRad, westRad, northRad, eastRad, maxTiles = 16) {
  const leafUris = [];
  const parentUris = [];

  const walk = (node) => {
    if (!node) return;
    const reg = node.boundingVolume?.region;
    if (reg && !boxesOverlap(southRad, westRad, northRad, eastRad, reg[1], reg[0], reg[3], reg[2])) {
      return;
    }
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    if (node.content?.uri) {
      const creg = node.content.boundingVolume?.region || reg;
      if (!creg || boxesOverlap(southRad, westRad, northRad, eastRad, creg[1], creg[0], creg[3], creg[2])) {
        if (hasChildren) parentUris.push(node.content.uri);
        else leafUris.push(node.content.uri);
      }
    }
    if (hasChildren) {
      for (const ch of node.children) walk(ch);
    }
  };

  walk(root);
  // Deduplicate; prioritize parent landmark tiles first (maxH skyscrapers live in parent tiles) + leaf tiles.
  const ordered = [...new Set([...parentUris.slice(0, 6), ...leafUris])].slice(0, maxTiles);
  return ordered.map((uri) => baseUrl + uri);
}

async function fetchTileBuildings(tileUrl, signal) {
  if (tileBuildingsCache.has(tileUrl)) return tileBuildingsCache.get(tileUrl);
  const promise = fetch(tileUrl, { signal })
    .then((r) => {
      if (!r.ok) throw new Error(`PLATEAU b3dm HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => parseB3dmBuildings(buf))
    .catch((err) => {
      tileBuildingsCache.delete(tileUrl);
      if (err?.name !== 'AbortError') console.warn('PLATEAU tile fetch failed:', err);
      return [];
    });
  tileBuildingsCache.set(tileUrl, promise);
  return promise;
}

/**
 * Fetches official PLATEAU building heights & attributes overlapping the given bbox anywhere in Japan.
 * @param {{south:number, west:number, north:number, east:number}} bbox
 * @param {AbortSignal} [signal]
 * @returns {Promise<Array>}
 */
export async function fetchPlateauBuildingsForBounds(bbox, signal, maxTilesPerArea = 12) {
  if (!isPlateauBbox(bbox)) return [];
  const areas = getOverlappingAreas(bbox.south, bbox.west, bbox.north, bbox.east);
  if (areas.length === 0) return [];

  const southRad = bbox.south * DEG_TO_RAD;
  const westRad = bbox.west * DEG_TO_RAD;
  const northRad = bbox.north * DEG_TO_RAD;
  const eastRad = bbox.east * DEG_TO_RAD;

  const byId = new Map();
  await Promise.all(
    areas.slice(0, 6).map(async (area) => {
      try {
        const tileset = await loadWardTileset(area, signal);
        const baseUrl = area.url.slice(0, area.url.lastIndexOf('/') + 1);
        const urls = collectTileUrls(tileset.root, baseUrl, southRad, westRad, northRad, eastRad, maxTilesPerArea);
        const results = await Promise.all(urls.map((u) => fetchTileBuildings(u, signal)));
        for (const list of results) {
          for (const b of list) {
            if (b.ymax < bbox.south || b.ymin > bbox.north || b.xmax < bbox.west || b.xmin > bbox.east) continue;
            if (!byId.has(b.id)) byId.set(b.id, b);
          }
        }
      } catch (err) {
        if (err?.name !== 'AbortError') console.warn(`PLATEAU area ${area.code} error:`, err);
      }
    })
  );

  return Array.from(byId.values());
}

/**
 * Matches OSM building polygons to official PLATEAU measured heights & floor counts.
 */
export function enrichBuildingsWithPlateau(osmBuildings, plateauBuildings) {
  if (!Array.isArray(osmBuildings) || !Array.isArray(plateauBuildings) || plateauBuildings.length === 0) {
    return osmBuildings;
  }

  return osmBuildings.map((b) => {
    const poly = b.polygon;
    if (!Array.isArray(poly) || poly.length === 0) return b;

    let cLat = 0;
    let cLng = 0;
    for (const [lat, lng] of poly) {
      cLat += lat;
      cLng += lng;
    }
    cLat /= poly.length;
    cLng /= poly.length;

    let best = null;
    let bestScore = Infinity;

    for (const p of plateauBuildings) {
      const pad = 0.00018; // ~20m margin
      if (cLat < p.ymin - pad || cLat > p.ymax + pad || cLng < p.xmin - pad || cLng > p.xmax + pad) continue;
      const dLat = (p.lat - cLat) * 111320;
      const dLng = (p.lng - cLng) * 111320 * Math.cos(cLat * DEG_TO_RAD);
      const dist = Math.hypot(dLat, dLng);
      const insideBonus = cLat >= p.ymin && cLat <= p.ymax && cLng >= p.xmin && cLng <= p.xmax ? 0 : 12;
      const score = dist + insideBonus;
      if (score < bestScore && dist < 35) {
        bestScore = score;
        best = p;
      }
    }

    if (!best) return b;
    return {
      ...b,
      height: best.height,
      groundFloors: best.groundFloors || b.groundFloors,
      heightSource: 'plateau',
      name: (b.name && b.name !== '건물') ? b.name : (best.name || b.name),
      category: best.usage || b.category
    };
  });
}

/**
 * Looks up official PLATEAU building metadata for a clicked coordinate anywhere in Japan.
 * Compatible shape with Kakao building detail popup.
 */
export async function fetchPlateauBuildingDetail(lat, lng, fallbackName = '') {
  if (!hasPlateauCoverage(lat, lng)) return null;

  const delta = 0.0006; // ~60m search box
  const candidates = await fetchPlateauBuildingsForBounds(
    { south: lat - delta, north: lat + delta, west: lng - delta, east: lng + delta },
    undefined,
    10
  );
  if (candidates.length === 0) return null;

  let best = null;
  let bestScore = Infinity;
  for (const p of candidates) {
    const inside = lat >= p.ymin && lat <= p.ymax && lng >= p.xmin && lng <= p.xmax;
    const dLat = (p.lat - lat) * 111320;
    const dLng = (p.lng - lng) * 111320 * Math.cos(lat * DEG_TO_RAD);
    const dist = Math.hypot(dLat, dLng);
    const score = (inside ? 0 : 25) + dist;
    if (score < bestScore && dist < 60) {
      bestScore = score;
      best = p;
    }
  }
  if (!best) return null;

  return {
    name: best.name || fallbackName || '',
    category: best.usage || '',
    roadAddress: best.address || '',
    jibunAddress: '',
    zoneNo: '',
    phone: '',
    groundFloors: best.groundFloors,
    undergroundFloors: null,
    buildingHeight: best.height,
    surveyYear: best.surveyYear,
    heightSource: 'plateau',
    source: 'plateau',
    placeUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`,
    roadviewUrl: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`
  };
}
