import { aiProviderMode, env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { geminiProvider } from './geminiProvider.js';
import { heuristicProvider } from './heuristicProvider.js';

export const getAIProvider = (name) => {
  const mode = (name || aiProviderMode()).toLowerCase();
  if (mode === 'gemini') {
    if (!geminiProvider.isAvailable()) {
      throw new Error('Gemini provider selected but GEMINI_API_KEY is not configured.');
    }
    return geminiProvider;
  }
  return heuristicProvider;
};

export const providerStatus = () => {
  const mode = aiProviderMode();
  return {
    mode,
    geminiConfigured: Boolean(env.geminiApiKey),
    model: env.geminiModel,
    configurationError: env.geminiModel ? null : 'GEMINI_MODEL must be a Gemini model identifier.',
    available: mode !== 'unavailable' && (mode !== 'gemini' || Boolean(env.geminiModel)),
  };
};

/**
 * Runs the configured AI provider, falling back to the deterministic parser if
 * the AI call fails. The provider actually used is always recorded on the
 * invoice so reviewers are never misled about the extraction source.
 */
export const runExtractionProvider = async ({ text, image }) => {
  const mode = aiProviderMode();
  if (mode === 'unavailable') {
    throw new Error(
      'No AI provider is available. Configure GEMINI_API_KEY in server/.env (or set AI_PROVIDER=heuristic).'
    );
  }

  const primary = getAIProvider(mode);
  try {
    const result = await primary.extract({ text, image });
    return { ...result, warnings: result.warnings || [], fallbackUsed: false };
  } catch (error) {
    logger.warn('Primary AI provider failed', { provider: primary.name, error: error.message });
    if (primary.name === 'heuristic') throw error;
    const fallback = await heuristicProvider.extract({ text, image });
    return {
      ...fallback,
      warnings: [
        `AI provider "${primary.name}" failed: ${error.message}`,
        ...(fallback.warnings || []),
        'Fields were extracted with the deterministic fallback parser and must be reviewed carefully.',
      ],
      fallbackUsed: true,
      primaryError: error.message,
    };
  }
};
