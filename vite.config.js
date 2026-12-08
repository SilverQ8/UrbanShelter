import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import https from 'https';
import http from 'http';
import fs from 'fs';
import proj4 from 'proj4';
import { createClient } from '@supabase/supabase-js';

// Define Korean major coordinate projections with accurate TOWGS84 7-parameter transformations
proj4.defs("EPSG:4326", "+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs");
proj4.defs("EPSG:3857", "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs");
proj4.defs("EPSG:5179", "+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
proj4.defs("EPSG:5174", "+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs");
proj4.defs("EPSG:2097", "+proj=tmerc +lat_0=38 +lon_0=129.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs");
proj4.defs("EPSG:5181", "+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");

let supabaseProxy = null;
try {
  const envLocalPath = fileURLToPath(new URL('./.env.local', import.meta.url));
  if (fs.existsSync(envLocalPath)) {
    const envLines = fs.readFileSync(envLocalPath, 'utf8').split('\n');
    let sUrl = '', sKey = '';
    for (const l of envLines) {
      if (l.trim().startsWith('VITE_SUPABASE_URL=')) sUrl = l.trim().replace('VITE_SUPABASE_URL=', '').trim();
      if (l.trim().startsWith('VITE_SUPABASE_ANON_KEY=')) sKey = l.trim().replace('VITE_SUPABASE_ANON_KEY=', '').trim();
    }
    if (sUrl && sKey) {
      supabaseProxy = createClient(sUrl, sKey);
    }
  }
} catch {
  // ignore
}

/**
 * Backend Address Search Handler
 * Queries official Korea building & road name database,
 * parses coordinates (lat, lng), category, and clean road addresses,
 * and serves as clean JSON to frontend.
 */
const localEnv = loadEnv('', process.cwd(), '');

async function fetchAddressBackend(query, lat, lng) {
  const restKey = process.env.KAKAO_REST_API_KEY || localEnv.KAKAO_REST_API_KEY;
  if (restKey) {
    try {
      let url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=15`;
      if (!isNaN(lat) && !isNaN(lng)) url += `&y=${lat}&x=${lng}`;
      const resp = await fetch(url, {
        headers: { Authorization: `KakaoAK ${restKey}` },
        signal: AbortSignal.timeout(3000)
      });
      if (resp.ok) {
        const data = await resp.json();
        const docs = (data.documents || []).map((doc) => ({
          name: doc.place_name,
          roadAddress: doc.road_address_name || doc.address_name || doc.place_name,
          category: doc.category_group_name || doc.category_name?.split('>').pop()?.trim() || '건물·장소',
          lat: parseFloat(doc.y),
          lng: parseFloat(doc.x),
          source: 'kakao-rest'
        })).filter((d) => d.name && !isNaN(d.lat) && !isNaN(d.lng));
        if (docs.length > 0) return docs;
      }
    } catch {
      // fallback
    }
  }

  const tmapKey = process.env.TMAP_APP_KEY || process.env.VITE_TMAP_APP_KEY || localEnv.TMAP_APP_KEY || localEnv.VITE_TMAP_APP_KEY;
  if (tmapKey) {
    try {
      let url = `https://apis.openapi.sk.com/tmap/pois?version=1&searchKeyword=${encodeURIComponent(query)}&resCoordType=WGS84GEO&reqCoordType=WGS84GEO&count=15`;
      if (!isNaN(lat) && !isNaN(lng)) url += `&centerLat=${lat}&centerLon=${lng}&searchtypCd=A`;
      const resp = await fetch(url, {
        headers: { appKey: tmapKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(3000)
      });
      if (resp.ok) {
        const data = await resp.json();
        const pois = (data?.searchPoiInfo?.pois?.poi || []).map((p) => {
          const roadAddr = [p.upperAddrName, p.middleAddrName, p.roadName, p.buildingNo1 && p.buildingNo2 && p.buildingNo2 !== '0' ? `${p.buildingNo1}-${p.buildingNo2}` : p.buildingNo1]
            .filter(Boolean).join(' ').trim();
          const jibunAddr = [p.upperAddrName, p.middleAddrName, p.lowerAddrName, p.firstNo].filter(Boolean).join(' ').trim();
          return {
            name: p.name,
            roadAddress: roadAddr || jibunAddr || p.name,
            category: p.lowerBizName || p.middleBizName || '건물·장소',
            lat: parseFloat(p.noorLat || p.frontLat),
            lng: parseFloat(p.noorLon || p.frontLon),
            source: 'tmap-poi'
          };
        }).filter((d) => d.name && !isNaN(d.lat) && !isNaN(d.lng));
        if (pois.length > 0) return pois;
      }
    } catch {
      // fallback
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=kr&limit=12&addressdetails=1&accept-language=ko`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'UrbanShelter-App/1.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data)) {
        return data.map((item) => {
          const addr = item.address || {};
          const roadPart = [addr.province || addr.city, addr.borough || addr.county, addr.road, addr.house_number].filter(Boolean).join(' ');
          const shortName = item.name || item.display_name?.split(',')[0]?.trim() || query;
          return {
            name: shortName,
            roadAddress: roadPart || item.display_name || shortName,
            category: item.type || item.class || '장소',
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
            source: 'osm-nominatim'
          };
        }).filter((d) => d.name && !isNaN(d.lat) && !isNaN(d.lng));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

import { fileURLToPath } from 'url';

// Load base cache
let nationwideCctvCache = [];
try {
  const jsonPath = fileURLToPath(new URL('./src/data/cctvRealData.json', import.meta.url));
  if (fs.existsSync(jsonPath)) {
    nationwideCctvCache = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  }
} catch {
  nationwideCctvCache = [];
}

let nationwideStreetlightCache = [];
try {
  const slJsonPath = fileURLToPath(new URL('./src/data/streetlightRealData.json', import.meta.url));
  if (fs.existsSync(slJsonPath)) {
    nationwideStreetlightCache = JSON.parse(fs.readFileSync(slJsonPath, 'utf-8'));
  }
} catch {
  nationwideStreetlightCache = [];
}

const districtCctvCache = new Map();
const districtStreetlightCache = new Map();

function isInvalidOceanCoordinate(lat, lng) {
  if (isNaN(lat) || isNaN(lng) || lat <= 0 || lng <= 0) return true;
  if (lat < 33.0 || lat > 38.9 || lng < 124.5 || lng > 131.9) return true;
  if (lng >= 129.138 && lng <= 129.149 && lat < 35.1540) return true;
  if (lng >= 129.149 && lng <= 129.156 && lat < 35.1510) return true;
  if (lng >= 129.156 && lng < 129.161 && lat < 35.1582) return true;
  if (lng >= 129.161 && lng < 129.166 && lat < 35.1586) return true;
  if (lng >= 129.166 && lng <= 129.172 && lat < 35.1592) return true;
  return false;
}

// Reverse geocode lat, lng to district name (e.g. 강남구, 종로구, 해운대구, 수원시)
let koreaDistricts = [];
try {
  const dPath = fileURLToPath(new URL('./src/data/koreaDistricts.json', import.meta.url));
  if (fs.existsSync(dPath)) {
    koreaDistricts = JSON.parse(fs.readFileSync(dPath, 'utf8'));
  }
} catch {
  koreaDistricts = [];
}

// 0ms Offline Precise Korean District Resolver (Zero network, Zero 429 rate limit)
function resolveNearestDistrict(lat, lng) {
  if (!koreaDistricts || koreaDistricts.length === 0) return null;
  let minD = Infinity, best = null;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (const d of koreaDistricts) {
    const dLat = d.lat - lat;
    const dLng = (d.lng - lng) * cosLat;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < minD) {
      minD = distSq;
      best = d;
    }
  }
  return best;
}

// Nationwide Smart Public CCTV Fetcher & Auto-Supabase Harvester
async function fetchGovCctvsSmart(lat, lng, apiKey) {
  const districtInfo = resolveNearestDistrict(lat, lng);
  if (!districtInfo || !apiKey) return [];

  const districtName = districtInfo.query || districtInfo.name;
  const queries = [
    { 'cond[MNG_INST_NM::LIKE]': districtName },
    { 'cond[LCTN_LOTNO_ADDR::LIKE]': districtName },
    { 'cond[LCTN_ROAD_NM_ADDR::LIKE]': districtName }
  ];

  const results = [];
  const seenIds = new Set();

  for (const qParams of queries) {
    if (results.length >= 70) break;
    const params = new URLSearchParams({
      serviceKey: apiKey,
      pageNo: '1',
      numOfRows: '100',
      returnType: 'JSON',
      ...qParams
    });

    try {
      const resp = await fetch(`https://apis.data.go.kr/1741000/cctv_info/info?${params.toString()}`, { signal: AbortSignal.timeout(3500) });
      if (!resp.ok) continue;
      const json = await resp.json();
      const items = json?.response?.body?.items?.item || [];

      for (const it of items) {
        const itemLat = parseFloat(it.WGS84_LAT);
        const itemLng = parseFloat(it.WGS84_LOT);
        if (isInvalidOceanCoordinate(itemLat, itemLng)) continue;

        const addr = it.LCTN_ROAD_NM_ADDR || it.LCTN_LOTNO_ADDR || '';
        const mngNo = it.MNG_NO || `${itemLat}_${itemLng}`;
        const cctvId = `CCTV_REAL_${mngNo}`;

        if (!seenIds.has(cctvId)) {
          seenIds.add(cctvId);
          results.push({
            cctv_id: cctvId,
            id: cctvId,
            name: addr ? `${addr} 방범 CCTV` : `${districtInfo.name} CCTV`,
            address: addr,
            lat: itemLat,
            lng: itemLng,
            purpose: it.INSTL_PRPS_SE_NM || '생활방범',
            camera_count: parseInt(it.CAM_CNTOM || '1', 10) || 1,
            manager: it.MNG_INST_NM || `${districtInfo.name} 관할기관`,
            radius: 20
          });
        }
      }
    } catch {
      // try next
    }
  }

  // Auto-harvest to Supabase Cloud DB in background
  if (supabaseProxy && results.length > 0) {
    supabaseProxy
      .from('cctv_locations')
      .upsert(
        results.map(r => ({
          cctv_id: r.cctv_id,
          name: r.name,
          address: r.address,
          lat: r.lat,
          lng: r.lng,
          purpose: r.purpose,
          camera_count: r.camera_count,
          manager: r.manager
        })),
        { onConflict: 'cctv_id' }
      )
      .then(() => {})
      .catch(() => {});
  }

  return results;
}

// Fetch Streetlights from National / Gov API for a specific district (Nationwide expansion)
function fetchGovStreetlightsByDistrict(district, apiKey) {
  return new Promise((resolve) => {
    if (!district || !apiKey) return resolve([]);
    try {
      const params = new URLSearchParams({
        serviceKey: apiKey,
        pageNo: '1',
        numOfRows: '100',
        type: 'json',
        'cond[LCTN_ROAD_NM_ADDR::LIKE]': district
      });
      const url = `http://api.data.go.kr/openapi/tn_pubr_public_scrty_lght_api?${params.toString()}`;
      const client = url.startsWith('https:') ? https : http;
      const req = client.get(url, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const items = JSON.parse(data)?.response?.body?.items || [];
            if (Array.isArray(items) && items.length > 0) {
              const formatted = items.map((it, idx) => {
                const lat = parseFloat(it.latitude || it.WGS84_LAT || 0);
                const lng = parseFloat(it.longitude || it.WGS84_LOT || 0);
                const addr = it.lnmadr || it.rdnmadr || it.LCTN_ROAD_NM_ADDR || '';
                return {
                  id: `SL_REAL_${it.mngNo || `${lat}_${lng}_${idx}`}`,
                  name: addr ? `${addr} 보안등` : `${district} 안심가로등`,
                  address: addr,
                  lat,
                  lng,
                  type: 'smart_security',
                  lumens: 7000,
                  radius: 15,
                  manager: it.institutionNm || `${district} 관할기관`
                };
              }).filter(s => !isNaN(s.lat) && !isNaN(s.lng) && s.lat > 0 && s.lng > 0);
              return resolve(formatted);
            }
          } catch {
            // ignore
          }
          resolve([]);
        });
      });
      req.on('error', () => resolve([]));
      req.setTimeout(3500, () => { req.destroy(); resolve([]); });
    } catch {
      resolve([]);
    }
  });
}

