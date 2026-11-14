//! The `ask` tool: a question to the person on a card, with up to four
//! short choices, answered with a choice or the person's own words. The
//! turn waits for the answer, at every level, and the answer grants
//! nothing. A question never expires; the turn's Stop ends the wait. In a
//! conversation an app's backend started, nobody is there to answer, and
//! the tool says so at once.

use ports::async_trait;
use serde_json::{Value, json};
use toolkit::js;

use crate::dispatch::{QuestionAnswer, ToolRun};
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, js_string};

struct Ask;

#[async_trait]
impl Body for Ask {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let question = js::trim(&js_string(args.get("question"))).to_string();
        let choices: Vec<String> = match args.get("choices") {
            Some(Value::Array(choices)) => choices.iter().map(js::string_of).collect(),
            _ => Vec::new(),
        };
        let words = match run.question(&question, &choices).await {
            QuestionAnswer::Choice(choice) => format!("The person chose: {choice}"),
            QuestionAnswer::Text(text) => format!("The person answered: {text}"),
            QuestionAnswer::Nobody => "Nobody can answer now: no person takes part in this conversation. Decide yourself, or end with what you have.".into(),
            QuestionAnswer::Declined => "The person closed the question without an answer.".into(),
            QuestionAnswer::Stopped => "The question was not answered: the turn was stopped.".into(),
        };
        Ok(Answer::text(words))
    }
}

pub fn ask_tool() -> Tool {
    Tool::core(
        definition(
            "ask",
            "Asks the person one question on a card and waits for the answer: one of the choices you offer, or their own words; you go on with it in the same turn. Use it rather than asking in your reply when you need their decision or a fact only they know to go on; keep the question short and offer choices when the answer is likely one of a few.",
            json!({
                "type": "object",
                "properties": {
                    "question": { "type": "string", "description": "The question" },
                    "choices": {
                        "type": "array",
                        "items": { "type": "string" },
                        "minItems": 2,
                        "maxItems": 4,
                        "description": "Short answers the person can pick; they may answer in their own words instead",
                    },
                },
                "required": ["question"],
            }),
        ),
        "Ask the person",
        false,
        false,
        Ask,
    )
    .declared(None)
    .brief("Asks the person one question on a card and waits for the answer. Use it when you need their decision or a fact only they know; offer short choices when the answer is likely one of them.")
}
