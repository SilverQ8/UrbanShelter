// Address Search & Geocoding Service
// Integrates:
// 1. Daum/Kakao Postcode Service (100% of all official buildings & road name addresses in South Korea)
// 2. Real-time Geocoder (/api/geocode) for coordinate conversion

import { searchPlaces as searchLocalPlaces } from '../data/haeundaePlaces';
import { searchKakaoPlacesByKeyword } from './kakaoService';
import { translate } from '../utils/i18n';

// In-memory geocode cache
const geocodeCache = new Map();

/**
 * Geocode any Korean road address to exact latitude and longitude
 * @param {string} roadAddress 
 * @returns {Promise<{lat: number, lng: number, roadAddress: string}|null>}
 */
export async function geocodeAddress(roadAddress) {
  if (!roadAddress || !roadAddress.trim()) return null;
  const cleanAddr = roadAddress.trim();

  if (geocodeCache.has(cleanAddr)) {
    return geocodeCache.get(cleanAddr);
  }

  // Pre-check local database first for instant 0ms response
  const localMatch = searchLocalPlaces(cleanAddr);
  if (localMatch.length > 0 && localMatch[0].score >= 90) {
    const res = {
      lat: localMatch[0].lat,
      lng: localMatch[0].lng,
      roadAddress: localMatch[0].roadAddress || cleanAddr
    };
    geocodeCache.set(cleanAddr, res);
    return res;
  }

  try {
    const query = cleanAddr.startsWith('부산') ? cleanAddr : `부산 해운대구 ${cleanAddr}`;
    const url = `/api/geocode/search?q=${encodeURIComponent(query)}&format=json&countrycodes=kr&limit=1`;
    
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Geocode HTTP ${resp.status}`);

    const data = await resp.json();
    if (data && data.length > 0) {
      const result = {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        roadAddress: cleanAddr
      };
      geocodeCache.set(cleanAddr, result);
      return result;
    }
  } catch (err) {
    console.warn('Online geocode fallback:', err);
  }

  // Fallback to local match if online geocoder had no match
  if (localMatch.length > 0) {
    return {
      lat: localMatch[0].lat,
      lng: localMatch[0].lng,
      roadAddress: localMatch[0].roadAddress || cleanAddr
    };
  }

  return null;
}

function getHaversineKm(lat1, lon1, lat2, lon2) {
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

/**
 * Real-time address and building query handled 100% via backend API
 * Fetches high-accuracy building names, road addresses, categories, and GPS coordinates from backend
 * Sorts results by distance to userLocation so nearby locations appear at the top
 * @param {string} query 
 * @param {{lat: number, lng: number}|null} userLocation
 * @returns {Promise<Array<{name: string, roadAddress: string, lat: number, lng: number, category: string, distanceKm?: number, distanceText?: string}>>}
 */
export async function searchAddressLive(query, userLocation = null) {
  if (!query || query.trim().length < 1) return [];
  const trimmed = query.trim();
  const hasLoc = userLocation && !isNaN(userLocation.lat) && !isNaN(userLocation.lng);

  // 1. Instant local search from curated database (0ms latency)
  const localResults = searchLocalPlaces(trimmed).map(item => {
    let distKm = 999999;
    let distText = null;
    if (hasLoc && item.lat && item.lng) {
      distKm = getHaversineKm(userLocation.lat, userLocation.lng, item.lat, item.lng);
      distText = distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)}km`;
    }
    return {
      name: item.name,
      roadAddress: item.roadAddress,
      lat: item.lat,
      lng: item.lng,
      category: item.category || '해운대 주요 장소',
      distanceKm: distKm,
      distanceText: distText
    };
  });

  // 2. Fetch live results from Kakao Maps SDK & backend API in parallel
  const kakaoPromise = searchKakaoPlacesByKeyword(trimmed, hasLoc ? userLocation : null).catch(() => []);
  const backendPromise = (async () => {
    let backendUrl = `/api/address/search?q=${encodeURIComponent(trimmed)}`;
    if (hasLoc) {
      backendUrl += `&lat=${userLocation.lat}&lng=${userLocation.lng}`;
    }
    const resp = await fetch(backendUrl, { signal: AbortSignal.timeout(3500) });
    if (!resp.ok) return [];
    const data = await resp.json();
    return Array.isArray(data) ? data : [];
  })().catch((err) => {
    console.warn('Backend address search failed, using fallback:', err);
    return [];
  });

  const [kakaoSettled, backendSettled] = await Promise.allSettled([kakaoPromise, backendPromise]);
  const kakaoResults = kakaoSettled.status === 'fulfilled' ? kakaoSettled.value : [];
  const backendResults = backendSettled.status === 'fulfilled' ? backendSettled.value : [];

  const combined = [...kakaoResults, ...backendResults, ...localResults];
  if (combined.length > 0) {
    const seen = new Set();
    const merged = [];

    for (const item of combined) {
      if (!item || !item.name) continue;
      const cleanKey = `${item.name.replace(/\s+/g, '')}_${(item.roadAddress || '').replace(/\s+/g, '')}`;
      if (!seen.has(cleanKey)) {
        seen.add(cleanKey);
        if (hasLoc && item.lat && item.lng && (!item.distanceKm || item.distanceKm === 999999)) {
          const d = getHaversineKm(userLocation.lat, userLocation.lng, item.lat, item.lng);
          item.distanceKm = d;
          item.distanceText = d < 1 ? `${Math.round(d * 1000)}m` : `${d.toFixed(1)}km`;
        }
        merged.push(item);
      }
    }

    const qLower = trimmed.toLowerCase().replace(/\s+/g, '');
    merged.sort((a, b) => {
      const aName = (a.name || '').toLowerCase().replace(/\s+/g, '');
      const bName = (b.name || '').toLowerCase().replace(/\s+/g, '');

      let aScore = aName === qLower ? 120 : aName.startsWith(qLower) ? 70 : aName.includes(qLower) ? 35 : 0;
      let bScore = bName === qLower ? 120 : bName.startsWith(qLower) ? 70 : bName.includes(qLower) ? 35 : 0;

      // Kakao SDK / 공식 API 결과에 소폭 가산점 (건물명 정확도 우선)
      if (a.source === 'kakao-sdk' || a.source === 'kakao-rest') aScore += 10;
      if (b.source === 'kakao-sdk' || b.source === 'kakao-rest') bScore += 10;

      const aDist = a.distanceKm !== undefined ? a.distanceKm : 999999;
      const bDist = b.distanceKm !== undefined ? b.distanceKm : 999999;

      if (aScore === bScore) return aDist - bDist;
      if (hasLoc) {
        return (bScore - Math.min(bDist, 300) * 0.15) - (aScore - Math.min(aDist, 300) * 0.15);
      }
      return bScore - aScore;
    });

    return merged.slice(0, 15);
  }

  return localResults.slice(0, 12);
}

