import { getSupabase } from '../_lib/supabase.js';
import { isInvalidOceanCoordinate } from '../_lib/geo.js';
import { getCctvCache, resolveNearestDistrict } from '../_lib/data.js';

const DEFAULT_CCTV_API_KEY = 'e31f1e8d7998a124bcc6e5e00fc8c0168c81a4af103391596998396af3c1baec';
const KAKAO_KEY = process.env.VITE_KAKAO_MAP_API_KEY || 'c8d493c6110cd5e37a14a82a89e3690e';
const KAKAO_HEADERS = {
  Authorization: `KakaoAK ${KAKAO_KEY}`,
  KA: 'sdk/1.0.0 os/javascript lang/ko-KR device/pc origin/http://localhost:5173'
};

const harvestedCctvPool = new Map();

async function resolveKakaoLocalRegion(lat, lng) {
  try {
    const url = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${encodeURIComponent(lng)}&y=${encodeURIComponent(lat)}`;
    const resp = await fetch(url, { headers: KAKAO_HEADERS, signal: AbortSignal.timeout(1200) });
    if (!resp.ok) return null;
    const json = await resp.json();
    const doc = json?.documents?.[0];
    if (!doc) return null;
    return {
      sido: doc.address?.region_1depth_name || '',
      sigungu: doc.address?.region_2depth_name || '',
      dong: doc.address?.region_3depth_name || '',
      roadName: doc.road_address?.road_name || ''
    };
  } catch {
    return null;
  }
}

async function fetchGovCctvsSmart(lat, lng, apiKey, regionInfo) {
  const districtInfo = resolveNearestDistrict(lat, lng);
  if (!apiKey) return [];

  const districtName = regionInfo?.sigungu || districtInfo?.query || districtInfo?.name || '';
  const roadName = regionInfo?.roadName || '';
  const dongName = regionInfo?.dong || '';

  const queries = [];
  if (roadName) {
    queries.push({ 'cond[LCTN_ROAD_NM_ADDR::LIKE]': roadName });
  }
  if (dongName) {
    queries.push({ 'cond[LCTN_LOTNO_ADDR::LIKE]': dongName });
  }
  if (districtName) {
    queries.push({ 'cond[LCTN_ROAD_NM_ADDR::LIKE]': districtName });
    queries.push({ 'cond[MNG_INST_NM::LIKE]': districtName });
  }

  if (queries.length === 0) return [];

  const results = [];
  const seenIds = new Set();

  const responses = await Promise.allSettled(
    queries.slice(0, 4).map(async (qParams) => {
      const params = new URLSearchParams({
        serviceKey: apiKey,
        pageNo: '1',
        numOfRows: '200',
        returnType: 'JSON',
        ...qParams
      });
      const resp = await fetch(`https://apis.data.go.kr/1741000/cctv_info/info?${params.toString()}`, {
        signal: AbortSignal.timeout(1800)
      });
      if (!resp.ok) return [];
      const json = await resp.json();
      const raw = json?.response?.body?.items?.item;
      return Array.isArray(raw) ? raw : (raw ? [raw] : []);
    })
  );

  for (const res of responses) {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
    for (const it of res.value) {
      const itemLat = parseFloat(it.WGS84_LAT);
      const itemLng = parseFloat(it.WGS84_LOT);
      if (isInvalidOceanCoordinate(itemLat, itemLng)) continue;

      const addr = it.LCTN_ROAD_NM_ADDR || it.LCTN_LOTNO_ADDR || '';
      const mngNo = it.MNG_NO || `${itemLat.toFixed(5)}_${itemLng.toFixed(5)}`;
      const cctvId = `CCTV_REAL_${mngNo}`;

      if (!seenIds.has(cctvId)) {
        seenIds.add(cctvId);
        const itemObj = {
          cctv_id: cctvId,
          id: cctvId,
          name: addr ? `${addr} 방범 CCTV` : `${districtName || '도심'} 방범 CCTV`,
          address: addr,
          lat: itemLat,
          lng: itemLng,
          purpose: it.INSTL_PRPS_SE_NM || '생활방범',
          cameraCount: parseInt(it.CAM_CNTOM || '1', 10) || 1,
          camera_count: parseInt(it.CAM_CNTOM || '1', 10) || 1,
          manager: it.MNG_INST_NM || `${districtName || '지자체'} 관할기관`,
          radius: 20
        };
        results.push(itemObj);
        harvestedCctvPool.set(cctvId, itemObj);
      }
    }
  }

  return results;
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
      cctvs: [],
      count: 0,
      isZoomTooLow: true,
      minZoomRequired: 14,
      message: '축척 14 이상 확대 시 표시됩니다.'
    });
  }

  const inBox = (c) =>
    c.lat >= minLat && c.lat <= maxLat && c.lng >= minLng && c.lng <= maxLng && !isInvalidOceanCoordinate(c.lat, c.lng);

  const matchMap = new Map();

  // 1. 로컬 기본 캐시 & 메모리 수확 풀에서 현재 뷰포트 내 CCTV 즉시 조회
  const cctvCache = getCctvCache();
  for (const c of cctvCache) {
    if (inBox(c)) matchMap.set(c.id, c);
  }
  for (const c of harvestedCctvPool.values()) {
    if (inBox(c)) matchMap.set(c.id, c);
  }

  // 2. Supabase (활성화된 경우)
  const supabase = getSupabase();
  if (supabase && matchMap.size < 15 && minLat && maxLat && minLng && maxLng) {
    try {
      const { data: supaCctvs } = await supabase
        .from('cctv_locations')
        .select('cctv_id, name, address, lat, lng, purpose, camera_count, manager')
        .gte('lat', minLat)
        .lte('lat', maxLat)
        .gte('lng', minLng)
        .lte('lng', maxLng)
        .limit(300);
      if (supaCctvs && supaCctvs.length > 0) {
        for (const c of supaCctvs) {
          matchMap.set(c.cctv_id, {
            id: c.cctv_id,
            name: c.name,
            address: c.address,
            lat: c.lat,
            lng: c.lng,
            purpose: c.purpose,
            cameraCount: c.camera_count,
            manager: c.manager,
            radius: 20
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. 현재 뷰포트 내 CCTV가 부족하면 전국 동/도로명 기반 공공데이터 API 조회 (실제 공공데이터만 사용)
  const cctvApiKey = process.env.VITE_CCTV_API_KEY || process.env.CCTV_API_KEY || DEFAULT_CCTV_API_KEY;
  if (matchMap.size < 10 && lat && lng) {
    const regionInfo = await resolveKakaoLocalRegion(lat, lng);
    try {
      const govItems = await fetchGovCctvsSmart(lat, lng, cctvApiKey, regionInfo);
      if (Array.isArray(govItems)) {
        for (const item of govItems) {
          if (inBox(item) && !matchMap.has(item.id)) {
            matchMap.set(item.id, item);
          }
        }
      }
    } catch (err) {
      console.warn('Gov CCTV fetch error:', err);
    }
  }

  let matches = Array.from(matchMap.values());

  // 화면 중앙 거리순 정렬
  const getDistFromCenter = (itemLat, itemLng) => {
    const dLat = itemLat - lat;
    const dLng = (itemLng - lng) * Math.cos((lat * Math.PI) / 180);
    return dLat * dLat + dLng * dLng;
  };

  if (lat && lng) {
    matches.sort((a, b) => getDistFromCenter(a.lat, a.lng) - getDistFromCenter(b.lat, b.lng));
  }

  const cctvLimit = zoom >= 17 ? 50 : 35;
  const finalCctvs = matches.slice(0, cctvLimit);

  return res.status(200).json({
    cctvs: finalCctvs,
    count: matches.length,
    displayedCount: finalCctvs.length,
    isZoomTooLow: false
  });
}
