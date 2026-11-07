//! Pasting through the clipboard with read receipts, after Handy's
//! `paste_tx` (MIT, Copyright (c) 2025 CJ Pais; `LICENSE-Handy` beside this
//! crate's manifest). A paste key is only queued when it is sent, and the
//! program reads the clipboard whenever it gets to it, so a fixed wait can
//! put the old clipboard back first. The text is promised instead, with
//! delayed rendering, and `WM_RENDERFORMAT` tells this window when a program
//! reads it. What the clipboard held comes back once the reads go quiet, and
//! only while the clipboard is still this paste's: a person's newer copy
//! wins. Only a read after the paste keys counts: one before is a program that
//! listens to the clipboard and heard the change. The keys wait until such a
//! program lets go, for a program that finds the clipboard held pastes nothing and
//! says nothing.
//!
//! What the clipboard held never comes back before the program has had its time
//! to read: a program that read then gets the person's copy. And once another
//! program has taken the clipboard the keys do not go, for the same reason.
//! Where the clipboard stays busy until the paste ends, the window renders the
//! text as it goes, so the clipboard never keeps a promise that nobody renders.
//!
//! Clipboard ownership and delayed rendering belong to a thread with a message
//! loop, which the thread of the actions runs while a paste lasts, and the keys go
//! from another, for the program blocks in its read until this loop answers. The
//! next action waits until both have ended.

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Once;
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{
    ERROR_SUCCESS, GlobalFree, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, SetLastError, WPARAM,
};
use windows::Win32::Graphics::Gdi::{DeleteObject, HGDIOBJ};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
    GetClipboardSequenceNumber, GetOpenClipboardWindow, OpenClipboard, RegisterClipboardFormatW,
    SetClipboardData,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Memory::{
    GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock,
};
use windows::Win32::System::Ole::{
    CF_BITMAP, CF_DSPBITMAP, CF_DSPENHMETAFILE, CF_DSPMETAFILEPICT, CF_DSPTEXT, CF_ENHMETAFILE,
    CF_METAFILEPICT, CF_OWNERDISPLAY, CF_PALETTE, CF_UNICODETEXT,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_V};
use windows::Win32::UI::WindowsAndMessaging::{
    CopyImage, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GDI_IMAGE_TYPE,
    GetMessageW, HWND_MESSAGE, IMAGE_FLAGS, KillTimer, MSG, PostQuitMessage, RegisterClassW,
    SetTimer, WINDOW_EX_STYLE, WINDOW_STYLE, WM_DESTROYCLIPBOARD, WM_RENDERALLFORMATS,
    WM_RENDERFORMAT, WM_TIMER, WNDCLASSW,
};
use windows::core::{PCWSTR, w};

use super::input::{chord, in_turn, others_wait, ready};
use super::wide_z;
use crate::protocol::answered;

/// How long after the last read the text stays: some programs read twice.
const QUIET: Duration = Duration::from_millis(200);
/// The longest the text stays on the clipboard after the keys with no read. A
/// program that listens to the clipboard may read first, and the system then keeps
/// what was rendered, so the read of the program pasted into goes unseen.
const LONGEST: Duration = Duration::from_secs(8);
/// How long after the keys an action asked meanwhile gets its turn, where no read
/// was seen.
const GIVE_WAY: Duration = Duration::from_secs(1);
/// How long the text stays when the keys could not be sent.
const UNSENT: Duration = Duration::from_millis(500);
/// How long the answer waits for the first read.
const ANSWER_BY: Duration = Duration::from_millis(500);
/// How long the clipboard stays free before the keys go: a program that listens
/// to it opens it several times in a row.
const FREE: Duration = Duration::from_millis(60);
/// The longest the keys wait for that.
const FREE_BY: Duration = Duration::from_secs(1);
const FREE_LOOK: Duration = Duration::from_millis(2);
/// How long a busy clipboard is tried, and at what pause.
const OPEN_TRIES: u32 = 40;
const OPEN_PAUSE: Duration = Duration::from_millis(25);
const TICK_MS: u32 = 25;
const TIMER: usize = 1;
/// The largest clipboard format kept to put back.
const MOST_FORMAT_BYTES: usize = 64 * 1024 * 1024;

const CLASS: PCWSTR = w!("HearthscalePaste");
const IMAGE_BITMAP: GDI_IMAGE_TYPE = GDI_IMAGE_TYPE(0);
const LR_CREATEDIBSECTION: IMAGE_FLAGS = IMAGE_FLAGS(0x2000);

