import React from 'react';
import { Moon, Sun, SunMoon, Settings, Box, Map as MapIcon, CircleHelp, SunMedium } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export default function Header({
  onOpenSettings,
  onOpenHelp,
  viewMode,
  setViewMode,
  mapThemeSetting = 'auto',
  setMapThemeSetting,
  sunPos,
  simulatedHour,
  isLiveTime = true,
  onResetLive,
  poiSlot = null
}) {
  const { toggleLang, t } = useLanguage();
  const formattedHour = `${String(Math.floor(simulatedHour)).padStart(2, '0')}:${String(Math.round((simulatedHour % 1) * 60)).padStart(2, '0')}`;
  const themeLabel = t(`header.theme.${mapThemeSetting}`);

  return (
    <header className="app-header">
      <div className="brand-section">
        <img className="brand-logo-img" src="/logo.svg" alt={t('app.brand')} />
        <div className="brand-title-wrap">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 className="brand-title">{t('app.brand')}</h1>
          </div>
          <span className="brand-tagline">
            {t('app.tagline')}
          </span>
        </div>
      </div>

      <div className="header-actions">
        {/* 주변 장소 POI (독립 좌표가 아닌 액션 바 내부 첫 번째 버튼으로 자동 정렬) */}
        {poiSlot}

        {/* Real-time Sun Condition Quick Pill */}
        {sunPos && !isLiveTime && (
          <button type="button" onClick={onResetLive} title={t('header.resetLive')} aria-label={t('header.resetLive')} style={{
            cursor: 'pointer',
            fontFamily: 'inherit',
            color: 'inherit',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 10px',
            borderRadius: '8px',
            background: 'rgba(15, 23, 42, 0.65)',
            border: '1px solid rgba(255,255,255,0.08)',
            fontSize: '0.74rem'
          }}>
            <SunMedium size={13} color="#f59e0b" />
            <span style={{ color: 'var(--text-muted)' }}>{t('header.preview')}</span>
            <strong style={{ color: '#f59e0b' }}>{formattedHour}</strong>
            <span style={{ color: 'var(--text-dim)' }}>|</span>
            <span style={{ color: 'var(--text-main)', fontSize: '0.72rem' }}>
              {sunPos.isDaylight
                ? t('sun.altitudeShort', { deg: sunPos.altitudeDeg, uv: sunPos.uvEstimate })
                : t('sun.noSun')}
            </span>
            <span style={{ color: 'var(--text-dim)' }}>✕</span>
          </button>
        )}

        {/* 언어 전환 (한국어 / English) */}
        <button
          type="button"
          className="reset-btn lang-toggle-btn"
          onClick={toggleLang}
          title={t('lang.switchTitle')}
          aria-label={t('lang.switchTitle')}
        >
          {t('lang.switchBtn')}
        </button>

        {/* 2D / 3D 지도 전환 */}
        <button
          className="reset-btn"
          onClick={() => setViewMode(viewMode === '3d' ? '2d' : '3d')}
          title={viewMode === '3d' ? t('header.to2d') : t('header.to3d')}
          aria-label={viewMode === '3d' ? t('header.to2d') : t('header.to3d')}
          aria-pressed={viewMode === '3d'}
        >
          {viewMode === '3d' ? <MapIcon size={18} color="#38bdf8" /> : <Box size={18} color="#10b981" />}
        </button>

        {/* Map Theme Toggle */}
        <button
          className="reset-btn"
          onClick={() => setMapThemeSetting({ auto: 'light', light: 'dark', dark: 'auto' }[mapThemeSetting])}
          title={t('header.themeTitle', { theme: themeLabel })}
          aria-label={t('header.themeLabel', { theme: themeLabel })}
        >
          {mapThemeSetting === 'auto' ? <SunMoon size={18} color="#a78bfa" /> : mapThemeSetting === 'light' ? <Sun size={18} color="#f59e0b" /> : <Moon size={18} color="#38bdf8" />}
        </button>

        {/* 사용 안내 */}
        <button className="reset-btn" onClick={onOpenHelp} title={t('header.help')} aria-label={t('header.help')}>
          <CircleHelp size={18} />
        </button>

        {/* 이용자 맞춤 설정 */}
        <button
          className="reset-btn"
          onClick={onOpenSettings}
          title={t('header.settings')}
          aria-label={t('header.settings')}
        >
          <Settings size={18} />
        </button>
      </div>
    </header>
  );
}
