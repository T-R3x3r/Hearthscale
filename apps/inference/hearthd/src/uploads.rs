//! Uploads: the files media jobs read. Each is sent once, before the job,
//! as the streamed body of `POST /control/uploads` on the contract plane,
//! so a paired Server takes them as this computer's does. An upload is
//! kept under the data root once the free disk holds its stated length
//! above a floor, beside the uploads still arriving, and it is its
//! requester's alone. A render request takes the uploads its input names
//! for the job it queues, and they go when that job ends; one no job has
//! taken goes an hour after it arrived, and the uploads of an earlier run
//! go as the Server starts.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use axum::body::Body;
use axum::extract::State;
use axum::http::{header, HeaderMap};
use axum::response::{IntoResponse, Response};
use axum::Json;
use http_body_util::BodyExt;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;

use crate::contract::UploadAccepted;
use crate::fail::fail;
use crate::server::{principal_of, refuse, Peer};
use crate::state::SharedState;

/// How long an upload no job has taken is kept.
const EXPIRY: Duration = Duration::from_secs(3600);

/// What an upload leaves free on its volume: room for the files the job
/// that reads it writes beside it.
const FLOOR_BYTES: u64 = 500 * 1024 * 1024;

/// How long a refused upload's body is still read.
const LINGER: Duration = Duration::from_secs(2);

/// An upload an input names, as an adapter reads it: its media type and
/// the file of its bytes, which stays until the job that took it ends.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Asset {
    pub media_type: String,
    pub path: PathBuf,
}

impl Asset {
    /// The upload's bytes, read whole.
    pub fn bytes(&self) -> Result<Vec<u8>> {
        std::fs::read(&self.path).context("reading an upload")
    }
}

/// Who reads an upload.
#[derive(PartialEq)]
enum Reader {
    /// Nobody yet: it goes at its expiry.
    Nobody,
    /// The render request being checked.
    Request,
    /// The job that request queued.
    Job(String),
}

struct Held {
    requester: String,
    media_type: String,
    arrived: Instant,
    reader: Reader,
}

#[derive(Default)]
pub struct Uploads {
    held: Mutex<HashMap<String, Held>>,
    /// The bytes the uploads still arriving have stated.
    arriving: Mutex<u64>,
}

/// An upload's file: its id, with its media type's subtype as the
/// extension an engine that tells a file's kind by its name reads, such as
/// `.wav`.
fn path_of(id: &str, media_type: &str) -> PathBuf {
    let subtype: String = media_type
        .split(';')
        .next()
        .and_then(|essence| essence.split('/').nth(1))
        .unwrap_or_default()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect();
    let name = if subtype.is_empty() {
        id.to_owned()
    } else {
        format!("{id}.{subtype}")
    };
    crate::paths::uploads_dir().join(name)
}

fn remove_file(path: &std::path::Path) {
    if let Err(e) = std::fs::remove_file(path) {
        if e.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!("{}: {e}", path.display());
        }
    }
}

/// An amount of bytes in the words the memory plans use.
fn amount(bytes: u64) -> String {
    crate::memory::amount(bytes.div_ceil(1024 * 1024))
}

fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}

/// An upload under way: its stated length counted against the free disk,
/// and its partial file, both let go when it ends unkept.
struct Arriving<'a> {
    uploads: &'a Uploads,
    id: String,
    length: u64,
    partial: PathBuf,
}

impl Drop for Arriving<'_> {
    fn drop(&mut self) {
        *self.uploads.arriving() -= self.length;
        remove_file(&self.partial);
    }
}

/// The uploads a render request took: the job it queues keeps them, and
/// a refused request lets them go, back to waiting for their expiry, or
/// removed where the Server stored them for that request.
pub struct Taken<'a> {
    uploads: &'a Uploads,
    taken: Vec<(String, Asset)>,
    stored: bool,
}

