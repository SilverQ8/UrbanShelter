// 거리 표기 유틸: 1km 이상은 km(소수점 최대 2자리), 미만은 m 단위로 표시한다.
import { getLang, translate } from './i18n';

export function formatDistanceParts(meters) {
  const m = Math.abs(Number(meters) || 0);
  if (m >= 1000) {
    return { value: String(Number((m / 1000).toFixed(2))), unit: 'km' };
  }
  return { value: String(Number(m.toFixed(2))), unit: 'm' };
}

export function formatDistance(meters) {
  const { value, unit } = formatDistanceParts(meters);
  return `${value}${unit}`;
}

// 시간 표기 유틸: 60분 미만은 "19분"/"19 min", 60분은 "1시간"/"1h", 65분은 "1시간 5분"/"1h 5 min"처럼 자연스럽게 표시한다.
export function formatDurationParts(minutes, langOverride = null) {
  const lang = langOverride === 'en' || langOverride === 'ko' ? langOverride : getLang();
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total >= 60) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (m === 0) {
      return { value: `${h}`, unit: translate('unit.hour', null, lang) };
    }
    return {
      value: translate('unit.hourMin', { h, m }, lang),
      unit: translate('unit.minute', null, lang)
    };
  }
  return { value: String(total), unit: translate('unit.minute', null, lang) };
}

export function formatDuration(minutes, langOverride = null) {
  const lang = langOverride === 'en' || langOverride === 'ko' ? langOverride : getLang();
  const { value, unit } = formatDurationParts(minutes, lang);
  if (lang === 'en' && unit === 'min') {
    return `${value} ${unit}`;
  }
  return `${value}${unit}`;
}
