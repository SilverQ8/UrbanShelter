import React from 'react';
import { getModeLabel, getWeatherLabel } from '../utils/autoRouting';
import { useLanguage } from '../contexts/LanguageContext';

const MODE_EMOJI = { standard: '🧭', shade: '☀️', night: '🌙', rain: '☂️' };

export default function AutoBanner({ weather, mode, isAuto, reason, onResetAuto, isCar = false }) {
  const { lang, t } = useLanguage();

  if (isCar) {
    return (
      <div className="glass-panel auto-banner" role="status">
        <span className="auto-banner-icon" aria-hidden="true">🚗</span>
        <div className="auto-banner-text">
          <strong>{t('autoBanner.carTitle')}</strong>
          <span>{t('autoBanner.carSub')}</span>
        </div>
      </div>
    );
  }

  const emoji = weather?.isRaining ? '🌧️' : weather?.isSnowing ? '❄️' : MODE_EMOJI[mode];

  const getWeatherHeadline = () => {
    if (!weather) return t('weather.checking');
    const wLabel = getWeatherLabel(weather, lang);
    const tempPart = `${Math.round(weather.temperature)}°C (${t('weather.apparent')} ${Math.round(weather.apparent)}°C)`;
    if (weather.isRaining || weather.isSnowing) {
      const precipPart = weather.precipitation > 0
        ? ` · ${t('weather.precip')} ${Number(weather.precipitation.toFixed(1))}mm/h`
        : '';
      return `${wLabel}${precipPart} · ${tempPart}`;
    }
    return `${wLabel} ${tempPart}`;
  };

  return (
    <div className="glass-panel auto-banner" role="status" aria-live="polite">
      <span className="auto-banner-icon" aria-hidden="true">{emoji}</span>
      <div className="auto-banner-text">
        <strong>
          {getWeatherHeadline()}
          {' · '}
          {getModeLabel(mode, lang)}
        </strong>
      </div>
      {!isAuto && (
        <button type="button" className="auto-banner-reset" onClick={onResetAuto}>
          {t('autoBanner.resetBtn')}
        </button>
      )}
    </div>
  );
}