impl Taken<'_> {
    /// The file of an upload the request took.
    pub fn asset(&self, id: &str) -> Option<&Asset> {
        self.taken
            .iter()
            .find(|(taken, _)| taken == id)
            .map(|(_, asset)| asset)
    }
}

impl Drop for Taken<'_> {
    fn drop(&mut self) {
        let ids: Vec<String> = self.taken.drain(..).map(|(id, _)| id).collect();
        if self.stored {
            self.uploads
                .remove(|id, _| ids.iter().any(|taken| taken == id));
        } else {
            for id in &ids {
                if let Some(upload) = self.uploads.held().get_mut(id) {
                    upload.reader = Reader::Nobody;
                }
            }
        }
    }
}

impl Uploads {
    fn held(&self) -> MutexGuard<'_, HashMap<String, Held>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn arriving(&self) -> MutexGuard<'_, u64> {
        self.arriving.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Removes every upload `pick` names, its record and its file.
    fn remove(&self, pick: impl Fn(&str, &Held) -> bool) {
        let gone: Vec<PathBuf> = {
            let mut held = self.held();
            let ids: Vec<String> = held
                .iter()
                .filter(|(id, upload)| pick(id, upload))
                .map(|(id, _)| id.clone())
                .collect();
            ids.iter()
                .filter_map(|id| Some(path_of(id, &held.remove(id)?.media_type)))
                .collect()
        };
        for path in gone {
            remove_file(&path);
        }
    }

    /// Starts an upload of `length` bytes, refused in words where the free
    /// disk, less the uploads still arriving, would not hold it above the
    /// floor. A disk whose free space cannot be read takes it.
    fn arrive(&self, length: u64) -> Result<Arriving<'_>> {
        let folder = crate::paths::uploads_dir();
        std::fs::create_dir_all(&folder)?;
        let mut arriving = self.arriving();
        if let Ok(free) = fs4::available_space(&folder) {
            let room = free.saturating_sub(FLOOR_BYTES).saturating_sub(*arriving);
            if length > room {
                return Err(fail(
                    "disk_full",
                    format!(
                        "The upload holds {}, and the Server's disk has room for {} more. Free up space on the Server's computer, or send a smaller file.",
                        amount(length),
                        amount(room)
                    ),
                ));
            }
        }
        *arriving += length;
        let id = hex::encode(rand::random::<[u8; 16]>());
        Ok(Arriving {
            uploads: self,
            partial: folder.join(format!("{id}.part")),
            id,
            length,
        })
    }

    /// Keeps an upload whose bytes have all arrived, for its requester, and
    /// answers its id.
    fn keep(
        &self,
        arrived: Arriving<'_>,
        requester: &str,
        media_type: &str,
        reader: Reader,
    ) -> Result<String> {
        std::fs::rename(&arrived.partial, path_of(&arrived.id, media_type))?;
        self.held().insert(
            arrived.id.clone(),
            Held {
                requester: requester.to_owned(),
                media_type: media_type.to_owned(),
                arrived: Instant::now(),
                reader,
            },
        );
        Ok(arrived.id.clone())
    }