/// Where the paste keys are.
enum Keys {
    /// They wait until the clipboard is free.
    Waiting,
    /// They are on their way, and a read from now on is the program's.
    Out,
    /// They did not go out, and why.
    Unsent(String),
}

fn keys_of(keys: &Mutex<Keys>) -> MutexGuard<'_, Keys> {
    keys.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sends the paste keys once the clipboard is free, unless they were called off.
fn send_keys(keys: &Mutex<Keys>, front: i64) -> Result<(), String> {
    clipboard_free();
    // The person may have moved on while the old clipboard was read.
    ready(front)?;
    {
        let mut keys = keys_of(keys);
        if !matches!(*keys, Keys::Waiting) {
            return Ok(());
        }
        *keys = Keys::Out;
    }
    chord(&[VK_CONTROL], VK_V, false)
}

struct Paste {
    id: u64,
    text: String,
    formats: RefCell<Vec<(u32, Vec<u8>)>>,
    bitmap: Cell<Option<HANDLE>>,
    /// The clipboard's sequence number once it held this text.
    sequence: Cell<u32>,
    published: Cell<Instant>,
    keys: Arc<Mutex<Keys>>,
    /// When a tick first saw the keys out.
    sent: Cell<Option<Instant>>,
    last_read: Cell<Option<Instant>>,
    /// Another program took the clipboard.
    lost: Cell<bool>,
    answered: Cell<bool>,
    /// The ticks a busy clipboard kept what it held from coming back.
    back_tries: Cell<u32>,
}

thread_local! {
    static NOW: RefCell<Option<Rc<Paste>>> = const { RefCell::new(None) };
}

impl Drop for Paste {
    fn drop(&mut self) {
        if let Some(bitmap) = self.bitmap.take() {
            let _ = unsafe { DeleteObject(HGDIOBJ(bitmap.0)) };
        }
    }
}

impl Paste {
    fn answer(&self, result: Result<(), String>) {
        if !self.answered.replace(true) {
            answered(self.id, result);
        }
    }

    /// Whether the clipboard still holds this paste's text.
    fn ours(&self) -> bool {
        !self.lost.get() && unsafe { GetClipboardSequenceNumber() } == self.sequence.get()
    }

    /// Keeps the keys from going out, once the clipboard is another program's.
    fn call_off(&self) {
        let mut keys = keys_of(&self.keys);
        if matches!(*keys, Keys::Waiting) {
            *keys =
                Keys::Unsent("Another program took the clipboard, so nothing was pasted.".into());
        }
    }

    fn over(&self, now: Instant, unsent: bool) -> bool {
        if self.lost.get() {
            return true;
        }
        if unsent {
            return now.duration_since(self.published.get()) >= UNSENT;
        }
        let Some(sent) = self.sent.get() else {
            return false;
        };
        let waited = now.duration_since(sent);
        self.last_read
            .get()
            .is_some_and(|read| now.duration_since(read) >= QUIET)
            || waited >= LONGEST
            || (waited >= GIVE_WAY && others_wait())
    }

    fn tick(&self, window: HWND) {
        let now = Instant::now();
        let unsent = match &*keys_of(&self.keys) {
            Keys::Waiting => None,
            Keys::Out => {
                if self.sent.get().is_none() {
                    self.sent.set(Some(now));
                }
                None
            }
            Keys::Unsent(why) => Some(why.clone()),
        };
        if unsent.is_none()
            && (self.last_read.get().is_some()
                || self
                    .sent
                    .get()
                    .is_some_and(|sent| now.duration_since(sent) >= ANSWER_BY))
        {
            self.answer(Ok(()));
        }
        if !self.over(now, unsent.is_some()) {
            return;
        }
        if self.ours() && !unsafe { self.put_back(window) } {
            self.back_tries.set(self.back_tries.get() + 1);
            if self.back_tries.get() < OPEN_TRIES {
                return;
            }
        }
        self.answer(unsent.map_or(Ok(()), Err));
        unsafe {
            let _ = KillTimer(Some(window), TIMER);
            PostQuitMessage(0);
        }
    }

    unsafe fn render(&self) {
        let text: Vec<u16> = self.text.encode_utf16().chain(Some(0)).collect();
        unsafe {
            let Ok(memory) = GlobalAlloc(GMEM_MOVEABLE, text.len() * 2) else {
                return;
            };
            let target = GlobalLock(memory).cast::<u16>();
            if target.is_null() {
                let _ = GlobalFree(Some(memory));
                return;
            }
            std::ptr::copy_nonoverlapping(text.as_ptr(), target, text.len());
            let _ = GlobalUnlock(memory);
            if SetClipboardData(u32::from(CF_UNICODETEXT.0), Some(HANDLE(memory.0))).is_err() {
                let _ = GlobalFree(Some(memory));
            }
        }
    }

