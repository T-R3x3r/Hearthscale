/**
 * Generation: the OpenAI-compatible half of the contract.
 *
 * The inference client serves these shapes on OpenAI-compatible routes
 * (`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`,
 * `/v1/images/generations`, `/v1/audio/*`). Only the subset the product
 * actually uses is typed here — this file is the source of truth for that
 * subset, not a transcription of the whole OpenAI surface.
 */

export interface ImageGenerationRequest {
  prompt: string;
  /** The image model to render with; the host's selected one when absent. */
  model?: string;
}

/** Speech or music request; the response body is WAV audio. */
export interface AudioSpeechRequest {
  model: string;
  /** Speech text, or music lyrics passed to the pipeline as written. */
  input: string;
  voice?: string;
  speed?: number;
  response_format?: string;
  /** Required musical description for music models. */
  instructions?: string;
  /** Music duration upper bound in seconds, from 1 to 300. */
  duration?: number;
  seed?: number;
  steps?: number;
  guidance_scale?: number;
}

export interface ImageGenerationResponse {
  created: number;
  data: { b64Json: string }[];
}
