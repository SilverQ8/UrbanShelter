// Web Speech API 기반 브라우저 내장 음성 안내 (TTS) 서비스 (한국어 / 영어 / 일본어 지원)
// 별도 라이브러리 없이 100% 브라우저 순수 음성 합성 지원
import { getLang, normalizeLang } from './i18n';

let ttsEnabled = true;

const LOCALE_MAP = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP'
};

// 현재 언어에 맞는 음성 선택
function pickVoice(lang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const targetPrefix = lang === 'en' ? 'en' : lang === 'ja' ? 'ja' : 'ko';
  return (
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(`${targetPrefix}-`)) ||
    voices.find((v) => v.lang && v.lang.toLowerCase().includes(targetPrefix)) ||
    null
  );
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
  window.speechSynthesis.getVoices();
}

/**
 * 텍스트를 현재 선택된 언어 음성으로 출력
 * @param {string} text - 읽어줄 안내 문구
 * @param {Object} [options] - 옵션 (rate: 속도, pitch: 톤, lang: 언어 재지정)
 */
export function speakGuide(text, options = {}) {
  if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!text || !text.trim()) return;

  try {
    window.speechSynthesis.cancel(); // 이전 음성 중단하고 최신 안내 우선 출력

    const activeLang = options.lang ? normalizeLang(options.lang) : getLang();
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = LOCALE_MAP[activeLang] || 'ko-KR';
    utterance.rate = options.rate || 1.05; // 살짝 경쾌한 도보 안내 속도
    utterance.pitch = options.pitch || 1.0;

    const voice = pickVoice(activeLang);
    if (voice) {
      utterance.voice = voice;
    }

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn('TTS 음성 안내 오류:', err);
  }
}

/**
 * 음성 안내 ON/OFF 상태 토글
 * @returns {boolean} 변경된 상태
 */
export function toggleTts() {
  ttsEnabled = !ttsEnabled;
  if (!ttsEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  return ttsEnabled;
}

export function isTtsEnabled() {
  return ttsEnabled;
}

export function setTtsEnabled(enabled) {
  ttsEnabled = Boolean(enabled);
  if (!ttsEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