    /// Reads what the clipboard holds now, to put it back.
    unsafe fn keep(&self, window: HWND) -> Result<(), String> {
        unsafe {
            open(window)?;
            let mut formats = Vec::new();
            let mut format = 0;
            loop {
                format = EnumClipboardFormats(format);
                if format == 0 {
                    break;
                }
                if format == u32::from(CF_BITMAP.0) {
                    if let Ok(handle) = GetClipboardData(format)
                        && let Ok(copy) = CopyImage(handle, IMAGE_BITMAP, 0, 0, LR_CREATEDIBSECTION)
                    {
                        self.bitmap.set(Some(copy));
                    }
                    continue;
                }
                if [
                    CF_ENHMETAFILE,
                    CF_METAFILEPICT,
                    CF_DSPENHMETAFILE,
                    CF_DSPBITMAP,
                    CF_DSPMETAFILEPICT,
                    CF_DSPTEXT,
                    CF_OWNERDISPLAY,
                    CF_PALETTE,
                ]
                .iter()
                .any(|kind| u32::from(kind.0) == format)
                {
                    continue;
                }
                let Ok(handle) = GetClipboardData(format) else {
                    continue;
                };
                let memory = HGLOBAL(handle.0);
                let size = GlobalSize(memory);
                if size == 0 || size > MOST_FORMAT_BYTES {
                    continue;
                }
                let bytes = GlobalLock(memory).cast::<u8>();
                if bytes.is_null() {
                    continue;
                }
                formats.push((format, std::slice::from_raw_parts(bytes, size).to_vec()));
                let _ = GlobalUnlock(memory);
            }
            let _ = CloseClipboard();
            *self.formats.borrow_mut() = formats;
        }
        Ok(())
    }

    /// Promises the text, kept out of the clipboard's history and of its
    /// cloud copy; answers the clipboard's sequence number.
    unsafe fn publish(&self, window: HWND) -> Result<u32, String> {
        unsafe {
            open(window)?;
            let emptied = EmptyClipboard();
            for (name, value) in [
                ("ExcludeClipboardContentFromMonitorProcessing", 1u32),
                ("CanIncludeInClipboardHistory", 0),
                ("CanUploadToCloudClipboard", 0),
            ] {
                let format = RegisterClipboardFormatW(PCWSTR(wide_z(name).as_ptr()));
                if format == 0 {
                    continue;
                }
                let Ok(memory) = GlobalAlloc(GMEM_MOVEABLE, size_of::<u32>()) else {
                    continue;
                };
                let target = GlobalLock(memory).cast::<u32>();
                if target.is_null() {
                    let _ = GlobalFree(Some(memory));
                    continue;
                }
                *target = value;
                let _ = GlobalUnlock(memory);
                if SetClipboardData(format, Some(HANDLE(memory.0))).is_err() {
                    let _ = GlobalFree(Some(memory));
                }
            }
            SetLastError(ERROR_SUCCESS);
            let promised = SetClipboardData(u32::from(CF_UNICODETEXT.0), None);
            let _ = CloseClipboard();
            emptied.map_err(|_| "The clipboard could not be emptied.")?;
            if let Err(e) = promised
                && e.code().is_err()
            {
                return Err("The clipboard did not take the text.".into());
            }
            Ok(GetClipboardSequenceNumber())
        }
    }

    /// Puts back what the clipboard held; false while the clipboard is busy.
    unsafe fn put_back(&self, window: HWND) -> bool {
        unsafe {
            if OpenClipboard(Some(window)).is_err() {
                return false;
            }
            let _ = EmptyClipboard();
            for (format, bytes) in self.formats.borrow().iter() {
                let Ok(memory) = GlobalAlloc(GMEM_MOVEABLE, bytes.len()) else {
                    continue;
                };
                let target = GlobalLock(memory).cast::<u8>();
                if target.is_null() {
                    let _ = GlobalFree(Some(memory));
                    continue;
                }
                std::ptr::copy_nonoverlapping(bytes.as_ptr(), target, bytes.len());
                let _ = GlobalUnlock(memory);
                if SetClipboardData(*format, Some(HANDLE(memory.0))).is_err() {
                    let _ = GlobalFree(Some(memory));
                }
            }
            if let Some(bitmap) = self.bitmap.take() {
                let _ = SetClipboardData(u32::from(CF_BITMAP.0), Some(bitmap));
            }
            let _ = CloseClipboard();
        }
        true
    }
}

