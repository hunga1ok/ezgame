import type { ThemeTokens } from '@ezgame/core';
import { createHostController, type HostController } from './host-controller.js';

/**
 * Drop-in Web Component for embedding any ezgame hosted game into any HTML/CMS/Web app:
 * <ez-game src="https://cdn.example.com/games/stack-tower/index.html" theme="midnight"></ez-game>
 */
export function registerEzGameElement(tagName = 'ez-game'): void {
  if (typeof window === 'undefined' || !window.customElements) return;
  if (window.customElements.get(tagName)) return;

  class EzGameElement extends HTMLElement {
    static get observedAttributes() {
      return ['src', 'game', 'base-url', 'theme', 'muted', 'auto-start'];
    }

    private iframe: HTMLIFrameElement | null = null;
    private controller: HostController | null = null;
    private channelId = `ez-${Math.random().toString(36).slice(2, 9)}`;

    connectedCallback(): void {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
      }
      this.render();
    }

    disconnectedCallback(): void {
      this.controller?.destroy();
      this.controller = null;
    }

    attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
      if (oldVal === newVal) return;
      if (name === 'src' || name === 'game' || name === 'base-url') {
        this.render();
      } else if (name === 'theme' && newVal) {
        this.controller?.setTheme(newVal);
      } else if (name === 'muted') {
        this.controller?.setMuted(newVal !== null && newVal !== 'false');
      }
    }

    pause(): void {
      this.controller?.pause();
    }

    resume(): void {
      this.controller?.resume();
    }

    restart(seed?: string): void {
      this.controller?.restart(seed);
    }

    setMuted(muted: boolean): void {
      this.controller?.setMuted(muted);
    }

    setTheme(theme: string | Partial<ThemeTokens>): void {
      this.controller?.setTheme(theme);
    }

    private resolveSrc(): string {
      const direct = this.getAttribute('src');
      const game = this.getAttribute('game');
      const baseUrl = (this.getAttribute('base-url') ?? './games').replace(/\/$/, '');
      const raw = direct || (game ? `${baseUrl}/${game}/index.html` : '');
      if (!raw) return '';
      const url = new URL(raw, window.location.href);
      url.searchParams.set('channel', this.channelId);
      const theme = this.getAttribute('theme');
      if (theme) url.searchParams.set('theme', theme);
      if (this.hasAttribute('muted') && this.getAttribute('muted') !== 'false') {
        url.searchParams.set('muted', '1');
      }
      if (this.hasAttribute('auto-start') && this.getAttribute('auto-start') !== 'false') {
        url.searchParams.set('autoStart', '1');
      }
      return url.toString();
    }

    private render(): void {
      if (!this.shadowRoot) return;
      this.controller?.destroy();
      const src = this.resolveSrc();

      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: block;
            width: 100%;
            height: 100%;
            min-height: 420px;
            overflow: hidden;
            border-radius: inherit;
          }
          iframe {
            width: 100%;
            height: 100%;
            border: 0;
            display: block;
            background: transparent;
          }
        </style>
        <iframe
          allow="autoplay; vibrate; fullscreen"
          sandbox="allow-scripts allow-same-origin"
          src="${src}"
        ></iframe>
      `;

      this.iframe = this.shadowRoot.querySelector('iframe');
      if (this.iframe) {
        this.controller = createHostController(this.iframe, { channelId: this.channelId });
        this.controller.onAny((msg) => {
          const domEventName = msg.type.replace(/:/g, '-');
          this.dispatchEvent(
            new CustomEvent(domEventName, {
              detail: msg.payload,
              bubbles: true,
              composed: true,
            }),
          );
        });
      }
    }
  }

  window.customElements.define(tagName, EzGameElement);
}