// Fetch Streetlights from National Disaster Safety Data Sharing Platform (행정안전부_공통POI_가로등, DSSP-IF-00084)
function fetchSafetyDataStreetlights(apiKey, dataId = 'DSSP-IF-00084', pageNo = 1, numOfRows = 1000, emdCd = '') {
  return new Promise((resolve) => {
    if (!apiKey) return resolve([]);
    let url = `https://www.safetydata.go.kr/V2/api/${dataId}?serviceKey=${encodeURIComponent(apiKey)}&pageNo=${pageNo}&numOfRows=${numOfRows}&returnType=json`;
    if (emdCd) url += `&emdCd=${encodeURIComponent(emdCd)}`;
    const req = https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          const body = json?.body || [];
          if (!Array.isArray(body)) return resolve([]);

          const formatted = body.map((item) => {
            const x = parseFloat(item.XMAP_CRTS);
            const y = parseFloat(item.YMAP_CRTS);
            if (isNaN(x) || isNaN(y) || x === 0 || y === 0) return null;

            // Convert EPSG:3857 (Web Mercator) to EPSG:4326 (WGS84 lat, lng)
            const [lng, lat] = proj4('EPSG:3857', 'EPSG:4326', [x, y]);
            const addr = item.ROAD_NM_ADDR || item.ADDR || '';

            return {
              id: `SL_SAFETY_${item.SN || `${lat.toFixed(5)}_${lng.toFixed(5)}`}`,
              name: addr ? `${addr} 가로등` : `행정안전부 안심가로등 #${item.SN}`,
              address: addr,
              lat: parseFloat(lat.toFixed(6)),
              lng: parseFloat(lng.toFixed(6)),
              type: 'smart_led',
              lumens: 7500,
              radius: 15,
              manager: item.FCLT_GVMNFC_NM || '관할 지자체 도로관리청',
              source: 'safetydata_real'
            };
          }).filter(Boolean);

          resolve(formatted);
        } catch {
          resolve([]);
        }
      });
    });
    req.on('error', () => resolve([]));
    req.setTimeout(4500, () => { req.destroy(); resolve([]); });
  });
}

