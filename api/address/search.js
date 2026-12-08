
async function fetchKakaoRestSearch(query, lat, lng) {
  const restKey = process.env.KAKAO_REST_API_KEY;
  if (!restKey) return [];
  try {
    let url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=15`;
    if (!isNaN(lat) && !isNaN(lng)) {
      url += `&y=${lat}&x=${lng}`;
    }
    const resp = await fetch(url, {
      headers: { Authorization: `KakaoAK ${restKey}` },
      signal: AbortSignal.timeout(3000)
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.documents || []).map((doc) => ({
      name: doc.place_name,
      roadAddress: doc.road_address_name || doc.address_name || doc.place_name,
      category: doc.category_group_name || doc.category_name?.split('>').pop()?.trim() || '건물·장소',
      lat: parseFloat(doc.y),
      lng: parseFloat(doc.x),
      source: 'kakao-rest'
    })).filter((d) => d.name && !isNaN(d.lat) && !isNaN(d.lng));
  } catch {
    return [];
  }
}

async function fetchTmapPoiSearch(query, lat, lng) {
  const appKey = process.env.TMAP_APP_KEY || process.env.VITE_TMAP_APP_KEY;
  if (!appKey) return [];
  try {
    let url = `https://apis.openapi.sk.com/tmap/pois?version=1&searchKeyword=${encodeURIComponent(query)}&resCoordType=WGS84GEO&reqCoordType=WGS84GEO&count=15`;
    if (!isNaN(lat) && !isNaN(lng)) {
      url += `&centerLat=${lat}&centerLon=${lng}&searchtypCd=A`;
    }
    const resp = await fetch(url, {
      headers: { appKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(3000)
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const pois = data?.searchPoiInfo?.pois?.poi || [];
    return pois.map((p) => {
      const roadAddr = [p.upperAddrName, p.middleAddrName, p.roadName, p.buildingNo1 && p.buildingNo2 && p.buildingNo2 !== '0' ? `${p.buildingNo1}-${p.buildingNo2}` : p.buildingNo1]
        .filter(Boolean)
        .join(' ')
        .trim();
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
  } catch {
    return [];
  }
}

async function fetchNominatimSearch(query) {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=kr&limit=12&addressdetails=1&accept-language=ko`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'UrbanShelter-App/1.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    if (!Array.isArray(data)) return [];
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
  } catch {
    return [];
  }
}

async function fetchAddressBackend(query, lat, lng) {
  const kakaoItems = await fetchKakaoRestSearch(query, lat, lng);
  if (kakaoItems.length > 0) return kakaoItems;

  const tmapItems = await fetchTmapPoiSearch(query, lat, lng);
  if (tmapItems.length > 0) return tmapItems;

  return await fetchNominatimSearch(query);
}

function calcDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 999999;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const q = req.query.q || '';
  if (!q || !q.trim()) {
    return res.status(200).json([]);
  }

  const queryTrimmed = q.trim();
  const rawLat = parseFloat(req.query.lat);
  const rawLng = parseFloat(req.query.lng);
  const hasUserLoc = !isNaN(rawLat) && !isNaN(rawLng);

  let items = await fetchAddressBackend(queryTrimmed, rawLat, rawLng);

  if (hasUserLoc && items.length > 0) {
    items = items.map((item) => {
      if (item.lat && item.lng) {
        const distKm = calcDistanceKm(rawLat, rawLng, item.lat, item.lng);
        return {
          ...item,
          distanceKm: parseFloat(distKm.toFixed(2)),
          distanceText: distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)}km`
        };
      }
      return item;
    });

    // 거리 및 질의 일치도 기반 정렬: 현재 위치에 가까운 장소 상단 배치
    const qLower = queryTrimmed.toLowerCase();
    items.sort((a, b) => {
      const aName = (a.name || '').toLowerCase();
      const bName = (b.name || '').toLowerCase();

      let aScore = 0;
      let bScore = 0;

      if (aName === qLower) aScore += 100;
      else if (aName.startsWith(qLower)) aScore += 50;

      if (bName === qLower) bScore += 100;
      else if (bName.startsWith(qLower)) bScore += 50;

      const aDist = a.distanceKm !== undefined ? a.distanceKm : 999999;
      const bDist = b.distanceKm !== undefined ? b.distanceKm : 999999;

      // 같은 급의 일치도면 가까운 순서로 정렬
      if (aScore === bScore) {
        return aDist - bDist;
      }

      // 일치도가 약간 달라도 거리가 훨씬 가까우면(예: 수백km 차이) 가까운 곳 우선
      return (bScore - bDist * 0.15) - (aScore - aDist * 0.15);
    });
  }

  return res.status(200).json(items.slice(0, 15));
}
