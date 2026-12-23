// 날씨·시간대에 따라 경로 모드를 자동으로 고른다.
import { getDefaultMode } from './profile';
import { translate } from './i18n';

export const HEAT_APPARENT_TEMP = 28; // 체감온도(℃) 이상이면 그늘 경로
export const HEAT_UV_INDEX = 6; // 낮 자외선 지수 이상이면 그늘 경로

export function getWeatherLabel(weather, lang) {
  if (!weather) return translate('weather.checking', null, lang);
  if (weather.labelKey) return translate(weather.labelKey, null, lang);
  return weather.label || translate('weather.default', null, lang);
}

export function decideAutoMode(weather, needs, lang = null) {
  if (!weather) {
    return { mode: getDefaultMode(needs), reason: translate('mode.autoReason.noWeather', null, lang) };
  }
  if (!weather.isDay) {
    return { mode: 'night', reason: translate('mode.autoReason.night', null, lang) };
  }
  if (weather.isRaining || weather.isSnowing) {
    const amountText = weather.precipitation > 0
      ? translate('mode.autoReason.rainAmount', { mm: Number(weather.precipitation.toFixed(1)) }, lang)
      : '';
    return {
      mode: 'rain',
      reason: translate('mode.autoReason.rain', { label: getWeatherLabel(weather, lang), amount: amountText }, lang)
    };
  }
  if (weather.apparent >= HEAT_APPARENT_TEMP || weather.uv >= HEAT_UV_INDEX) {
    return { mode: 'shade', reason: translate('mode.autoReason.shade', null, lang) };
  }
  return { mode: 'standard', reason: translate('mode.autoReason.standard', null, lang) };
}

export const MODE_LABELS = {
  standard: '가장 짧은 길',
  shade: '폭염 그늘',
  night: '야간 안심',
  rain: '악천후 안심'
};

export function getModeLabel(mode, lang) {
  return translate(`mode.${mode}`, null, lang);
}
