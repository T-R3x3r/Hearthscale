//! The thread with a message loop that holds the keyboard hook, the
//! hotkeys and the hook of the window in front: Windows calls each hook on
//! the thread that set it, while that thread waits for messages. Work
//! reaches the thread through a channel, and a `WM_APP` message wakes the
//! loop to run it; a `WM_APP` that another program posts runs nothing.
//! The thread's timer messages go to the hotkeys.

use std::sync::OnceLock;
use std::sync::mpsc::{self, Sender};
use std::thread;

use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    GetMessageW, MSG, PM_NOREMOVE, PeekMessageW, PostThreadMessageW, WM_APP, WM_TIMER,
};

use super::keys;

type Job = Box<dyn FnOnce() + Send>;

/// The thread's id and the sender of its jobs, with the thread started at
/// the first call.
fn thread() -> &'static (u32, Sender<Job>) {
    static THREAD: OnceLock<(u32, Sender<Job>)> = OnceLock::new();
    THREAD.get_or_init(|| {
        let (jobs, waiting) = mpsc::channel::<Job>();
        let (started, id) = mpsc::channel();
        thread::spawn(move || {
            let mut msg = MSG::default();
            // The first call for messages gives the thread its queue, which
            // a posted message needs.
            unsafe {
                let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
            }
            started
                .send(unsafe { GetCurrentThreadId() })
                .expect("the starter waits for the id");
            while unsafe { GetMessageW(&mut msg, None, 0, 0) }.0 > 0 {
                if !msg.hwnd.is_invalid() {
                    continue;
                }
                match msg.message {
                    WM_APP => {
                        for job in waiting.try_iter() {
                            job();
                        }
                    }
                    WM_TIMER => keys::tick(),
                    _ => {}
                }
            }
        });
        (id.recv().expect("the thread sends its id"), jobs)
    })
}

/// Runs `job` on the thread and answers what it returns.
pub fn run<T: Send + 'static>(job: impl FnOnce() -> T + Send + 'static) -> T {
    let (done, result) = mpsc::channel();
    let (id, jobs) = thread();
    jobs.send(Box::new(move || {
        let _ = done.send(job());
    }))
    .expect("the hook thread holds the receiver");
    unsafe {
        PostThreadMessageW(*id, WM_APP, WPARAM(0), LPARAM(0))
            .expect("the hook thread takes messages");
    }
    result.recv().expect("the hook thread runs every job")
}