    /// Takes the uploads a render request names, each the requester's own
    /// and read by no job. A request that names another's upload, or one
    /// that does not exist, is told there is no such upload.
    pub fn take(&self, requester: &str, ids: &[String]) -> Result<Taken<'_>> {
        let mut held = self.held();
        for id in ids {
            match held.get(id) {
                Some(upload) if upload.requester == requester => {
                    if upload.reader != Reader::Nobody {
                        return Err(invalid(format!("upload {id} is the input of another job")));
                    }
                }
                _ => return Err(invalid(format!("no upload {id}"))),
            }
        }
        let mut taken = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(upload) = held.get_mut(id) {
                upload.reader = Reader::Request;
                taken.push((
                    id.clone(),
                    Asset {
                        media_type: upload.media_type.clone(),
                        path: path_of(id, &upload.media_type),
                    },
                ));
            }
        }
        Ok(Taken {
            uploads: self,
            taken,
            stored: false,
        })
    }

    /// Stores bytes a route holds as an upload its own request takes at
    /// once, and answers it with its file; refused as an upload of their
    /// length is where the disk cannot hold them.
    pub fn store(
        &self,
        requester: &str,
        media_type: &str,
        bytes: &[u8],
    ) -> Result<(Taken<'_>, Asset)> {
        let arriving = self.arrive(bytes.len() as u64)?;
        std::fs::write(&arriving.partial, bytes)?;
        let id = self.keep(arriving, requester, media_type, Reader::Request)?;
        let file = || Asset {
            media_type: media_type.to_owned(),
            path: path_of(&id, media_type),
        };
        let taken = Taken {
            uploads: self,
            taken: vec![(id.clone(), file())],
            stored: true,
        };
        Ok((taken, file()))
    }

    /// Hands the uploads a request took to the job it queued.
    pub(crate) fn hand(&self, mut taken: Taken<'_>, job: &str) {
        let ids: Vec<String> = taken.taken.drain(..).map(|(id, _)| id).collect();
        drop(taken);
        let mut held = self.held();
        for id in ids {
            if let Some(upload) = held.get_mut(&id) {
                upload.reader = Reader::Job(job.to_owned());
            }
        }
    }

    /// Removes the uploads a job read, as it ends.
    pub(crate) fn release(&self, job: &str) {
        self.remove(|_, upload| matches!(&upload.reader, Reader::Job(reader) if reader == job));
    }

    /// Removes every upload no job has taken an hour after it arrived.
    pub fn sweep(&self) {
        self.remove(|_, upload| {
            upload.reader == Reader::Nobody && upload.arrived.elapsed() > EXPIRY
        });
    }
}

/// Removes the uploads an earlier run left, as the Server starts.
pub fn clear() {
    let folder = crate::paths::uploads_dir();
    if let Err(e) = std::fs::remove_dir_all(&folder) {
        if e.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!("{}: {e}", folder.display());
        }
    }
}

/// `POST /control/uploads`: one file a render request will name, its
/// bytes the streamed body, `Content-Type` its media type and
/// `Content-Length` its size.
pub async fn upload(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    headers: HeaderMap,
    mut body: Body,
) -> Response {
    match receive(&state, principal_of(&peer).0, &headers, &mut body).await {
        Ok(accepted) => Json(accepted).into_response(),
        Err(e) => {
            // A sender still sending when the refusal comes would see the
            // connection reset, and lose the refusal, if the body went
            // unread; reading it a while longer lets the refusal arrive.
            tokio::spawn(async move {
                let rest = async { while let Some(Ok(_)) = body.frame().await {} };
                let _ = tokio::time::timeout(LINGER, rest).await;
            });
            refuse(e)
        }
    }
}

async fn receive(
    state: &SharedState,
    requester: &str,
    headers: &HeaderMap,
    body: &mut Body,
) -> Result<UploadAccepted> {
    let media_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| invalid("An upload names its media type in Content-Type"))?;
    let length: u64 = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok())
        .ok_or_else(|| invalid("An upload states its size in Content-Length"))?;
    let uploads = &state.renders.uploads;
    let arriving = uploads.arrive(length)?;
    let mut file = tokio::fs::File::create(&arriving.partial).await?;
    let mut received = 0u64;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|e| invalid(format!("The upload broke off: {e}")))?;
        let Ok(data) = frame.into_data() else {
            continue;
        };
        received += data.len() as u64;
        if received > length {
            break;
        }
        file.write_all(&data).await?;
    }
    if received != length {
        return Err(invalid(format!(
            "The upload's Content-Length states {length} bytes, and its body holds {received}"
        )));
    }
    file.flush().await?;
    drop(file);
    let upload = uploads.keep(arriving, requester, media_type, Reader::Nobody)?;
    Ok(UploadAccepted {
        upload,
        bytes: length,
    })
}
