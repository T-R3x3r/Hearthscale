/**
 * The one token estimator, shared by every layer ceiling, the context
 * meter and the harness view: characters over four, the rate the curated
 * models average, applied to the text the model sees.
 */
export function tokensOf(text: string): number {
  return Math.ceil(text.length / 4);
}