/// Waits until no program has held the clipboard for a moment.
fn clipboard_free() {
    let started = Instant::now();
    let mut held = started;
    while held.elapsed() < FREE && started.elapsed() < FREE_BY {
        if unsafe { GetOpenClipboardWindow() }.is_ok() {
            held = Instant::now();
        }
        thread::sleep(FREE_LOOK);
    }
}

/// Opens the clipboard, which another program may hold for a moment.
unsafe fn open(window: HWND) -> Result<(), String> {
    for _ in 0..OPEN_TRIES {
        if unsafe { OpenClipboard(Some(window)) }.is_ok() {
            return Ok(());
        }
        thread::sleep(OPEN_PAUSE);
    }
    Err("The clipboard could not be opened.".into())
}

unsafe extern "system" fn messages(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let now = NOW.with_borrow(Clone::clone);
    match (message, now) {
        (WM_RENDERFORMAT, Some(paste)) => {
            if matches!(*keys_of(&paste.keys), Keys::Out) {
                paste.last_read.set(Some(Instant::now()));
            }
            if wparam.0 as u32 == u32::from(CF_UNICODETEXT.0) {
                unsafe { paste.render() };
            }
            LRESULT(0)
        }
        (WM_RENDERALLFORMATS, Some(paste)) => {
            unsafe {
                if open(window).is_ok() {
                    if paste.ours() {
                        paste.render();
                    }
                    let _ = CloseClipboard();
                }
            }
            LRESULT(0)
        }
        (WM_DESTROYCLIPBOARD, Some(paste)) => {
            paste.lost.set(true);
            paste.call_off();
            LRESULT(0)
        }
        (WM_TIMER, Some(paste)) => {
            paste.tick(window);
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(window, message, wparam, lparam) },
    }
}

fn message_window() -> Result<HWND, String> {
    static CLASS_ONCE: Once = Once::new();
    let module = unsafe { GetModuleHandleW(None) }.map_err(|e| e.message())?;
    CLASS_ONCE.call_once(|| {
        let class = WNDCLASSW {
            lpfnWndProc: Some(messages),
            hInstance: module.into(),
            lpszClassName: CLASS,
            ..Default::default()
        };
        unsafe { RegisterClassW(&class) };
    });
    unsafe {
        CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            CLASS,
            w!("Hearthscale paste"),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            Some(module.into()),
            None,
        )
    }
    .map_err(|e| e.message())
}

fn run(id: u64, text: String, front: i64) -> Result<(), String> {
    ready(front)?;
    let window = message_window()?;
    let paste = Rc::new(Paste {
        id,
        text,
        formats: RefCell::default(),
        bitmap: Cell::new(None),
        sequence: Cell::new(0),
        published: Cell::new(Instant::now()),
        keys: Arc::new(Mutex::new(Keys::Waiting)),
        sent: Cell::new(None),
        last_read: Cell::new(None),
        lost: Cell::new(false),
        answered: Cell::new(false),
        back_tries: Cell::new(0),
    });
    NOW.set(Some(paste.clone()));
    let published = unsafe {
        paste.keep(window).and_then(|()| {
            paste.publish(window).inspect_err(|_| {
                paste.put_back(window);
            })
        })
    };
    let sequence = match published {
        Ok(sequence) => sequence,
        Err(words) => {
            let _ = unsafe { DestroyWindow(window) };
            NOW.set(None);
            return Err(words);
        }
    };
    paste.sequence.set(sequence);
    paste.published.set(Instant::now());
    let keys = paste.keys.clone();
    let sender = thread::spawn(move || {
        if let Err(why) = send_keys(&keys, front) {
            *keys_of(&keys) = Keys::Unsent(why);
        }
    });
    unsafe {
        let _ = SetTimer(Some(window), TIMER, TICK_MS, None);
        let mut message = MSG::default();
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            DispatchMessageW(&message);
        }
        let _ = DestroyWindow(window);
        NOW.set(None);
    }
    let _ = sender.join();
    Ok(())
}

/// Pastes text into the window `front`. The answer comes at the first read,
/// or soon after the keys go out where no read is seen, as when a clipboard
/// manager read the text first; what the clipboard held comes back later.
pub fn paste(id: u64, text: String, front: i64) {
    in_turn(move || {
        if let Err(words) = run(id, text, front) {
            answered(id, Err(words));
        }
    });
}
