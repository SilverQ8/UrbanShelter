import proj4 from 'proj4';
import { getSupabase } from '../_lib/supabase.js';
import { isInvalidOceanCoordinate } from '../_lib/geo.js';
import { getStreetlightCache } from '../_lib/data.js';

const KAKAO_KEY = process.env.VITE_KAKAO_MAP_API_KEY || 'c8d493c6110cd5e37a14a82a89e3690e';
const KAKAO_HEADERS = {
  Authorization: `KakaoAK ${KAKAO_KEY}`,
  KA: 'sdk/1.0.0 os/javascript lang/ko-KR device/pc origin/http://localhost:5173'
};
const SAFETY_API_KEY = process.env.VITE_STREETLIGHT_API_KEY || '1H310859JSVJG543';
const nationwideDynamicCache = new Map();

async function resolveEmdCode(lat, lng) {
  try {
    const url = `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${encodeURIComponent(lng)}&y=${encodeURIComponent(lat)}`;
    const resp = await fetch(url, { headers: KAKAO_HEADERS, signal: AbortSignal.timeout(1200) });
    if (!resp.ok) return null;
    const json = await resp.json();
    const bDoc = json?.documents?.find(x => x.region_type === 'B');
    if (!bDoc?.code) return null;
    return {
      emdCd: bDoc.code.slice(0, 8),
      addressName: bDoc.address_name,
      dong: bDoc.region_3depth_name
    };
  } catch {
    return null;
  }
}

async function fetchNationwideStreetlightsByEmd(emdCd, dongName) {
  if (nationwideDynamicCache.has(emdCd)) {
    return nationwideDynamicCache.get(emdCd);
  }

  const items = [];
  try {
    const params = new URLSearchParams({
      serviceKey: SAFETY_API_KEY,
      pageNo: '1',
      numOfRows: '1000',
      returnType: 'json',
      emdCd
    });
    const url = `https://www.safetydata.go.kr/V2/api/DSSP-IF-00084?${params.toString()}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = await res.json();
      const body = data.body || [];
      for (const it of body) {
        if (!it.XMAP_CRTS || !it.YMAP_CRTS) continue;
        const [lng, lat] = proj4('EPSG:3857', 'EPSG:4326', [parseFloat(it.XMAP_CRTS), parseFloat(it.YMAP_CRTS)]);
        if (isNaN(lat) || isNaN(lng) || isInvalidOceanCoordinate(lat, lng)) continue;

        const roadAddr = it.ROAD_NM_ADDR || it.ADDR || '';
        items.push({
          id: `SL_SAFETY_${it.SN || `${lat.toFixed(5)}_${lng.toFixed(5)}`}`,
          name: roadAddr ? `${roadAddr} 안심가로등` : `${dongName || '도심'} 안심가로등`,
          address: roadAddr || dongName || '',
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          type: 'smart_led',
          lumens: 7500,
          radius: 15,
          manager: it.FCLT_GVMNFC_NM || '관할 지자체 도로관리청'
        });
      }
    }
  } catch (err) {
    console.warn(`[DSSP] ${emdCd} fetch error:`, err.message);
  }

  nationwideDynamicCache.set(emdCd, items);
  return items;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');

  const zoom = parseInt(req.query.zoom || '16', 10);
  const minLat = parseFloat(req.query.minLat || '0');
  const maxLat = parseFloat(req.query.maxLat || '0');
  const minLng = parseFloat(req.query.minLng || '0');
  const maxLng = parseFloat(req.query.maxLng || '0');
  const lat = parseFloat(req.query.lat || '0') || (minLat + maxLat) / 2;
  const lng = parseFloat(req.query.lng || '0') || (minLng + maxLng) / 2;

  if (zoom < 14) {
    return res.status(200).json({
      streetlights: [],
      count: 0,
      isZoomTooLow: true,
      minZoomRequired: 14,
      message: '축척 14 이상 확대 시 표시됩니다.'
    });
  }

  let matches = [];
  const supabase = getSupabase();

  // 1. Supabase Cloud Database 조회 (활성화된 경우)
  if (supabase && minLat && maxLat && minLng && maxLng) {
    try {
      const { data: supaLights } = await supabase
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

  // 2. 로컬 캐시 조회 (부산광역시 39,348개 실제 공공 가로등 데이터셋)
  const slCache = getStreetlightCache();
  const localMatches = slCache.filter(s =>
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
  // 화면 중심 및 사방 4개 분면의 법정동(EMD)을 감지하여 행정 경계 지역의 누락을 원천 방지
  if (lat && lng && minLat && maxLat && minLng && maxLng) {
    try {
      const probePoints = [
        { lat, lng },
        { lat: maxLat * 0.75 + minLat * 0.25, lng: maxLng * 0.75 + minLng * 0.25 },
        { lat: minLat * 0.75 + maxLat * 0.25, lng: minLng * 0.75 + maxLng * 0.25 },
        { lat: maxLat * 0.75 + minLat * 0.25, lng: minLng * 0.75 + maxLng * 0.25 },
        { lat: minLat * 0.75 + maxLat * 0.25, lng: maxLng * 0.75 + minLng * 0.25 }
      ];

      const emdCodes = new Map();
      const resolvedList = await Promise.all(probePoints.map(p => resolveEmdCode(p.lat, p.lng)));
      for (const reg of resolvedList) {
        if (reg?.emdCd && !emdCodes.has(reg.emdCd)) {
          emdCodes.set(reg.emdCd, reg.dong);
        }
      }

      for (const [emdCd, dongName] of emdCodes) {
        const liveLights = await fetchNationwideStreetlightsByEmd(emdCd, dongName);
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
      console.warn('Nationwide multi-quadrant live streetlight fetch error:', err);
    }
  }

  // Strict Viewport Bounding Box Filtering (실제 공공데이터만 반환)
  if (minLat && maxLat && minLng && maxLng) {
    matches = matches.filter(s =>
      s.lat >= minLat && s.lat <= maxLat && s.lng >= minLng && s.lng <= maxLng && !isInvalidOceanCoordinate(s.lat, s.lng)
    );
  }

  // 화면 중앙 거리순 정렬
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

  return res.status(200).json({
    streetlights: finalLights,
    count: matches.length,
    displayedCount: finalLights.length,
    isZoomTooLow: false
  });
}
