import { useEffect, useState, useCallback, useRef } from 'react';

export function useFullscreenMonitor({ enabled, onViolation, onBeforeWarning }) {
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [activeWarning, setActiveWarning] = useState(null);
  const lastViolationAt = useRef(0);

  const requestFullscreen = useCallback(async () => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return true;
      }
      return Boolean(document.fullscreenElement);
    } catch {
      return false;
    }
  }, []);

  const triggerWarning = useCallback(
    async (violationType, title, message) => {
      const now = Date.now();
      // Deduplicate rapid double-events (e.g. blur + visibilitychange firing together)
      if (now - lastViolationAt.current < 1500) return;
      lastViolationAt.current = now;

      try {
        if (onBeforeWarning) await onBeforeWarning();
      } catch {
        // Proceed with warning even if auto-save encountered a transient issue
      }

      setActiveWarning({ type: violationType, title, message, at: new Date().toLocaleTimeString() });
      if (onViolation) {
        onViolation(violationType, message);
      }
    },
    [onBeforeWarning, onViolation]
  );

  useEffect(() => {
    const handleFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (enabled && !fs) {
        triggerWarning(
          'fullscreen_exit',
          'Final Warning — Full-Screen Exited (1 / 1 Chance Used)',
          'You exited full-screen mode. This is your ONLY warning — if you exit full-screen one more time, your assessment will be submitted automatically.'
        );
      }
    };

    const handleVisibility = () => {
      if (enabled && document.hidden) {
        triggerWarning(
          'tab_switch',
          'Tab Switch Detected',
          'Browser tab visibility changed during your active assessment. Your work was auto-saved and this event has been logged in the monitoring report.'
        );
      }
    };

    const handleBlur = () => {
      if (enabled && !document.hidden) {
        triggerWarning(
          'window_blur',
          'Assessment Window Lost Focus',
          'The assessment window lost focus. Please stay inside the portal during the exam. Your latest progress has been saved.'
        );
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);

    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
    };
  }, [enabled, triggerWarning]);

  const dismissWarning = useCallback(async (reenterFullscreen = false) => {
    setActiveWarning(null);
    if (reenterFullscreen) {
      await requestFullscreen();
    }
  }, [requestFullscreen]);

  return {
    isFullscreen,
    activeWarning,
    requestFullscreen,
    dismissWarning,
  };
}
