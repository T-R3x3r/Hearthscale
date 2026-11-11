//! The one token estimator, shared by every layer ceiling, the context
//! meter and the harness view, applied to the text the model sees. Many
//! tokenizers give each digit a token of its own, and the commas, points,
//! dashes and colons between digits too, so a digit and any character
//! beside a digit that is not a letter count one token each; the rest
//! counts four characters to a token, the rate prose averages.

pub fn tokens_of(text: &str) -> u64 {
    let mut tight = 0u64;
    let mut loose = 0u64;
    let mut before: Option<char> = None;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        let digit = c.is_ascii_digit();
        let beside = !c.is_alphabetic()
            && (before.is_some_and(|b| b.is_ascii_digit())
                || chars.peek().is_some_and(char::is_ascii_digit));
        if digit || beside {
            tight += 1;
        } else {
            loose += c.len_utf16() as u64;
        }
        before = Some(c);
    }
    tight + loose.div_ceil(4)
}
