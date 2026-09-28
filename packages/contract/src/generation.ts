/**
 * Generation: the OpenAI-compatible half of the inference contract. The
 * Server answers its generation routes in the OpenAI shape; the one body
 * typed here is `/v1/audio/speech`'s, whose fields go beyond that shape.
 */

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