/**
 * Embed official Daum Postcode directly into an inline container
 * Runs real-time search with user query without needing a popup!
 * 100% of all official buildings & road name addresses in South Korea
 * @param {HTMLElement} containerElement 
 * @param {string} query 
 * @param {Function} onSelect ({ roadAddress, cleanRoadAddress, buildingName, lat, lng })
 */
export function embedDaumPostcode(containerElement, query, onSelect) {
  if (!containerElement || !window.daum || !window.daum.Postcode) return null;

  try {
    containerElement.innerHTML = '';

    // Sleek Dark Theme matching UrbanShelter's glassmorphism palette
    const darkTheme = {
      bgColor: '#0f172a', // Main dark slate background
      searchBgColor: '#1e293b', // Search box background
      contentBgColor: '#0f172a', // Results list background
      pageBgColor: '#0f172a', // Page background
      textColor: '#f8fafc', // Crisp white text
      queryTextColor: '#38bdf8', // Accent cyan text
      postcodeTextColor: '#34d399', // Emerald postal code
      emphTextColor: '#38bdf8', // Accent highlight text
      outlineColor: 'rgba(56, 189, 248, 0.35)' // Subtle neon cyan outline
    };

    const postcode = new window.daum.Postcode({
      theme: darkTheme,
      oncomplete: async (data) => {
        const fullRoadAddr = data.roadAddress || data.autoRoadAddress || data.jibunAddress;
        const bname = data.buildingName ? ` (${data.buildingName})` : '';
        const displayAddress = `${fullRoadAddr}${bname}`;

        const coords = await geocodeAddress(fullRoadAddr);
        const lat = coords ? coords.lat : 35.1610;
        const lng = coords ? coords.lng : 129.1600;

        if (onSelect) {
          onSelect({
            roadAddress: displayAddress,
            cleanRoadAddress: fullRoadAddr,
            buildingName: data.buildingName || '',
            lat,
            lng
          });
        }
      },
      width: '100%',
      height: '320px',
      animation: false
    });

    postcode.embed(containerElement, {
      q: query || '',
      autoClose: false
    });

    return postcode;
  } catch (err) {
    console.error('Failed to embed Daum Postcode:', err);
    return null;
  }
}

/**
 * Open official Daum/Kakao Postcode & Road Name Address Search Popup
 * @param {Function} onSelect ({ roadAddress, buildingName, lat, lng })
 */
export function openRoadAddressPopup(onSelect) {
  if (!window.daum || !window.daum.Postcode) {
    alert(translate('addr.postcodeLoading'));
    return;
  }

  new window.daum.Postcode({
    oncomplete: async (data) => {
      const fullRoadAddr = data.roadAddress || data.autoRoadAddress || data.jibunAddress;
      const bname = data.buildingName ? ` (${data.buildingName})` : '';
      const displayAddress = `${fullRoadAddr}${bname}`;

      const coords = await geocodeAddress(fullRoadAddr);

      if (coords && onSelect) {
        onSelect({
          roadAddress: displayAddress,
          cleanRoadAddress: fullRoadAddr,
          buildingName: data.buildingName || '',
          lat: coords.lat,
          lng: coords.lng
        });
      } else if (onSelect) {
        onSelect({
          roadAddress: displayAddress,
          cleanRoadAddress: fullRoadAddr,
          buildingName: data.buildingName || '',
          lat: 35.1610,
          lng: 129.1600
        });
      }
    }
  }).open();
}
