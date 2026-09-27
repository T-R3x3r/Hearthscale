/**
 * The `ask` tool: a question to the person on a card, with up to four
 * short choices, answered with a choice or the person's own words. The
 * turn waits for the answer, at every level, and the answer grants
 * nothing. A question never expires; the turn's Stop ends the wait. In a
 * conversation an app's backend started, nobody is there to answer, and
 * the tool says so at once.
 */
import type { CoreTool } from './types.ts';

export const askTool: CoreTool = {
  title: 'Ask the person',
  definition: {
    name: 'ask',
    description:
      'Asks the person one question on a card and waits for the answer: one of the choices you offer, or their own words; you go on with it in the same turn. Use it rather than asking in your reply when you need their decision or a fact only they know to go on; keep the question short and offer choices when the answer is likely one of a few.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'The question' },
        choices: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 4,
          description:
            'Short answers the person can pick; they may answer in their own words instead',
        },
      },
      required: ['question'],
    },
  },
  declared: {},
  mutating: false,
  outbound: false,
  target: () => null,
  async body(args, run) {
    const question = String(args.question).trim();
    const choices = Array.isArray(args.choices) ? args.choices.map(String) : [];
    const answer = await run.question({ question, choices });
    const words =
      'choice' in answer
        ? `The person chose: ${answer.choice}`
        : 'text' in answer
          ? `The person answered: ${answer.text}`
          : answer.unanswered === 'nobody'
            ? 'Nobody can answer now: no person takes part in this conversation. Decide yourself, or end with what you have.'
            : answer.unanswered === 'declined'
              ? 'The person closed the question without an answer.'
              : 'The question was not answered: the turn was stopped.';
    return [{ kind: 'text', text: words }];
  },
};