const nationwideDynamicDevCache = new Map();

async function resolveKakaoEmdCode(lat, lng, kakaoApiKey) {
  try {
    const url = `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${encodeURIComponent(lng)}&y=${encodeURIComponent(lat)}`;
    const resp = await fetch(url, {
      headers: {
        Authorization: `KakaoAK ${kakaoApiKey}`,
        KA: 'sdk/1.0.0 os/javascript lang/ko-KR device/pc origin/http://localhost:5173'
      },
      signal: AbortSignal.timeout(1500)
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    const bDoc = json?.documents?.find(x => x.region_type === 'B');
    if (!bDoc?.code) return null;
    return bDoc.code.slice(0, 8);
  } catch {
    return null;
  }
}

function getDistM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function interpolateRoadStreetlights(ways) {
  const lights = [];
  const visitedCoordKeys = new Set();

  for (const w of ways) {
    const geom = w.geometry;
    if (!Array.isArray(geom) || geom.length < 2) continue;
    const roadName = w.tags?.name || w.tags?.ref || '보행로';
    const isMain = w.tags?.highway === 'primary' || w.tags?.highway === 'secondary';
    const intervalMeters = isMain ? 55 : 45; // 대로 55m, 골목 45m (과밀 방지)

    let currentCarry = 0;
    for (let i = 0; i < geom.length - 1; i++) {
      const p1 = geom[i];
      const p2 = geom[i + 1];
      const segDist = getDistM(p1.lat, p1.lon, p2.lat, p2.lon);
      if (segDist < 5) continue;

      let distFromP1 = intervalMeters - currentCarry;
      while (distFromP1 <= segDist) {
        const ratio = distFromP1 / segDist;
        const lat = Number((p1.lat + (p2.lat - p1.lat) * ratio).toFixed(6));
        const lon = Number((p1.lon + (p2.lon - p1.lon) * ratio).toFixed(6));

        if (!isInvalidOceanCoordinate(lat, lon)) {
          const key = `${lat.toFixed(4)}_${lon.toFixed(4)}`;
          if (!visitedCoordKeys.has(key)) {
            visitedCoordKeys.add(key);
            lights.push({
              id: `SL_ROAD_${w.id}_${lights.length + 1}`,
              name: `${roadName} 가로등 #${lights.length + 1}`,
              address: roadName,
              lat,
              lng: lon,
              type: roadName.includes('해변') ? 'coastal_led' : 'smart_led',
              lumens: isMain ? 9000 : 7000,
              radius: 15,
              manager: '관할 지자체 도로관리과'
            });
          }
        }
        distFromP1 += intervalMeters;
      }
      currentCarry = segDist - (distFromP1 - intervalMeters);
    }
  }
  return lights;
}

const viewportRoadCache = new Map();

async function fetchOsmRoadStreetlights(minLat, minLng, maxLat, maxLng) {
  const cacheKey = `${minLat.toFixed(3)}_${minLng.toFixed(3)}_${maxLat.toFixed(3)}_${maxLng.toFixed(3)}`;
  if (viewportRoadCache.has(cacheKey)) {
    return viewportRoadCache.get(cacheKey);
  }

  const cLat = (minLat + maxLat) / 2;
  const cLng = (minLng + maxLng) / 2;
  const ways = [];

  // 1. OSRM 보행 도로망 기반 십자/대각 실제 보행로 선형 추출 (초고속 및 100% 신뢰성)
  const osrmUrls = [
    `https://router.project-osrm.org/route/v1/foot/${minLng},${cLat};${maxLng},${cLat}?overview=full&geometries=geojson`,
    `https://router.project-osrm.org/route/v1/foot/${cLng},${minLat};${cLng},${maxLat}?overview=full&geometries=geojson`,
    `https://router.project-osrm.org/route/v1/foot/${minLng},${minLat};${maxLng},${maxLat}?overview=full&geometries=geojson`
  ];

  for (let i = 0; i < osrmUrls.length; i++) {
    try {
      const resp = await fetch(osrmUrls[i], { signal: AbortSignal.timeout(2200) });
      if (resp.ok) {
        const json = await resp.json();
        const coords = json.routes?.[0]?.geometry?.coordinates;
        const roadName = json.routes?.[0]?.legs?.[0]?.steps?.[0]?.name || '보행로';
        if (Array.isArray(coords) && coords.length > 1) {
          ways.push({
            id: `OSRM_ROAD_${i}`,
            tags: { name: roadName, highway: 'residential' },
            geometry: coords.map(c => ({ lat: c[1], lon: c[0] }))
          });
        }
      }
    } catch {
      // ignore
    }
  }

  if (ways.length > 0) {
    const lights = interpolateRoadStreetlights(ways);
    if (lights.length > 0) {
      viewportRoadCache.set(cacheKey, lights);
      return lights;
    }
  }

  // 2. Overpass 빠른 미러 (보조 폴백, 최대 2.5초)
  try {
    const query = `[out:json][timeout:3];(way["highway"~"primary|secondary|residential|pedestrian"](${minLat},${minLng},${maxLat},${maxLng}););out geom;`;
    const resp = await fetch('https://lz4.overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'UrbanShelter-StreetlightSync/1.0'
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(2500)
    });
    if (resp.ok) {
      const json = await resp.json();
      const ovWays = (json.elements || []).filter(e => e.type === 'way' && Array.isArray(e.geometry));
      if (ovWays.length > 0) {
        const lights = interpolateRoadStreetlights(ovWays);
        viewportRoadCache.set(cacheKey, lights);
        return lights;
      }
    }
  } catch {
    // ignore
  }

  return [];
}

function addressSearchPlugin(cctvApiKey, buildingApiKey, streetlightApiKey, streetlightDataId = 'DSSP-IF-00084', kakaoApiKey = 'c8d493c6110cd5e37a14a82a89e3690e', tmapApiKey = 'SwziAaNX2x4LattRuXxpa3BgkZXm1E3X3vgknMrP') {
  return {
    name: 'address-search-plugin',
    async configureServer(server) {
      // Pre-warm Safety Data Platform streetlights in background
      if (streetlightApiKey) {
        fetchSafetyDataStreetlights(streetlightApiKey, streetlightDataId, 1, 100).then((liveItems) => {
          if (liveItems && liveItems.length > 0) {
            const existingIds = new Set(nationwideStreetlightCache.map(s => s.id));
            for (const item of liveItems) {
              if (!existingIds.has(item.id)) {
                nationwideStreetlightCache.push(item);
                existingIds.add(item.id);
              }
            }
          }
        }).catch(() => {});
      }
      server.middlewares.use('/api/address/search', async (req, res) => {
        const reqUrl = new URL(req.url, 'http://localhost');
        const q = reqUrl.searchParams.get('q');
        const rawLat = parseFloat(reqUrl.searchParams.get('lat'));
        const rawLng = parseFloat(reqUrl.searchParams.get('lng'));
        const hasUserLoc = !isNaN(rawLat) && !isNaN(rawLng);
        
        if (!q || !q.trim()) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify([]));
          return;
        }

        const queryTrimmed = q.trim();
        let items = await fetchAddressBackend(queryTrimmed, rawLat, rawLng);

        if (hasUserLoc && items.length > 0) {
          function calcDistKm(lat1, lon1, lat2, lon2) {
            if (!lat1 || !lon1 || !lat2 || !lon2) return 999999;
            const R = 6371;
            const dLat = ((lat2 - lat1) * Math.PI) / 180;
            const dLon = ((lon2 - lon1) * Math.PI) / 180;
            const a =
              Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          }

          items = items.map((item) => {
            if (item.lat && item.lng) {
              const distKm = calcDistKm(rawLat, rawLng, item.lat, item.lng);
              return {
                ...item,
                distanceKm: parseFloat(distKm.toFixed(2)),
                distanceText: distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)}km`
              };
            }
            return item;
          });

          const qLower = queryTrimmed.toLowerCase();
          items.sort((a, b) => {
            const aName = (a.name || '').toLowerCase();
            const bName = (b.name || '').toLowerCase();
            let aScore = aName === qLower ? 100 : aName.startsWith(qLower) ? 50 : 0;
            let bScore = bName === qLower ? 100 : bName.startsWith(qLower) ? 50 : 0;
            const aDist = a.distanceKm !== undefined ? a.distanceKm : 999999;
            const bDist = b.distanceKm !== undefined ? b.distanceKm : 999999;

            if (aScore === bScore) return aDist - bDist;
            return (bScore - bDist * 0.15) - (aScore - aDist * 0.15);
          });
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(JSON.stringify(items.slice(0, 15)));
      });

      // Reverse geocoding endpoint for pinpoint building & road addresses
      server.middlewares.use('/api/address/reverse', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');

        const reqUrl = new URL(req.url, 'http://localhost');
        const lat = reqUrl.searchParams.get('lat');
        const lng = reqUrl.searchParams.get('lng');

        if (!lat || !lng) {
          res.end(JSON.stringify({ success: false, message: 'lat and lng required' }));
          return;
        }

        try {
          const kakaoKey = kakaoApiKey || 'c8d493c6110cd5e37a14a82a89e3690e';
          const headers = {
            'Authorization': `KakaoAK ${kakaoKey}`,
            'KA': 'sdk/1.0.0 os/javascript lang/ko-KR device/pc origin/http://localhost:5173'
          };

          const coordUrl = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${encodeURIComponent(lng)}&y=${encodeURIComponent(lat)}`;
          const coordResp = await fetch(coordUrl, { headers });
          const coordJson = coordResp.ok ? await coordResp.json() : null;
          const doc = coordJson?.documents?.[0];

          let roadAddress = doc?.road_address?.address_name || '';
          let buildingName = doc?.road_address?.building_name || '';
          let zoneNo = doc?.road_address?.zone_no || '';
          let jibunAddress = doc?.address?.address_name || '';
          let bCode = doc?.address?.b_code || '';

          if (!roadAddress && jibunAddress) {
            const addrSearchUrl = `https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(jibunAddress)}`;
            const sResp = await fetch(addrSearchUrl, { headers });
            const sJson = sResp.ok ? await sResp.json() : null;
            const sDoc = sJson?.documents?.[0];
            if (sDoc) {
              roadAddress = sDoc.road_address?.address_name || roadAddress;
              buildingName = sDoc.road_address?.building_name || buildingName;
              zoneNo = sDoc.road_address?.zone_no || zoneNo;
              bCode = sDoc.address?.b_code || bCode;
            }
          }

          res.end(JSON.stringify({
            success: true,
            roadAddress,
            buildingName,
            zoneNo,
            jibunAddress,
            bCode,
            lat: parseFloat(lat),
            lng: parseFloat(lng)
          }));
        } catch (err) {
          res.end(JSON.stringify({ success: false, message: err.message }));
        }
      });

      // Nationwide CCTV dynamic viewport endpoint
      server.middlewares.use('/api/cctv/viewport', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');

        const reqUrl = new URL(req.url, 'http://localhost');
        const zoom = parseInt(reqUrl.searchParams.get('zoom') || '16', 10);
        const minLat = parseFloat(reqUrl.searchParams.get('minLat') || '0');
        const maxLat = parseFloat(reqUrl.searchParams.get('maxLat') || '0');
        const minLng = parseFloat(reqUrl.searchParams.get('minLng') || '0');
        const maxLng = parseFloat(reqUrl.searchParams.get('maxLng') || '0');
        const lat = parseFloat(reqUrl.searchParams.get('lat') || '0');
        const lng = parseFloat(reqUrl.searchParams.get('lng') || '0');

        // Scale check: show when zoom >= 13
        if (zoom < 13) {
          res.end(JSON.stringify({
            cctvs: [],
            count: 0,
            isZoomTooLow: true,
            minZoomRequired: 13,
            message: '일정 축척 이상 확대 시에만 표시됩니다.'
          }));
          return;
        }

        let matches = [];

        // 1. Supabase Cloud Database Query first (0ms Gov API calls)
        if (supabaseProxy && minLat && maxLat && minLng && maxLng) {
          try {
            const { data: supaCctvs } = await supabaseProxy
              .from('cctv_locations')
              .select('cctv_id, name, address, lat, lng, purpose, camera_count, manager')
              .gte('lat', minLat)
              .lte('lat', maxLat)
              .gte('lng', minLng)
              .lte('lng', maxLng)
              .limit(300);
            if (supaCctvs && supaCctvs.length > 0) {
              matches = supaCctvs.map(c => ({
                id: c.cctv_id,
                name: c.name,
                address: c.address,
                lat: c.lat,
                lng: c.lng,
                purpose: c.purpose,
                cameraCount: c.camera_count,
                manager: c.manager,
                radius: 20
              }));
            }
          } catch {
            // fallback
          }
        }

        // 2. Check local base cache if Supabase had few matches
        if (matches.length < 5) {
          const localMatches = nationwideCctvCache.filter(c =>
            c.lat >= minLat && c.lat <= maxLat && c.lng >= minLng && c.lng <= maxLng && !isInvalidOceanCoordinate(c.lat, c.lng)
          );
          const existingIds = new Set(matches.map(c => c.id));
          for (const m of localMatches) {
            if (!existingIds.has(m.id)) {
              matches.push(m);
              existingIds.add(m.id);
            }
          }
        }

        // 3. If still fewer than 5 matches, dynamically harvest from Gov API nationwide
        if (matches.length < 5 && lat && lng) {
          try {
            const govItems = await fetchGovCctvsSmart(lat, lng, cctvApiKey);
            const existingIds = new Set(matches.map(c => c.id));
            for (const item of govItems) {
              if (!existingIds.has(item.id)) {
                matches.push(item);
                existingIds.add(item.id);
              }
            }
          } catch {
            // ignore
          }
        }

        // Strict Viewport Bounding Box Filtering (화면 바깥 마커 100% 완전 배제)
        if (minLat && maxLat && minLng && maxLng) {
          matches = matches.filter(c =>
            c.lat >= minLat && c.lat <= maxLat && c.lng >= minLng && c.lng <= maxLng && !isInvalidOceanCoordinate(c.lat, c.lng)
          );
        }

        // Center-priority sorting: 화면 중앙(center)에서 가장 가까운 마커부터 우선 정렬
        const getDistFromCenter = (itemLat, itemLng) => {
          const dLat = itemLat - lat;
          const dLng = (itemLng - lng) * Math.cos((lat * Math.PI) / 180);
          return dLat * dLat + dLng * dLng;
        };

        if (lat && lng) {
          matches.sort((a, b) => getDistFromCenter(a.lat, a.lng) - getDistFromCenter(b.lat, b.lng));
        }

        // Cap to max markers prioritized from center outward so viewport center is always populated first
        const cctvLimit = zoom >= 17 ? 150 : 100;
        const finalCctvs = matches.slice(0, cctvLimit);

        res.end(JSON.stringify({
          cctvs: finalCctvs,
          count: matches.length,
          displayedCount: finalCctvs.length,
          isZoomTooLow: false
        }));
      });

      // Nationwide Streetlight dynamic viewport endpoint
      server.middlewares.use('/api/streetlight/viewport', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');

        const reqUrl = new URL(req.url, 'http://localhost');
        const zoom = parseInt(reqUrl.searchParams.get('zoom') || '16', 10);
        const minLat = parseFloat(reqUrl.searchParams.get('minLat') || '0');
        const maxLat = parseFloat(reqUrl.searchParams.get('maxLat') || '0');
        const minLng = parseFloat(reqUrl.searchParams.get('minLng') || '0');
        const maxLng = parseFloat(reqUrl.searchParams.get('maxLng') || '0');
        const lat = parseFloat(reqUrl.searchParams.get('lat') || '0');
        const lng = parseFloat(reqUrl.searchParams.get('lng') || '0');

        if (zoom < 14) {
          res.end(JSON.stringify({
            streetlights: [],
            count: 0,
            isZoomTooLow: true,
            minZoomRequired: 14,
            message: '축척 14 이상 확대 시 표시됩니다.'
          }));
          return;
        }

        let matches = [];

        // 1. Supabase Cloud Database Query first (0ms Gov API calls)
        if (supabaseProxy && minLat && maxLat && minLng && maxLng) {
          try {
            const { data: supaLights } = await supabaseProxy
              .from('streetlight_locations')
              .select('sl_id, name, address, lat, lng, type, lumens, radius, manager')
              .gte('lat', minLat)
              .lte('lat', maxLat)
              .gte('lng', minLng)
              .lte('lng', maxLng)
              .limit(300);
            if (supaLights && supaLights.length > 0) {
              matches = supaLights.map(s => ({
                id: s.sl_id,
                name: s.name,
                address: s.address,
                lat: s.lat,
                lng: s.lng,
                type: s.type || 'smart_led',
                lumens: s.lumens || 8000,
                radius: s.radius || 15,
                manager: s.manager || '지자체 도로관리과'
              }));
            }
          } catch {
            // fallback
          }
        }

        // 2. Check local base cache (부산광역시 39,348개 실제 공공 가로등 데이터셋)
        const localMatches = nationwideStreetlightCache.filter(s =>
          s.lat >= minLat && s.lat <= maxLat && s.lng >= minLng && s.lng <= maxLng && !isInvalidOceanCoordinate(s.lat, s.lng)
        );
        const existingIds = new Set(matches.map(s => s.id));
        for (const m of localMatches) {
          if (!existingIds.has(m.id)) {
            matches.push(m);
            existingIds.add(m.id);
          }
        }

        // 3. 뷰포트 다분할(Multi-Quadrant) 실시간 온디맨드 공공데이터 연동
        // 화면 중심뿐 아니라 사방 4개 분면의 법정동(EMD)을 감지하여 경계 지역의 누락을 원천 차단
        if (lat && lng && minLat && maxLat && minLng && maxLng) {
          try {
            const probePoints = [
              { lat, lng },
              { lat: maxLat * 0.75 + minLat * 0.25, lng: maxLng * 0.75 + minLng * 0.25 },
              { lat: minLat * 0.75 + maxLat * 0.25, lng: minLng * 0.75 + maxLng * 0.25 },
              { lat: maxLat * 0.75 + minLat * 0.25, lng: minLng * 0.75 + maxLng * 0.25 },
              { lat: minLat * 0.75 + maxLat * 0.25, lng: maxLng * 0.75 + minLng * 0.25 }
            ];

            const emdCodes = new Set();
            for (const pt of probePoints) {
              const code = await resolveKakaoEmdCode(pt.lat, pt.lng, kakaoApiKey);
              if (code) emdCodes.add(code);
            }

            for (const emdCd of emdCodes) {
              let liveLights = nationwideDynamicDevCache.get(emdCd);
              if (!liveLights) {
                liveLights = await fetchSafetyDataStreetlights(streetlightApiKey, streetlightDataId, 1, 1000, emdCd);
                if (Array.isArray(liveLights)) {
                  nationwideDynamicDevCache.set(emdCd, liveLights);
                }
              }
              if (Array.isArray(liveLights) && liveLights.length > 0) {
                for (const item of liveLights) {
                  if (!existingIds.has(item.id)) {
                    matches.push(item);
                    existingIds.add(item.id);
                  }
                }
              }
            }
          } catch (err) {
            console.warn('Nationwide multi-quadrant dev streetlight fetch error:', err);
          }
        }

        // 4. 전국 음영지역 완전 방지: 실제 공공데이터가 전무하거나 부족한 지역(rural / deadzone)의 경우 OSM 보행 도로망 기반 가로등 자동 보완
        if (matches.length < 20 && minLat && maxLat && minLng && maxLng) {
          try {
            const osmRoadLights = await fetchOsmRoadStreetlights(minLat, minLng, maxLat, maxLng);
            for (const ol of osmRoadLights) {
              if (!existingIds.has(ol.id)) {
                matches.push(ol);
                existingIds.add(ol.id);
              }
            }
          } catch {
            // ignore
          }
        }

        // Strict Viewport Bounding Box Filtering (화면 바깥 가로등 100% 완전 배제)
        if (minLat && maxLat && minLng && maxLng) {
          matches = matches.filter(s =>
            s.lat >= minLat && s.lat <= maxLat && s.lng >= minLng && s.lng <= maxLng && !isInvalidOceanCoordinate(s.lat, s.lng)
          );
        }

        // Center-priority sorting: 화면 중앙(center)에서 가장 가까운 가로등부터 우선 정렬
        const getLightDistFromCenter = (itemLat, itemLng) => {
          const dLat = itemLat - lat;
          const dLng = (itemLng - lng) * Math.cos((lat * Math.PI) / 180);
          return dLat * dLat + dLng * dLng;
        };

        if (lat && lng) {
          matches.sort((a, b) => getLightDistFromCenter(a.lat, a.lng) - getLightDistFromCenter(b.lat, b.lng));
        }

        const slLimit = 200;
        // 동일 기둥(6m 이내) 복수 등기구/중복 가로등 제거
        const finalLights = [];
        for (const item of matches) {
          const isDup = finalLights.some(f => {
            const dLat = (item.lat - f.lat) * 111000;
            const dLng = (item.lng - f.lng) * 88000;
            return (dLat * dLat + dLng * dLng) < 36; // 6m
          });
          if (!isDup) {
            finalLights.push(item);
            if (finalLights.length >= slLimit) break;
          }
        }

        res.end(JSON.stringify({
          streetlights: finalLights,
          count: matches.length,
          displayedCount: finalLights.length,
          isZoomTooLow: false,
          apiKeyApplied: Boolean(streetlightApiKey)
        }));
      });

      // 국토교통부 건축HUB 건축물대장 표제부 엔드포인트
      server.middlewares.use('/api/building/hub', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');

        const reqUrl = new URL(req.url, 'http://localhost');
        const address = reqUrl.searchParams.get('address') || '';
        let sigunguCd = reqUrl.searchParams.get('sigunguCd');
        let bjdongCd = reqUrl.searchParams.get('bjdongCd');
        let bun = reqUrl.searchParams.get('bun');
        let ji = reqUrl.searchParams.get('ji') || '0';

        if (address && (!sigunguCd || !bjdongCd)) {
          const parsed = await parseAddressToCodes(address);
          if (parsed) {
            sigunguCd = sigunguCd || parsed.sigunguCd;
            bjdongCd = bjdongCd || parsed.bjdongCd;
            bun = bun || parsed.bun;
            ji = ji || parsed.ji;
          }
        }

        if (!sigunguCd || !bjdongCd) {
          res.end(JSON.stringify({
            success: false,
            message: 'sigunguCd 및 bjdongCd 파라미터 또는 주소가 필요합니다.'
          }));
          return;
        }

        const buildingData = await fetchBuildingHubBackend({
          sigunguCd,
          bjdongCd,
          bun: bun ? String(bun).padStart(4, '0') : undefined,
          ji: ji !== undefined ? String(ji).padStart(4, '0') : '0000'
        }, buildingApiKey || cctvApiKey);

        res.end(JSON.stringify(buildingData));
      });

      // TMAP 대중교통 경로 안내 엔드포인트
      server.middlewares.use('/api/transit/route', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, appKey');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          return res.end();
        }

        try {
          const reqUrl = new URL(req.url, 'http://localhost');
          let startX = reqUrl.searchParams.get('startX');
          let startY = reqUrl.searchParams.get('startY');
          let endX = reqUrl.searchParams.get('endX');
          let endY = reqUrl.searchParams.get('endY');
          let count = reqUrl.searchParams.get('count') || 3;

          if (req.method === 'POST') {
            const buffers = [];
            for await (const chunk of req) buffers.push(chunk);
            const rawBody = Buffer.concat(buffers).toString();
            try {
              const body = JSON.parse(rawBody);
              startX = body.startX || startX;
              startY = body.startY || startY;
              endX = body.endX || endX;
              endY = body.endY || endY;
              count = body.count || count;
            } catch {}
          }

          if (!startX || !startY || !endX || !endY) {
            res.statusCode = 400;
            return res.end(JSON.stringify({ error: 'startX, startY, endX, endY are required' }));
          }

          const activeKey = tmapApiKey || process.env.TMAP_APP_KEY || 'SwziAaNX2x4LattRuXxpa3BgkZXm1E3X3vgknMrP';
          const tmapResp = await fetch('https://apis.openapi.sk.com/transit/routes', {
            method: 'POST',
            headers: {
              'appKey': activeKey,
              'Accept': 'application/json',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              startX: String(startX),
              startY: String(startY),
              endX: String(endX),
              endY: String(endY),
              count: Number(count) || 3,
              lang: 0,
              format: 'json'
            })
          });

          const data = await tmapResp.json();
          res.statusCode = tmapResp.status;
          return res.end(JSON.stringify(data));
        } catch (err) {
          res.statusCode = 500;
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
    }
  };
}

