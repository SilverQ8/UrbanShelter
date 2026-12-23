import React from 'react';
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  Undo2,
  Flag,
  MapPin,
  ChevronLeft,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { formatDistance } from '../utils/format';
import { getStepText } from '../services/routingService';
import { useLanguage } from '../contexts/LanguageContext';

const ICONS = {
  depart: MapPin,
  arrive: Flag,
  straight: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  'slight-left': ArrowUpLeft,
  'slight-right': ArrowUpRight,
  uturn: Undo2
};

export default function NavTopBanner({
  step,
  nextStep,
  startPoint,
  targetPoint,
  onStopNav,
  voiceOn = true,
  onToggleVoice
}) {
  const { lang, t } = useLanguage();
  if (!step) return null;

  const IconComponent = ICONS[step.icon] || ArrowUp;
  const startName = startPoint?.name || startPoint?.roadAddress || t('common.start');
  const targetName = targetPoint?.name || targetPoint?.roadAddress || t('common.target');

  return (
    <div className="nav-top-banner" role="region" aria-label={t('nav.bannerAria')}>
      <div className="nav-top-banner-header">
        <button
          type="button"
          className="nav-top-btn nav-top-back"
          onClick={onStopNav}
          aria-label={t('guide.stopTitle')}
          title={t('nav.stopLabel')}
        >
          <ChevronLeft size={22} />
        </button>

        <div className="nav-top-route-title">
          <span className="nav-dot-start">●</span>
          <span className="nav-point-name">{startName}</span>
          <span className="nav-arrow">➔</span>
          <span className="nav-dot-target">●</span>
          <span className="nav-point-name">{targetName}</span>
        </div>

        {onToggleVoice && (
          <button
            type="button"
            className="nav-top-btn nav-top-voice"
            onClick={onToggleVoice}
            aria-label={voiceOn ? t('guide.voiceOff') : t('guide.voiceOn')}
            title={voiceOn ? t('guide.voiceOnTitle') : t('guide.voiceOffTitle')}
          >
            {voiceOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        )}
      </div>

      <div className="nav-top-banner-body">
        <div className="nav-turn-badge">
          <IconComponent size={28} strokeWidth={2.6} />
          {step.distance > 0 && (
            <span className="nav-turn-distance">{formatDistance(step.distance)}</span>
          )}
        </div>

        <div className="nav-turn-info">
          <strong className="nav-turn-instruction">{getStepText(step, lang)}</strong>
          {step.name && <span className="nav-turn-road">{t('nav.towardRoad', { road: step.name })}</span>}
        </div>
      </div>

      {nextStep && (
        <div className="nav-top-banner-footer">
          <span className="nav-next-badge">{t('nav.nextBadge')}</span>
          <span className="nav-next-text">{getStepText(nextStep, lang)}</span>
        </div>
      )}
    </div>
  );
}

