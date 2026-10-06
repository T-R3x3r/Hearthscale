//! The frames of a room: each member's one stream to the opener carries
//! JSON frames, each behind its length as four big-endian bytes. A member
//! says hello and sends messages; the opener welcomes it, tells it who
//! comes and goes, and relays the other members' messages. Nothing else
//! is a frame: anything else ends the connection.

use contract::peers::PEER_MESSAGE_BYTES;
use iroh::endpoint::{ReadExactError, RecvStream, SendStream};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::mpsc;

/// The longest frame: one message and its envelope.
const FRAME_BYTES: usize = PEER_MESSAGE_BYTES + 4 * 1024;
/// How many frames wait for a slow far side before it counts as fallen
/// behind.
const QUEUE: usize = 256;

/// What a member sends the opener.
#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
pub enum FromMember {
    Hello { secret: String, app: String },
    Message { data: Value },
}

/// What the opener sends a member.
#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
pub enum ToMember {
    /// The members already in the room, the opener first.
    Welcome {
        peers: Vec<String>,
    },
    Joined {
        peer: String,
    },
    Left {
        peer: String,
    },
    Message {
        from: String,
        data: Value,
    },
}

/// Why a stream gave no frame.
pub enum Fault {
    /// The connection is gone.
    Lost,
    /// The far side sent something that is not a frame of a room.
    Bad,
}

/// The next frame of a stream; none once the far side finished it.
pub async fn read<T: DeserializeOwned>(recv: &mut RecvStream) -> Result<Option<T>, Fault> {
    let mut length = [0u8; 4];
    match recv.read_exact(&mut length).await {
        Ok(()) => {}
        Err(ReadExactError::FinishedEarly(0)) => return Ok(None),
        Err(ReadExactError::FinishedEarly(_)) => return Err(Fault::Bad),
        Err(ReadExactError::ReadError(_)) => return Err(Fault::Lost),
    }
    let length = u32::from_be_bytes(length) as usize;
    if length > FRAME_BYTES {
        return Err(Fault::Bad);
    }
    let mut frame = vec![0u8; length];
    recv.read_exact(&mut frame).await.map_err(|e| match e {
        ReadExactError::FinishedEarly(_) => Fault::Bad,
        ReadExactError::ReadError(_) => Fault::Lost,
    })?;
    serde_json::from_slice(&frame)
        .map(Some)
        .map_err(|_| Fault::Bad)
}

/// Whether a message's data fits a frame.
pub fn fits(data: &Value) -> bool {
    serde_json::to_vec(data).is_ok_and(|json| json.len() <= PEER_MESSAGE_BYTES)
}

/// The writing half of a stream: frames queue here and a task of their
/// own writes them in order, so a slow far side never holds up the
/// caller. The stream finishes once the writer is dropped.
pub struct Writer(mpsc::Sender<Vec<u8>>);

impl Writer {
    pub fn start(mut send: SendStream) -> Writer {
        let (queue, mut frames) = mpsc::channel::<Vec<u8>>(QUEUE);
        tokio::spawn(async move {
            while let Some(frame) = frames.recv().await {
                let length = (frame.len() as u32).to_be_bytes();
                if send.write_all(&length).await.is_err() || send.write_all(&frame).await.is_err() {
                    return;
                }
            }
            let _ = send.finish();
        });
        Writer(queue)
    }

    /// Queues one frame; false when the far side has fallen behind or the
    /// stream has ended.
    pub fn send<T: Serialize>(&self, frame: &T) -> bool {
        serde_json::to_vec(frame).is_ok_and(|json| self.0.try_send(json).is_ok())
    }
}