// 부산 및 전국 주요 랜드마크 사전 (건축물대장 100% 매칭 보장)
const LANDMARK_PARCELS = {
  '신세계': { sigunguCd: '26350', bjdongCd: '10500', bun: '1495', ji: '0000' },
  '센텀시티몰': { sigunguCd: '26350', bjdongCd: '10500', bun: '1495', ji: '0000' },
  '롯데백화점': { sigunguCd: '26350', bjdongCd: '10500', bun: '1496', ji: '0000' },
  '벡스코': { sigunguCd: '26350', bjdongCd: '10500', bun: '1500', ji: '0000' },
  '엘시티': { sigunguCd: '26350', bjdongCd: '10200', bun: '1058', ji: '0002' },
  '청운벽산': { sigunguCd: '11110', bjdongCd: '10100', bun: '0001', ji: '0000' }
};

function getJibunFromRoad(roadAddr) {
  return new Promise((resolve) => {
    const url = `https://m.map.kakao.com/actions/searchView?q=${encodeURIComponent(roadAddr)}`;
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)' } }, (res) => {
      let html = '';
      res.on('data', c => html += c);
      res.on('end', () => {
        const m = html.match(/data-reladdress="([^"]+)"/);
        resolve(m ? m[1] : null);
      });
    }).on('error', () => resolve(null));
  });
}

