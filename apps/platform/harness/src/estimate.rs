//! The one token estimator, shared by every layer ceiling, the context
//! meter and the harness view: characters over four, the rate the curated
//! models average, applied to the text the model sees.

use toolkit::js;

pub fn tokens_of(text: &str) -> u64 {
    (js::length(text) as u64).div_ceil(4)
}
