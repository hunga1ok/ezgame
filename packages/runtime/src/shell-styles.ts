export const SHELL_CSS = `
.ez-root {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ez-bg);
  color: var(--ez-text);
  font-family: var(--ez-font);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  overscroll-behavior: none;
}

.ez-stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.ez-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.ez-hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding: calc(12px + var(--ez-safe-top, env(safe-area-inset-top, 0px))) 14px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
  z-index: 10;
}

.ez-score-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
  background: color-mix(in srgb, var(--ez-surface) 78%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid color-mix(in srgb, var(--ez-text) 10%, transparent);
  padding: 6px 14px;
  border-radius: 999px;
}

.ez-score {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1;
}

.ez-best {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ez-text-muted);
}

.ez-hud-actions {
  display: flex;
  gap: 8px;
  pointer-events: auto;
}

.ez-icon-btn {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--ez-text) 12%, transparent);
  background: color-mix(in srgb, var(--ez-surface) 82%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: var(--ez-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.12s ease, background 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}

.ez-icon-btn:active {
  transform: scale(0.92);
}

.ez-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  padding-top: calc(24px + var(--ez-safe-top, env(safe-area-inset-top, 0px)));
  padding-bottom: calc(24px + var(--ez-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: color-mix(in srgb, var(--ez-bg) 72%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  z-index: 20;
  opacity: 1;
  transition: opacity 0.2s ease;
}

.ez-overlay.ez-hidden {
  opacity: 0;
  pointer-events: none;
}

.ez-card {
  width: min(100%, 310px);
  background: var(--ez-surface);
  border: 1px solid color-mix(in srgb, var(--ez-text) 12%, transparent);
  border-radius: var(--ez-radius);
  padding: 24px 20px;
  text-align: center;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
}

.ez-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ez-primary) 20%, transparent);
  color: var(--ez-accent);
  margin-bottom: 10px;
}

.ez-title {
  margin: 0 0 8px;
  font-size: 26px;
  font-weight: 900;
  letter-spacing: -0.03em;
}

.ez-desc {
  margin: 0 0 20px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--ez-text-muted);
}

.ez-final-score {
  font-size: 48px;
  font-weight: 900;
  line-height: 1;
  margin: 6px 0 4px;
  color: var(--ez-accent);
  letter-spacing: -0.03em;
}

.ez-new-best {
  display: inline-block;
  font-size: 12px;
  font-weight: 800;
  color: var(--ez-success);
  margin-bottom: 12px;
}

.ez-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin: 14px 0 20px;
}

.ez-stat {
  background: var(--ez-surface-alt);
  border-radius: 10px;
  padding: 8px 10px;
}

.ez-stat-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ez-text-muted);
}

.ez-stat-val {
  font-size: 16px;
  font-weight: 800;
  margin-top: 2px;
}

.ez-btn {
  width: 100%;
  border: 0;
  border-radius: 12px;
  padding: 13px 18px;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
  background: var(--ez-primary);
  color: #ffffff;
  transition: transform 0.12s ease, filter 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}

.ez-btn:active {
  transform: scale(0.96);
}

.ez-btn-secondary {
  margin-top: 8px;
  background: var(--ez-surface-alt);
  color: var(--ez-text);
}
`;
