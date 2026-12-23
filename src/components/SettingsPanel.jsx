import React, { useState } from 'react';
import { X, Check, Trees, Video, Clock, Lightbulb, Info, CloudRain, Footprints, Umbrella } from 'lucide-react';
import { getNeedOptions, getAllSpeedLevels, getCustomSpeed } from '../utils/profile';
import { getModeLabel } from '../utils/autoRouting';
import { useLanguage } from '../contexts/LanguageContext';
import TravelModeToggle from './TravelModeToggle';

const LAYER_ITEMS = [
  { key: 'buildingInfo', icon: Info, color: '#0ea5e9' },
  { key: 'trees', icon: Trees, color: '#10b981' },
  { key: 'cctv', icon: Video, color: '#38bdf8' },
  { key: 'streetlight', icon: Lightbulb, color: '#f59e0b' },
  { key: 'refuge', icon: Umbrella, color: '#2563eb' },
  { key: 'weatherEffect', icon: CloudRain, color: '#38bdf8' }
];

const MODE_IDS = ['auto', 'standard', 'shade', 'night', 'rain'];

function formatHour(val) {
  const h = Math.floor(val);
  const m = Math.round((val % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export default function SettingsPanel({
  needs,
  onChangeNeeds,
  walkSpeed = 75,
  onChangeWalkSpeed,
  onOpenCalibration,
  modeOverride,
  setModeOverride,
  autoDecision,
  mode,
  sensitivity,
  setSensitivity,
  simulatedHour,
  setSimulatedHour,
  isLiveTime,
  setIsLiveTime,
  layers,
  setLayers,
  travelMode = 'foot',
  setTravelMode,
  mapThemeSetting = 'auto',
  setMapThemeSetting,
  onClose
}) {
  const { lang, setLang, t } = useLanguage();
  // 다른 시간대 미리 보기는 요청했을 때만 펼친다
  const [showPreview, setShowPreview] = useState(!isLiveTime);

  const needOptions = getNeedOptions(lang);
  const speedLevels = getAllSpeedLevels(null, lang);
  const activeSpeedDesc = speedLevels.find((lvl) => lvl.speed === walkSpeed)?.desc || `${(walkSpeed * 0.06).toFixed(1)}km/h`;

  const toggleNeed = (id) => {
    onChangeNeeds(needs.includes(id) ? needs.filter((n) => n !== id) : [...needs, id]);
  };

  const sensitivityLabel =
    mode === 'night' ? t('settings.sensNightLabel') : t('settings.sensShadeLabel');
  const sensitivityHint =
    mode === 'night' ? t('settings.sensNightHint') : t('settings.sensShadeHint');

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="onboarding-card glass-panel settings-card">
        <div className="settings-head">
          <h2 id="settings-title" className="onboarding-title" style={{ marginBottom: 0 }}>{t('settings.title')}</h2>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('settings.closeAria')} title={t('common.close')}>
            <X size={22} />
          </button>
        </div>

        {/* 언어 선택 */}
        <section className="settings-section" style={{ borderTop: 'none', paddingTop: 0 }}>
          <h3>{t('lang.label')}</h3>
          <div className="settings-segment" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }} role="group" aria-label={t('lang.label')}>
            <button
              type="button"
              className={lang === 'ko' ? 'active' : ''}
              aria-pressed={lang === 'ko'}
              onClick={() => setLang('ko')}
            >
              {t('lang.ko')}
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'active' : ''}
              aria-pressed={lang === 'en'}
              onClick={() => setLang('en')}
            >
              {t('lang.en')}
            </button>
            <button
              type="button"
              className={lang === 'ja' ? 'active' : ''}
              aria-pressed={lang === 'ja'}
              onClick={() => setLang('ja')}
            >
              {t('lang.ja')}
            </button>
          </div>
          <p className="settings-help">{t('lang.help')}</p>
        </section>

        {/* 0. 이동 수단 */}
        <section className="settings-section">
          <h3>{t('settings.travelHeading')}</h3>
          <TravelModeToggle travelMode={travelMode} setTravelMode={setTravelMode} />
          <p className="settings-help">
            {travelMode === 'foot'
              ? t('settings.travelFootHelp')
              : t('settings.travelCarHelp')}
          </p>
        </section>

        {/* 1. 이동 도움 */}
        <section className="settings-section">
          <h3>{t('settings.needsHeading')}</h3>
          <div className="onboarding-options">
            {needOptions.map((opt) => {
              const selected = needs.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`onboarding-option ${selected ? 'selected' : ''}`}
                  onClick={() => opt.available && toggleNeed(opt.id)}
                  disabled={!opt.available}
                  aria-pressed={selected}
                >
                  <span className="onboarding-check">{selected && <Check size={18} strokeWidth={3} />}</span>
                  <span className="onboarding-option-text">
                    <strong>{opt.label}</strong>
                    <span>{opt.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 보행 속도 설정 */}
        {travelMode === 'foot' && onChangeWalkSpeed && (
          <section className="settings-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <h3 style={{ margin: 0 }}>{t('settings.speedHeading')}</h3>
              {getCustomSpeed() && (
                <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 600 }}>
                  {t('settings.customSpeedSaved')}
                </span>
              )}
            </div>
            <div className="settings-segment" role="group" aria-label={t('settings.speedGroupAria')}>
              {speedLevels.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  className={walkSpeed === lvl.speed ? 'active' : ''}
                  aria-pressed={walkSpeed === lvl.speed}
                  onClick={() => onChangeWalkSpeed(lvl.speed)}
                >
                  {lvl.label} ({lvl.kmh}km/h)
                </button>
              ))}
            </div>
            <p className="settings-help">
              {t('settings.speedHelp', { desc: activeSpeedDesc })}
            </p>

            {/* 내 걸음속도 측정 (200m) 버튼 */}
            {onOpenCalibration && (
              <div className="settings-cal-entry">
                <div className="settings-cal-entry-text">
                  <span className="settings-cal-entry-title">{t('settings.calTitle')}</span>
                  <span className="settings-cal-entry-sub">
                    {t('settings.calSub')}
                  </span>
                </div>
                <button
                  type="button"
                  className="settings-chip settings-cal-btn"
                  onClick={onOpenCalibration}
                >
                  <Footprints size={15} />
                  {getCustomSpeed() ? t('settings.calRemeasure') : t('settings.calMeasure')}
                </button>
              </div>
            )}
          </section>
        )}

        {/* 2. 경로 방식 + 가중치 */}
        <section className="settings-section">
          <h3>{t('settings.modeHeading')}</h3>
          <div className="settings-segment" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(72px, 1fr))' }} role="group" aria-label={t('settings.modeHeading')}>
            {MODE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={modeOverride === id ? 'active' : ''}
                aria-pressed={modeOverride === id}
                onClick={() => setModeOverride(id)}
              >
                {id === 'auto' ? t('common.auto') : getModeLabel(id, lang)}
              </button>
            ))}
          </div>
          <p className="settings-help">
            {modeOverride === 'auto'
              ? t('settings.modeAutoHelp', { mode: getModeLabel(autoDecision.mode, lang), reason: autoDecision.reason })
              : t('settings.modeManualHelp', { mode: getModeLabel(modeOverride, lang) })}
          </p>

          {mode !== 'standard' && mode !== 'rain' && ( // 비 피하는 길은 강수량으로 우회 폭이 정해져 슬라이더가 없다
            <div className="slider-control-group" style={{ marginTop: '14px' }}>
              <div className="slider-label-row">
                <span className="slider-title">{sensitivityLabel}</span>
                <span className="slider-value-badge">{Math.round(sensitivity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={sensitivity}
                onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                className="custom-range-slider"
                aria-label={sensitivityLabel}
              />
              <div className="slider-endpoints">
                <span>{t('settings.sensLow')}</span>
                <span>{t('settings.sensHigh')}</span>
              </div>
              <p className="settings-help">{sensitivityHint}</p>
            </div>
          )}
        </section>

        {/* 3. 다른 시간대 미리 보기 (요청할 때만 펼침) */}
        <section className="settings-section">
          <h3>{t('settings.sunHeading')}</h3>
          {!showPreview ? (
            <>
              <p className="settings-help" style={{ marginTop: 0 }}>
                {t('settings.sunLiveHelp')}
              </p>
              <button type="button" className="settings-chip" onClick={() => setShowPreview(true)}>
                <Clock size={14} />
                {t('settings.sunPreviewBtn')}
              </button>
            </>
          ) : (
            <>
              <div className="settings-time-row">
                <strong>{formatHour(simulatedHour)}</strong>
                <button
                  type="button"
                  className="settings-chip"
                  onClick={() => {
                    setIsLiveTime(true);
                    setShowPreview(false);
                  }}
                >
                  <Clock size={14} />
                  {t('settings.sunBackToLive')}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="23.5"
                step="0.5"
                value={simulatedHour}
                onChange={(e) => {
                  setIsLiveTime(false);
                  setSimulatedHour(parseFloat(e.target.value));
                }}
                className="custom-range-slider"
                style={{ width: '100%', accentColor: '#f59e0b' }}
                aria-label={t('settings.sunSliderAria')}
              />
              <div className="slider-endpoints">
                <span>{t('settings.sunTick0')}</span>
                <span>{t('settings.sunTick12')}</span>
                <span>{t('settings.sunTick2330')}</span>
              </div>
            </>
          )}
        </section>

        {/* 4. 지도 표시 */}
        <section className="settings-section">
          <h3>{t('settings.themeHeading')}</h3>
          <div className="settings-segment" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }} role="group" aria-label={t('settings.themeHeading')}>
            {[
              { id: 'auto', label: t('settings.themeAuto') },
              { id: 'light', label: t('settings.themeLight') },
              { id: 'dark', label: t('settings.themeDark') }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={mapThemeSetting === item.id ? 'active' : ''}
                aria-pressed={mapThemeSetting === item.id}
                onClick={() => setMapThemeSetting(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="settings-help">{t('settings.themeHelp')}</p>
        </section>

        <section className="settings-section">
          <h3>{t('settings.layersHeading')}</h3>
          <div className="layer-toggle-grid">
            {LAYER_ITEMS.map(({ key, icon: Icon, color }) => {
              const label = t(`layer.${key}`);
              return (
                <div
                  key={key}
                  className="toggle-item"
                  onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                >
                  <div className={`toggle-info ${layers[key] ? 'active' : ''}`}>
                    <div className="toggle-icon-wrap" style={{ background: `${color}26`, color }}>
                      <Icon size={15} />
                    </div>
                    <div>{label}</div>
                  </div>
                  <label className="switch" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                      aria-label={label}
                    />
                    <span className="switch-slider" />
                  </label>
                </div>
              );
            })}
          </div>
          <p className="settings-help">{t('settings.layersHelp')}</p>
        </section>

        <div className="onboarding-actions">
          <button type="button" className="onboarding-btn primary" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
