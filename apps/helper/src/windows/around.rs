//! The text around the cursor of the focused field in the program in front,
//! through UI Automation. A field that is a password gives no text and says so,
//! and a program that gives no text answers nothing. A program can take long to
//! answer, so the read runs on a thread of its own and the answer does not wait
//! past `LONGEST_WAIT`.

use std::sync::mpsc;
use std::time::Duration;

use serde_json::{Value, json};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationTextPattern, TextPatternRangeEndpoint_End,
    TextPatternRangeEndpoint_Start, TextUnit_Character, UIA_TextPatternId,
};

use crate::protocol;

/// The most characters read on each side of the cursor.
const MOST: i32 = 1024;
const LONGEST_WAIT: Duration = Duration::from_millis(400);

fn read() -> windows::core::Result<Value> {
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)?;
        let element = automation.GetFocusedElement()?;
        if element.CurrentIsPassword()?.as_bool() {
            return Ok(json!({ "before": "", "selected": "", "after": "", "password": true }));
        }
        let pattern: IUIAutomationTextPattern = element.GetCurrentPatternAs(UIA_TextPatternId)?;
        let selection = pattern.GetSelection()?;
        if selection.Length()? == 0 {
            return Ok(Value::Null);
        }
        let range = selection.GetElement(0)?;
        let before = range.Clone()?;
        before.MoveEndpointByRange(
            TextPatternRangeEndpoint_End,
            &range,
            TextPatternRangeEndpoint_Start,
        )?;
        before.MoveEndpointByUnit(TextPatternRangeEndpoint_Start, TextUnit_Character, -MOST)?;
        let after = range.Clone()?;
        after.MoveEndpointByRange(
            TextPatternRangeEndpoint_Start,
            &range,
            TextPatternRangeEndpoint_End,
        )?;
        after.MoveEndpointByUnit(TextPatternRangeEndpoint_End, TextUnit_Character, MOST)?;
        Ok(json!({
            "before": before.GetText(MOST)?.to_string(),
            "selected": range.GetText(MOST)?.to_string(),
            "after": after.GetText(MOST)?.to_string(),
        }))
    }
}

/// Answers the text around the cursor, or null.
pub fn around(id: u64) {
    std::thread::spawn(move || {
        let (told, heard) = mpsc::channel();
        std::thread::spawn(move || {
            let _ = told.send(read().unwrap_or(Value::Null));
        });
        let around = heard.recv_timeout(LONGEST_WAIT).unwrap_or(Value::Null);
        protocol::send(json!({ "id": id, "around": around }));
    });
}