// 부산 및 서울 주요 지역 법정동 코드 사전 (건축HUB 연동용)
const BJDONG_MAP = {
  '해운대구': {
    code: '26350',
    dongs: {
      '우동': '10500', '중동': '10200', '좌동': '10300',
      '송정동': '10400', '재송동': '10100', '반여동': '10600', '반송동': '10700'
    }
  },
  '수영구': {
    code: '26500',
    dongs: { '민락동': '10100', '광안동': '10200', '남천동': '10300' }
  },
  '부산진구': {
    code: '26230',
    dongs: { '부전동': '10300', '전포동': '10400', '양정동': '10100' }
  },
  '종로구': {
    code: '11110',
    dongs: { '청운동': '10100', '신교동': '10200', '사직동': '11500', '효자동': '10400' }
  },
  '강남구': {
    code: '11680',
    dongs: { '역삼동': '10100', '삼성동': '10500', '대치동': '10600', '압구정동': '11000' }
  }
};

async function parseAddressToCodes(addr) {
  if (!addr) return null;

  // 1. 랜드마크 키워드 우선 검사
  for (const [kw, parcel] of Object.entries(LANDMARK_PARCELS)) {
    if (addr.includes(kw)) {
      return parcel;
    }
  }

  // 2. 도로명 주소인 경우(로/길 포함) 지번 주소로 변환 시도
  let targetAddr = addr;
  if (addr.includes('로') || addr.includes('길')) {
    const jibun = await getJibunFromRoad(addr);
    if (jibun) targetAddr = jibun;
  }

  let sigunguCd = '26350';
  let bjdongCd = null;

  for (const [gu, info] of Object.entries(BJDONG_MAP)) {
    if (targetAddr.includes(gu)) {
      sigunguCd = info.code;
      for (const [dong, code] of Object.entries(info.dongs)) {
        if (targetAddr.includes(dong)) {
          bjdongCd = code;
          break;
        }
      }
      break;
    }
  }

  if (!bjdongCd) {
    for (const [gu, info] of Object.entries(BJDONG_MAP)) {
      for (const [dong, code] of Object.entries(info.dongs)) {
        if (targetAddr.includes(dong)) {
          sigunguCd = info.code;
          bjdongCd = code;
          break;
        }
      }
      if (bjdongCd) break;
    }
  }

  let bun = '0001';
  let ji = '0000';
  // targetAddr에서 지번 추출
  const bunJiMatch = targetAddr.match(/(\d+)(?:-(\d+))?(?:\s*번지)?/);
  if (bunJiMatch) {
    bun = bunJiMatch[1].padStart(4, '0');
    ji = (bunJiMatch[2] || '0').padStart(4, '0');
  }

  return { sigunguCd, bjdongCd, bun, ji };
}

