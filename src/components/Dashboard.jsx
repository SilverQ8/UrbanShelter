import React from 'react';
import {
  Clock,
  Navigation,
  ShieldCheck,
  CheckCircle2,
  TrendingUp,
  Video,
  SunMedium,
  Sparkles,
  CloudRain
} from 'lucide-react';
import { formatDistance, formatDistanceParts, formatDuration, formatDurationParts } from '../utils/format';
import { useLanguage } from '../contexts/LanguageContext';

export default function Dashboard({
  mode,
  recommendedRoute,
  standardRoute,
  sunPos,
  walkSpeed = 75,
  shadeInfo = '',
  isCar = false,
  travelMode = 'foot'
}) {
  const { lang, t } = useLanguage();

  if (!recommendedRoute || !standardRoute) {
    return null;
  }

  // Differences between recommended route and baseline shortest
  const distDiff = recommendedRoute.totalDistance - standardRoute.totalDistance;
  const totalDistParts = formatDistanceParts(recommendedRoute.totalDistance);
  const totalTimeParts = formatDurationParts(recommendedRoute.estimatedMinutes, lang);
  const timeDiff = recommendedRoute.estimatedMinutes - standardRoute.estimatedMinutes;
  const isNight = !sunPos?.isDaylight || recommendedRoute.shadeRatio === null;
  const shadeDiff = (!isNight && typeof recommendedRoute.shadeRatio === 'number' && typeof standardRoute.shadeRatio === 'number')
    ? recommendedRoute.shadeRatio - standardRoute.shadeRatio
    : 0;
  const cctvDiff = (recommendedRoute.cctvCount || 0) - (standardRoute.cctvCount || 0);

  return (
    <div className="glass-panel dashboard-card">
      {/* 대시보드 헤더 */}
      <div className="dashboard-header">
        <div className="route-badge-row">
          {travelMode === 'transit' ? (
            <span className="route-type-badge badge-transit">
              <Navigation size={13} />
              <span>{t('dash.badge.transit')}</span>
            </span>
          ) : (
            <>
              {mode === 'standard' && (
                <span className="route-type-badge badge-standard">
                  <Navigation size={13} />
                  <span>{isCar ? t('dash.badge.car') : t('dash.badge.standard')}</span>
                </span>
              )}
              {mode === 'shade' && (
                <span className="route-type-badge badge-shade">
                  <SunMedium size={13} />
                  <span>{t('dash.badge.shade')}</span>
                </span>
              )}
              {mode === 'rain' && (
                <span className="route-type-badge badge-standard">
                  <CloudRain size={13} />
                  <span>{t('dash.badge.rain')}</span>
                </span>
              )}
              {mode === 'night' && (
                <span className="route-type-badge badge-night">
                  <ShieldCheck size={13} />
                  <span>{t('dash.badge.night')}</span>
                </span>
              )}
            </>
          )}
        </div>

        <div className="dashboard-subtext">
          {travelMode === 'transit'
            ? t('dash.sub.transit')
            : isCar
            ? t('dash.sub.car')
            : t('dash.sub.foot', { speed: walkSpeed, kmh: (walkSpeed * 0.06).toFixed(1) })}
          {!isCar && travelMode !== 'transit' && shadeInfo && <div>{t('dash.sub.shadow', { info: shadeInfo })}</div>}
        </div>
      </div>

      {/* 비교 지표 그리드 (4-Column Comparison Grid) */}
      <div className="metrics-comparison-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        {/* 1. 이동 거리 */}
        <div className="metric-box">
          <div className="metric-title">
            <Navigation size={12} />
            <span>{t('dash.metric.dist')}</span>
          </div>
          <div className="metric-value-wrap">
            <span className="metric-value">{totalDistParts.value}</span>
            <span className="metric-unit">{totalDistParts.unit}</span>
          </div>
          <div className="metric-comparison">
            {distDiff === 0 ? (
              <span className="comparison-neutral">{t('dash.distSame')}</span>
            ) : distDiff > 0 ? (
              <span className="comparison-warn">{t('dash.distPlus', { dist: formatDistance(distDiff) })}</span>
            ) : (
              <span className="comparison-better">{t('dash.distMinus', { dist: formatDistance(distDiff) })}</span>
            )}
          </div>
        </div>

        {/* 2. 소요 시간 */}
        <div className="metric-box">
          <div className="metric-title">
            <Clock size={12} />
            <span>{t('dash.metric.time')}</span>
          </div>
          <div className="metric-value-wrap">
            <span className="metric-value">{totalTimeParts.value}</span>
            <span className="metric-unit">{totalTimeParts.unit}</span>
          </div>
          <div className="metric-comparison">
            {timeDiff === 0 ? (
              <span className="comparison-neutral">{t('dash.timeSame')}</span>
            ) : timeDiff > 0 ? (
              <span className="comparison-warn">{t('dash.timePlus', { dur: formatDuration(timeDiff, lang) })}</span>
            ) : (
              <span className="comparison-better">{t('dash.timeMinus', { dur: formatDuration(Math.abs(timeDiff), lang) })}</span>
            )}
          </div>
        </div>

        {!isCar && (<>
        {/* 3. 그늘 보행 비율 & 직사광선 회피 */}
        {mode === 'rain' ? (
          <div className={`metric-box ${(recommendedRoute.rainCoveredDistance ?? 0) > 0 ? 'green' : 'amber'}`}>
            <div className="metric-title">
              <CloudRain size={12} />
              <span>{t('dash.metric.rain')}</span>
            </div>
            <div className="metric-value-wrap">
              <span className="metric-value">{Math.round(recommendedRoute.rainCoveredDistance ?? 0)}</span>
              <span className="metric-unit">m</span>
            </div>
            <div className="metric-comparison">
              <span className="comparison-neutral">
                {(recommendedRoute.rainCoveredDistance ?? 0) > 0
                  ? t('dash.rainRest', { dist: formatDistance(recommendedRoute.rainExposedDistance ?? 0) })
                  : t('dash.rainNone')}
              </span>
            </div>
          </div>
        ) : (
        <div className={`metric-box ${isNight ? '' : (recommendedRoute.shadeRatio >= 60 ? 'green' : 'amber')}`}>
          <div className="metric-title">
            <SunMedium size={12} className={isNight ? 'metric-icon-muted' : 'metric-icon-sun'} />
            <span>{t('dash.metric.shade')}</span>
          </div>
          <div className="metric-value-wrap">
            {isNight ? (
              <>
                <span className="metric-value" style={{ color: 'var(--text-muted)', fontSize: '1.25rem' }}>-</span>
                <span className="metric-unit" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('dash.afterSunset')}</span>
              </>
            ) : (
              <>
                <span className="metric-value metric-value-green">{recommendedRoute.shadeRatio ?? 0}</span>
                <span className="metric-unit">%</span>
              </>
            )}
          </div>
          <div className="metric-comparison">
            {isNight ? (
              <span className="comparison-neutral">
                {t('dash.nightNoSun')}
              </span>
            ) : mode === 'shade' && shadeDiff > 0 ? (
              <span className="comparison-better">
                <TrendingUp size={11} style={{ display: 'inline' }} /> {t('dash.shadeGain', { diff: shadeDiff, dist: formatDistance(recommendedRoute.exposedDistance) })}
              </span>
            ) : (
              <span className="comparison-neutral">
                {t('dash.sunExposure', { dist: formatDistance(recommendedRoute.exposedDistance) })}
              </span>
            )}
          </div>
        </div>
        )}

        {/* 4. 경로상 방범 CCTV 연계 대수 */}
        <div className={`metric-box ${recommendedRoute.cctvCount > 0 ? 'green' : 'amber'}`}>
          <div className="metric-title">
            <Video size={12} />
            <span>{t('dash.metric.cctv')}</span>
          </div>
          <div className="metric-value-wrap">
            <span className="metric-value">{recommendedRoute.cctvCount}</span>
            {t('unit.countUnits') && <span className="metric-unit">{t('unit.countUnits')}</span>}
          </div>
          <div className="metric-comparison">
            {mode === 'night' && cctvDiff > 0 ? (
              <span className="comparison-better">
                <TrendingUp size={11} style={{ display: 'inline' }} /> {t('dash.cctvGain', { diff: cctvDiff })}
              </span>
            ) : (
              <span className="comparison-neutral">
                {recommendedRoute.cctvCount > 0 ? t('dash.cctvPublic') : t('dash.cctvNone')}
              </span>
            )}
          </div>
        </div>
        </>)}
      </div>

      {/* 상황별 맞춤 안내 배너 */}
      <div className="hazard-banner-list">
        <div className="hazard-banner info">
          <div className="hazard-content">
            {mode === 'shade' ? (
              <SunMedium size={16} color="#10b981" />
            ) : mode === 'rain' ? (
              <CloudRain size={16} color="#2563eb" />
            ) : mode === 'night' ? (
              <ShieldCheck size={16} color="#38bdf8" />
            ) : (
              <CheckCircle2 size={16} className="hazard-icon-check" />
            )}
            <span>
              {mode === 'shade'
                ? `${t('dash.banner.shade', { dist: formatDistance(recommendedRoute.shadedDistance) })}${recommendedRoute.shadeRatio != null ? ` (${recommendedRoute.shadeRatio}%)` : ''}`
                : mode === 'rain'
                ? `☂️ ${(recommendedRoute.rainCoveredDistance ?? 0) > 0 ? t('dash.banner.rainCovered', { dist: formatDistance(recommendedRoute.rainCoveredDistance) }) : t('dash.banner.rainNone')} · ${t('dash.banner.rainExposed', { dist: formatDistance(recommendedRoute.rainExposedDistance ?? 0) })}${recommendedRoute.undergroundDistance ? ` · ${t('dash.banner.rainUnderground', { dist: formatDistance(recommendedRoute.undergroundDistance) })}` : ''}`
                : mode === 'night'
                ? t('dash.banner.night', {
                    cctv: recommendedRoute.cctvCount,
                    lights: recommendedRoute.streetlightCount || 0,
                    ratio: recommendedRoute.lightCoverageRatio || 85
                  })
                : isCar
                ? t('dash.banner.car')
                : t('dash.banner.standard')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
