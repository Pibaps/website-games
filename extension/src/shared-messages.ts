import type { Cartridge, Catalog, PageContext } from '@webarcade/shared';

export interface ExtensionSettings {
  pioneerUsername: string;
  selectedModel: string;
  useVision: boolean;
  autoArcadeMode: boolean;
  debugMode: boolean;
  serverBaseUrl: string;
  githubRawBaseUrl: string;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  pioneerUsername: 'Pionnier',
  selectedModel: 'google/gemini-3.5-flash-lite',
  useVision: false,
  autoArcadeMode: false,
  debugMode: true,
  serverBaseUrl: 'http://localhost:3847',
  githubRawBaseUrl: '',
};

export const AVAILABLE_MODELS = [
  // === MODÈLES GOOGLE GEMINI GRATUITS (Google AI Studio - Ultra rapide & Multimodal) ===
  { id: 'google/gemini-3.5-flash-lite', label: '⚡ Gemini 3.5 Flash-Lite (Recommandé - Ultra rapide ~2s & 100% Gratuit)' },
  { id: 'google/gemini-3.6-flash', label: '⚡ Gemini 3.6 Flash (Très rapide & Multimodal)' },
  { id: 'google/gemini-3.8-flash', label: '⚡ Gemini 3.8 Flash (Dernière génération Flash)' },
  { id: 'google/gemini-3.1-flash-lite', label: '⚡ Gemini 3.1 Flash-Lite (Léger)' },
  { id: 'google/gemini-3-flash-preview', label: '🧪 Gemini 3 Flash Preview' },
  { id: 'google/gemini-2.5-flash', label: '⚡ Gemini 2.5 Flash (Éprouvé)' },
  { id: 'google/gemini-2.5-flash-lite', label: '⚡ Gemini 2.5 Flash-Lite (Léger)' },
  { id: 'google/gemini-2.5-pro', label: '🧠 Gemini 2.5 Pro (Raisonnement avancé)' },

  // === MODÈLES OPENROUTER GRATUITS (100% $0 / token via clé OpenRouter) ===
  { id: 'openrouter/free', label: '🆓 OpenRouter Free Auto-Router (Routeur gratuit automatique)' },
  { id: 'cohere/north-mini-code:free', label: '🆓 Cohere North Mini Code (Spécialisé Code Arcade)' },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: '🆓 NVIDIA Nemotron 3.5 Lightning (Rapide)' },
  { id: 'nvidia/nemotron-3.5-super-vl:free', label: '🆓 NVIDIA Nemotron 3.5 Super VL (Multimodal Vision)' },
  { id: 'google/gemma-4-31b-it:free', label: '🆓 Google Gemma 4 31B IT (Open-Weights Google)' },
  { id: 'liquid/lfm-2.5-2.6b:free', label: '🆓 Liquid LFM 2.5 (Très réactif)' },

  // === HORS-LIGNE ===
  { id: 'demo/instant-arcade', label: '⚡ Mode Démo Hors-Ligne (Générateur instantané sans appel IA)' },
];

export type BackgroundRequestMessage =
  | { type: 'WA_CHECK_CARTRIDGE'; url: string }
  | { type: 'WA_CAPTURE_SCREENSHOT' }
  | {
      type: 'WA_GENERATE_GAME';
      context: PageContext;
      model: string;
      pioneerUsername: string;
      useVision: boolean;
    }
  | {
      type: 'WA_PUBLISH_GAME';
      cartridge: Cartridge;
    }
  | { type: 'WA_FETCH_CATALOG' }
  | { type: 'WA_GET_SETTINGS' }
  | { type: 'WA_SAVE_SETTINGS'; settings: Partial<ExtensionSettings> }
  | {
      type: 'WA_REMOTE_LOG';
      entry: {
        timestamp?: string;
        source: 'EXT:CONTENT' | 'EXT:BG' | 'EXT:POPUP';
        level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
        event: string;
        details?: unknown;
        url?: string;
      };
    };

export type ContentScriptMessage =
  | { type: 'WA_GET_PAGE_STATUS' }
  | { type: 'WA_TRIGGER_PLAY' }
  | { type: 'WA_TRIGGER_GENERATE'; model?: string; useVision?: boolean }
  | { type: 'WA_TRIGGER_DEMO'; index?: number };

export interface PageArcadeStatus {
  url: string;
  canonicalKey: string;
  cartridgeId: string;
  hasCartridge: boolean;
  selectorsValid: boolean;
  matchRatio: number;
  cartridge: Cartridge | null;
  isDraft: boolean;
  isPlaying: boolean;
}
