/** Web Speech API (ko-KR) 래퍼 — 미지원 시 null */

export interface SpeechHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (message: string) => void;
}

type SpeechRec = SpeechRecognition;

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createSpeechRecognizer(handlers: SpeechHandlers): {
  start: () => void;
  stop: () => void;
} | null {
  if (!isSpeechRecognitionSupported()) return null;

  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec: SpeechRec = new Ctor();
  rec.lang = "ko-KR";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let intentionalStop = false;
  let lastInterim = "";

  rec.onresult = (event: SpeechRecognitionEvent) => {
    let interim = "";
    let finalText = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result) continue;
      const piece = result[0]?.transcript || "";
      if (result.isFinal) finalText += piece;
      else interim += piece;
    }
    if (interim) {
      lastInterim = interim.trim();
      handlers.onInterim(lastInterim);
    }
    if (finalText) {
      lastInterim = "";
      handlers.onFinal(finalText.trim());
    }
  };

  rec.onerror = (event: SpeechRecognitionErrorEvent) => {
    if (event.error === "aborted" || event.error === "no-speech") return;
    handlers.onError?.(event.error);
  };

  rec.onend = () => {
    if (!intentionalStop) {
      try {
        rec.start();
      } catch {
        /* ignore restart race */
      }
    }
  };

  return {
    start: () => {
      intentionalStop = false;
      try {
        rec.start();
      } catch {
        /* already started */
      }
    },
    stop: () => {
      intentionalStop = true;
      const leftover = lastInterim;
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
      // 맥·일부 브라우저는 stop 직후 final이 안 오고 중간 결과만 남는 경우가 있음
      if (leftover) {
        lastInterim = "";
        handlers.onFinal(leftover);
      }
    },
  };
}

declare global {
  interface Window {
    SpeechRecognition: typeof SpeechRecognition;
    webkitSpeechRecognition: typeof SpeechRecognition;
  }
}