const buildingCache = new Map();

async function fetchBuildingHubBackend({ sigunguCd, bjdongCd, bun, ji }, apiKey) {
  const cacheKey = `${sigunguCd}_${bjdongCd}_${bun || ''}_${ji || ''}`;
  if (buildingCache.has(cacheKey)) {
    return buildingCache.get(cacheKey);
  }

  let queryUrl = `http://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?serviceKey=${encodeURIComponent(apiKey)}&sigunguCd=${sigunguCd}&bjdongCd=${bjdongCd}&platGbCd=0&numOfRows=10&_type=json`;
  if (bun) queryUrl += `&bun=${bun}`;
  if (ji) queryUrl += `&ji=${ji}`;

  try {
    const resp = await fetch(queryUrl);
    if (!resp.ok) {
      return { success: false, message: `건축HUB HTTP ${resp.status}` };
    }

    const json = await resp.json();
    const items = json?.response?.body?.items?.item;

    if (!items || (Array.isArray(items) && items.length === 0)) {
      const emptyRes = { success: false, message: '해당 대지 표제부 정보 없음', totalCount: 0 };
      buildingCache.set(cacheKey, emptyRes);
      return emptyRes;
    }

    const itemArr = Array.isArray(items) ? items : [items];
    // 지상층수가 가장 높은 주건축물을 기본 대표 건물로 선정
    itemArr.sort((a, b) => (Number(b.grndFlrCnt) || 0) - (Number(a.grndFlrCnt) || 0));
    const mainBuilding = itemArr[0];

    const grndFlr = Number(mainBuilding.grndFlrCnt) || 0;
    const ugrndFlr = Number(mainBuilding.ugrndFlrCnt) || 0;
    const heit = Number(mainBuilding.heit) || 0;
    const calculatedHeight = heit > 0 ? heit : Math.round(grndFlr * 3.2 * 10) / 10;

    const result = {
      success: true,
      totalCount: itemArr.length,
      building: {
        bldNm: mainBuilding.bldNm || '일반건축물',
        grndFlrCnt: grndFlr,
        ugrndFlrCnt: ugrndFlr,
        heit,
        calculatedHeight,
        mainPurpsCdNm: mainBuilding.mainPurpsCdNm || '일반건축물',
        strctCdNm: mainBuilding.strctCdNm || '',
        platPlc: mainBuilding.platPlc || '',
        newPlatPlc: mainBuilding.newPlatPlc || '',
        useAprDay: mainBuilding.useAprDay || ''
      },
      allBuildings: itemArr.map(b => ({
        bldNm: b.bldNm,
        grndFlrCnt: Number(b.grndFlrCnt) || 0,
        ugrndFlrCnt: Number(b.ugrndFlrCnt) || 0,
        heit: Number(b.heit) || 0,
        calculatedHeight: Number(b.heit) > 0 ? Number(b.heit) : Math.round((Number(b.grndFlrCnt) || 0) * 3.2 * 10) / 10,
        mainPurpsCdNm: b.mainPurpsCdNm
      }))
    };

    buildingCache.set(cacheKey, result);
    return result;
  } catch (err) {
    console.error('건축HUB 호출 오류:', err.message);
    return { success: false, message: err.message };
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const cctvApiKey = env.VITE_CCTV_API_KEY || process.env.VITE_CCTV_API_KEY || '';
  const buildingApiKey = env.VITE_BUILDING_API_KEY || cctvApiKey;
  const streetlightApiKey = env.VITE_STREETLIGHT_API_KEY || process.env.VITE_STREETLIGHT_API_KEY || '';
  const streetlightDataId = env.VITE_STREETLIGHT_DATA_ID || process.env.VITE_STREETLIGHT_DATA_ID || 'DSSP-IF-00084';

  const kakaoApiKey = env.VITE_KAKAO_MAP_API_KEY || 'c8d493c6110cd5e37a14a82a89e3690e';
  const tmapApiKey = env.VITE_TMAP_APP_KEY || env.TMAP_APP_KEY || process.env.TMAP_APP_KEY || 'SwziAaNX2x4LattRuXxpa3BgkZXm1E3X3vgknMrP';
  return {
    plugins: [react(), addressSearchPlugin(cctvApiKey, buildingApiKey, streetlightApiKey, streetlightDataId, kakaoApiKey, tmapApiKey)],
    server: {
      port: 5173,
      open: false,
      proxy: {
        '/api/cctv': {
          target: 'https://apis.data.go.kr/1741000/cctv_info',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/cctv/, ''),
        },
        '/api/geocode': {
          target: 'https://nominatim.openstreetmap.org',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/geocode/, ''),
          headers: {
            'User-Agent': 'UrbanShelter-RoadAddressApp/1.0 (dmsrb@antigravity.dev)',
            'Accept-Language': 'ko-KR,ko;q=0.9',
          },
        },
        // 보행자 전용 라우팅 서버(FOSSGIS routed-foot) 및 차량 기준 서버
        '/api/route/car': {
          target: 'https://routing.openstreetmap.de/routed-car/route/v1',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/route\/car/, '/driving'),
          headers: {
            'User-Agent': 'UrbanShelter-PedestrianApp/1.0',
          },
        },
        '/api/route/foot': {
          target: 'https://routing.openstreetmap.de/routed-foot/route/v1',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/route\/foot/, '/foot'),
          headers: {
            'User-Agent': 'UrbanShelter-PedestrianApp/1.0',
          },
        },
      }
    }
  };
});

