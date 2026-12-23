import React, { useState, useEffect, useRef } from 'react';
import { X, Play, RotateCcw, Check, Footprints, AlertTriangle, Compass, Sparkles, Navigation, Timer } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

const TARGET_DISTANCE = 200; // 200m

// Haversine distance in meters
function getHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function SpeedCalibrationModal({ currentSpeed, onApply, onClose }) {
  const { t } = useLanguage();
  // step: 'intro' (안내창) | 'measuring' (걷는 중) | 'done' (자동 측정완료 창)
  const [step, setStep] = useState('intro');

  // Measurements
  const [distance, setDistance] = useState(0); // in meters
  const [elapsedSeconds, setElapsedSeconds] = useState(0); // total walking seconds
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0); // instant speed km/h

  // Tracking refs
  const lastPosRef = useRef(null);
  const watchIdRef = useRef(null);
  const timerIntervalRef = useRef(null);

  // Stop all tracking on unmount
  useEffect(() => {
    return () => {
      cleanupWatchers();
    };
  }, []);

  const cleanupWatchers = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  // 200m 도달 시 자동으로 측정완료 창 팝업!
  useEffect(() => {
    if (distance >= TARGET_DISTANCE && step === 'measuring') {
      cleanupWatchers();
      setStep('done');
    }
  }, [distance, step]);

  // 실제 GPS 측정 시작
  const startRealMeasurement = () => {
    if (!navigator.geolocation) {
      alert(t('cal.geoUnsupported'));
      return;
    }

    setDistance(0);
    setElapsedSeconds(0);
    setCurrentSpeedKmh(0);
    lastPosRef.current = null;
    setIsSimulating(false);
    setStep('measuring');

    // 시간 타이머 시작
    timerIntervalRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const now = Date.now();

        // 오차 35m 이상인 부정확한 GPS 신호는 무시
        if (accuracy > 35) return;

        if (!lastPosRef.current) {
          lastPosRef.current = { lat: latitude, lng: longitude, time: now };
          return;
        }

        const dt = (now - lastPosRef.current.time) / 1000;
        if (dt < 0.8) return; // 0.8초 이상 간격

        const dDist = getHaversineDistance(
          lastPosRef.current.lat,
          lastPosRef.current.lng,
          latitude,
          longitude
        );

        // 순간 속도 계산 (km/h)
        let instantKmh = speed !== null && speed >= 0 ? speed * 3.6 : (dDist / dt) * 3.6;
        if (instantKmh < 0.2) instantKmh = 0;
        setCurrentSpeedKmh(parseFloat(instantKmh.toFixed(1)));

        // 200m 누적
        setDistance((prev) => {
          const next = Math.min(TARGET_DISTANCE, Math.round((prev + dDist) * 10) / 10);
          return next;
        });

        lastPosRef.current = { lat: latitude, lng: longitude, time: now };
      },
      (err) => {
        console.warn('GPS Error:', err);
        cleanupWatchers();
        setStep('intro');
        alert(t('cal.geoError'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 }
    );
  };

  // 측정 취소 및 초기화
  const handleCancel = () => {
    cleanupWatchers();
    setDistance(0);
    setElapsedSeconds(0);
    setCurrentSpeedKmh(0);
    setStep('intro');
  };

  // 최종 계산 (m/분, km/h)
  const measuredSpeedMPerMin =
    elapsedSeconds > 0 ? Math.round((distance / elapsedSeconds) * 60) : 75;
  const measuredSpeedKmh =
    elapsedSeconds > 0 ? ((distance / elapsedSeconds) * 3.6).toFixed(1) : '4.5';

  const progressPercent = Math.min(100, Math.round((distance / TARGET_DISTANCE) * 100));

  const formatSec = (totalSec) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return t('cal.secFormat', { m, s: String(s).padStart(2, '0') });
  };

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-labelledby="speed-cal-title">
      <div className="onboarding-card glass-panel speed-calibration-modal">
        {/* 헤더 */}
        <div className="settings-head" style={{ marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="speed-cal-icon-wrap">
              <Footprints size={22} color="var(--accent-green, #10b981)" />
            </div>
            <div>
              <h2 id="speed-cal-title" className="onboarding-title" style={{ margin: 0, fontSize: '1.2rem' }}>
                {t('cal.title')}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {step === 'done' ? t('cal.subDone') : t('cal.subDefault')}
              </p>
            </div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>

        {/* 1단계: 측정 전 안내창 */}
        {step === 'intro' && (
          <div className="speed-cal-intro-wrap">
            {/* 횡단보도 회피 핵심 안내 */}
            <div className="speed-cal-alert-card">
              <div className="speed-cal-alert-icon">
                <AlertTriangle size={20} color="#f59e0b" />
              </div>
              <div className="speed-cal-alert-body">
                <strong>{t('cal.warnTitle')}</strong>
                <p>
                  {t('cal.warnBody1')}
                  <strong> {t('cal.warnBody2')}</strong>{t('cal.warnBody3')}
                </p>
              </div>
            </div>

            <div className="speed-cal-flow-info">
              <div className="speed-cal-flow-item">
                <span className="speed-cal-step-num">1</span>
                <span>{t('cal.step1Pre')}<strong>{t('cal.step1Strong')}</strong>{t('cal.step1Post')}</span>
              </div>
              <div className="speed-cal-flow-item">
                <span className="speed-cal-step-num">2</span>
                <span>{t('cal.step2Pre')}<strong>{t('cal.step2Strong')}</strong>{t('cal.step2Post')}</span>
              </div>
            </div>

            <div className="speed-cal-actions" style={{ marginTop: '18px' }}>
              <button
                type="button"
                className="speed-cal-btn primary"
                onClick={startRealMeasurement}
              >
                <Play size={18} />
                {t('cal.startBtn')}
              </button>
            </div>
          </div>
        )}

        {/* 2단계: 200m 측정 진행 중 화면 */}
        {step === 'measuring' && (
          <div className="speed-cal-measuring-wrap">
            <div className="speed-cal-dashboard">
              {/* 진행률 바 */}
              <div className="speed-cal-progress-wrap">
                <div className="speed-cal-progress-meta">
                  <span className="speed-cal-dist-label">{t('cal.distMoved')}</span>
                  <span className="speed-cal-dist-value">
                    <strong>{distance.toFixed(0)}</strong> / {TARGET_DISTANCE}m
                  </span>
                </div>
                <div className="speed-cal-bar-track">
                  <div
                    className="speed-cal-bar-fill"
                    style={{
                      width: `${progressPercent}%`,
                      transition: 'width 0.8s ease'
                    }}
                  />
                </div>
                <div className="speed-cal-bar-foot">
                  <span>{t('cal.startMark')}</span>
                  <span className="speed-cal-pct">{progressPercent}%</span>
                  <span>{t('cal.endMark')}</span>
                </div>
              </div>

              {/* 안내 뱃지 */}
              <div className="speed-cal-status-row">
                <span className="speed-cal-badge walking">
                  <span className="pulse-dot green" />
                  {t('cal.autoDoneBadge')}
                </span>
              </div>

              {/* 실시간 지표 */}
              <div className="speed-cal-metrics-grid">
                <div className="speed-cal-metric-card">
                  <span className="speed-cal-metric-title">{t('cal.metricSpeed')}</span>
                  <span className="speed-cal-metric-val">
                    {currentSpeedKmh} <small>km/h</small>
                  </span>
                </div>
                <div className="speed-cal-metric-card">
                  <span className="speed-cal-metric-title">{t('cal.metricTime')}</span>
                  <span className="speed-cal-metric-val">
                    {formatSec(elapsedSeconds)}
                  </span>
                </div>
                <div className="speed-cal-metric-card">
                  <span className="speed-cal-metric-title">{t('cal.metricRemain')}</span>
                  <span className="speed-cal-metric-val">
                    {Math.max(0, Math.round(TARGET_DISTANCE - distance))} <small>m</small>
                  </span>
                </div>
              </div>
            </div>

            <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 14px' }}>
              {t('cal.walkingTip')}
            </p>

            <button
              type="button"
              className="speed-cal-btn reset"
              onClick={handleCancel}
              style={{ width: '100%' }}
            >
              {t('cal.cancelBtn')}
            </button>
          </div>
        )}

        {/* 3단계: 자동 팝업 측정 완료 창 */}
        {step === 'done' && (
          <div className="speed-cal-result-wrap">
            <div className="speed-cal-result-icon">
              <Sparkles size={38} color="#10b981" />
            </div>
            <h3 className="speed-cal-result-title">{t('cal.resultTitle')}</h3>
            <p className="speed-cal-result-sub">
              {t('cal.resultSub')}
            </p>

            <div className="speed-cal-result-box">
              <div className="speed-cal-result-main">
                <span className="speed-cal-result-num">{measuredSpeedKmh}</span>
                <span className="speed-cal-result-unit">km/h</span>
              </div>
              <div className="speed-cal-result-detail">
                <span>{t('cal.resultDetailPre')}<strong>{measuredSpeedMPerMin}m</strong>{t('cal.resultDetailPost')}</span>
                <span className="speed-cal-result-time">
                  {t('cal.resultTime', { time: formatSec(elapsedSeconds) })}
                </span>
              </div>
            </div>

            <p className="speed-cal-compare-text">
              {measuredSpeedMPerMin > 75 ? (
                <>{t('cal.compareFastPre')}<strong>{t('cal.compareFastStrong', { pct: Math.round(((measuredSpeedMPerMin - 75) / 75) * 100) })}</strong>{t('cal.compareFastPost')}</>
              ) : measuredSpeedMPerMin < 75 ? (
                <>{t('cal.compareSlowPre')}<strong>{t('cal.compareSlowStrong')}</strong>{t('cal.compareSlowPost')}</>
              ) : (
                <>{t('cal.compareEqualPre')}<strong>{t('cal.compareEqualStrong')}</strong>{t('cal.compareEqualPost')}</>
              )}
            </p>

            <div className="speed-cal-result-actions">
              <button
                type="button"
                className="speed-cal-btn primary"
                onClick={() => {
                  onApply(measuredSpeedMPerMin, parseFloat(measuredSpeedKmh));
                  onClose();
                }}
              >
                <Check size={18} />
                {t('cal.applyBtn', { kmh: measuredSpeedKmh })}
              </button>
              <button
                type="button"
                className="speed-cal-btn secondary"
                onClick={handleCancel}
              >
                <RotateCcw size={16} />
                {t('cal.retryBtn')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
