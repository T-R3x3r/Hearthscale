//! Rooms for apps over iroh: an app on this platform and the same app on
//! other computers, joined by a ticket the person passes on. The platform
//! that opens a room accepts its members on an endpoint of the room's own
//! and relays every message between them; a member dials the opener from
//! an endpoint of its own that accepts nothing. Each endpoint has a key
//! made for it, so a room tells its members nothing of this machine's
//! other identities and two rooms cannot be linked.
//!
//! A room carries the messages its app defines and the members' comings
//! and goings, and nothing else: the opener's endpoint speaks only the
//! room's protocol, no route of the platform answers on it, and a message
//! is data the platform hands to the app without reading it. Nothing of a
//! room is kept: it lives while this daemon runs and its app is in it, and
//! it ends for every member when its opener leaves.

mod routes;
mod ticket;
mod wire;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use contract::events::PlatformEvent;
use contract::peers::{PEER_MESSAGE_BYTES, Room};
use indexmap::IndexMap;
use iroh::endpoint::{Connection, ConnectionError, Incoming, RecvStream, VarInt, presets};
use iroh::{Endpoint, SecretKey};
use ports::{Log, LogLevel};
use serde_json::Value;
use toolkit::ids::random_hex;

pub use routes::routes;

use crate::ticket::Ticket;
use crate::wire::{Fault, FromMember, ToMember, Writer, fits, read};

/// The one protocol a room's endpoint accepts.
const ROOM_ALPN: &[u8] = b"hearthscale/room/1";
/// How long a new endpoint waits to reach its relay; past it, the ticket
/// names the endpoint's own addresses alone, which reach it on the same
/// network.
const ONLINE: Duration = Duration::from_secs(5);
/// How long a member waits for the opener to admit it, and the opener for
/// a member to say hello.
const ANSWER: Duration = Duration::from_secs(30);
/// The close code of a room that ended or a member that left.
const ENDED: u32 = 0;
/// The close code of a refusal, whose reason is its words.
const REFUSED: u32 = 1;

const NOT_A_FRAME: &str = "this is not a frame of a room";

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn too_long() -> String {
    format!("a message is at most {PEER_MESSAGE_BYTES} bytes as JSON")
}

fn no_room(room: &str) -> String {
    format!("the app is in no room \"{room}\"")
}

/// A member as its room's opener holds it.
struct Member {
    writer: Writer,
    connection: Connection,
}

/// This platform's part in a room.
enum Side {
    /// It opened the room, admits the members that hold its secret, and
    /// relays between them.
    Opener {
        secret: String,
        members: Mutex<IndexMap<String, Member>>,
    },
    /// It joined the room through its opener.
    Member {
        opener: Writer,
        connection: Connection,
    },
}

/// One room this platform is in.
struct Live {
    id: String,
    app: String,
    ticket: String,
    me: String,
    opener: String,
    /// The other members, in the order they came.
    peers: Mutex<Vec<String>>,
    endpoint: Endpoint,
    side: Side,
    /// This platform is out of the room; nothing more of it is told.
    ended: AtomicBool,
}

impl Live {
    fn room(&self) -> Room {
        Room {
            id: self.id.clone(),
            app: self.app.clone(),
            ticket: self.ticket.clone(),
            me: self.me.clone(),
            opener: self.opener.clone(),
            peers: locked(&self.peers).clone(),
        }
    }
}

/// The rooms the apps of this platform are in.
pub struct Peers {
    rooms: Mutex<IndexMap<String, Arc<Live>>>,
    emit: Emit,
    log: Arc<dyn Log>,
}

/// An endpoint with a key of its own, which accepts the protocols
/// `alpns` names and none when it names none.
async fn bind(alpns: Vec<Vec<u8>>) -> Result<Endpoint, String> {
    let endpoint = Endpoint::builder(presets::N0)
        .secret_key(SecretKey::generate())
        .alpns(alpns)
        .bind()
        .await
        .map_err(|e| format!("the room's endpoint did not start: {e}"))?;
    let _ = tokio::time::timeout(ONLINE, endpoint.online()).await;
    Ok(endpoint)
}

fn refuse(connection: &Connection, words: &str) {
    connection.close(VarInt::from_u32(REFUSED), words.as_bytes());
}

/// Why the far side closed a connection, in its own words where it gave
/// some.
fn closed_words(connection: &Connection) -> String {
    match connection.close_reason() {
        Some(ConnectionError::ApplicationClosed(close)) => {
            String::from_utf8_lossy(&close.reason).into_owned()
        }
        Some(other) => format!("the room did not answer: {other}"),
        None => "the room did not answer".into(),
    }
}

/// Whether two secrets are equal, in a time that does not tell where they
/// differ.
fn same(given: &str, held: &str) -> bool {
    given.len() == held.len()
        && given
            .bytes()
            .zip(held.bytes())
            .fold(0u8, |differs, (a, b)| differs | (a ^ b))
            == 0
}

/// Dials a room's opener, says hello with the ticket's secret, and waits
/// for the welcome: the connection, the stream to the opener, the stream
/// from it, and the members already in the room.
async fn enter(
    endpoint: &Endpoint,
    ticket: &Ticket,
) -> Result<(Connection, Writer, RecvStream, Vec<String>), String> {
    let connection = endpoint
        .connect(ticket.addr.clone(), ROOM_ALPN)
        .await
        .map_err(|e| format!("the room did not answer: {e}"))?;
    let (send, mut recv) = connection
        .open_bi()
        .await
        .map_err(|_| closed_words(&connection))?;
    let opener = Writer::start(send);
    opener.send(&FromMember::Hello {
        secret: ticket.secret.clone(),
        app: ticket.app.clone(),
    });
    match read::<ToMember>(&mut recv).await {
        Ok(Some(ToMember::Welcome { peers })) => Ok((connection, opener, recv, peers)),
        Ok(None) | Err(Fault::Lost) => Err(closed_words(&connection)),
        Ok(Some(_)) | Err(Fault::Bad) => {
            refuse(&connection, NOT_A_FRAME);
            Err("the room answered with something other than a welcome".into())
        }
    }
}

impl Peers {
    pub fn new(emit: Emit, log: Arc<dyn Log>) -> Arc<Peers> {
        Arc::new(Peers {
            rooms: Mutex::new(IndexMap::new()),
            emit,
            log,
        })
    }

    /// The rooms an app is in, in the order it entered them.
    pub fn rooms_of(&self, app: &str) -> Vec<Room> {
        locked(&self.rooms)
            .values()
            .filter(|live| live.app == app)
            .map(|live| live.room())
            .collect()
    }

    /// Opens a new room of an app, with this platform as its opener.
    pub async fn open(self: &Arc<Self>, app: &str) -> Result<Room, String> {
        let endpoint = bind(vec![ROOM_ALPN.to_vec()]).await?;
        let me = endpoint.id().to_string();
        let secret = random_hex(16);
        let ticket = Ticket {
            room: random_hex(8),
            app: app.to_string(),
            secret: secret.clone(),
            addr: endpoint.addr(),
        };
        let live = Arc::new(Live {
            id: ticket.room.clone(),
            app: app.to_string(),
            ticket: ticket.encode(),
            me: me.clone(),
            opener: me,
            peers: Mutex::new(Vec::new()),
            endpoint,
            side: Side::Opener {
                secret,
                members: Mutex::new(IndexMap::new()),
            },
            ended: AtomicBool::new(false),
        });
        locked(&self.rooms).insert(live.id.clone(), live.clone());
        let peers = self.clone();
        let accepting = live.clone();
        tokio::spawn(async move {
            while let Some(incoming) = accepting.endpoint.accept().await {
                tokio::spawn(peers.clone().admit(accepting.clone(), incoming));
            }
        });
        self.entered(&live, "opened");
        Ok(live.room())
    }

    /// Joins the room a ticket opens, for the app the ticket names.
    pub async fn join(self: &Arc<Self>, app: &str, text: &str) -> Result<Room, String> {
        let ticket = Ticket::decode(text)?;
        if ticket.app != app {
            return Err(format!("this ticket opens a room of {}", ticket.app));
        }
        let already = || "the app is in this room already".to_string();
        if locked(&self.rooms).contains_key(&ticket.room) {
            return Err(already());
        }
        let endpoint = bind(Vec::new()).await?;
        let entered = tokio::time::timeout(ANSWER, enter(&endpoint, &ticket))
            .await
            .unwrap_or_else(|_| Err("the room did not answer".into()));
        let (connection, opener, recv, present) = match entered {
            Ok(entered) => entered,
            Err(words) => {
                endpoint.close().await;
                return Err(words);
            }
        };
        let live = Arc::new(Live {
            id: ticket.room.clone(),
            app: app.to_string(),
            ticket: ticket.encode(),
            me: endpoint.id().to_string(),
            opener: ticket.addr.id.to_string(),
            peers: Mutex::new(present),
            endpoint,
            side: Side::Member { opener, connection },
            ended: AtomicBool::new(false),
        });
        let raced = {
            let mut rooms = locked(&self.rooms);
            let raced = rooms.contains_key(&live.id);
            if !raced {
                rooms.insert(live.id.clone(), live.clone());
            }
            raced
        };
        if raced {
            if let Side::Member { connection, .. } = &live.side {
                connection.close(VarInt::from_u32(ENDED), b"left");
            }
            live.endpoint.close().await;
            return Err(already());
        }
        tokio::spawn(self.clone().follow(live.clone(), recv));
        self.entered(&live, "joined");
        Ok(live.room())
    }

    /// Sends a message of an app to every other member of its room.
    pub fn send(&self, app: &str, room: &str, data: Value) -> Result<(), String> {
        if !fits(&data) {
            return Err(too_long());
        }
        let live = self.live(app, room)?;
        match &live.side {
            Side::Opener { .. } => {
                self.relay(&live, &live.me, data);
                Ok(())
            }
            Side::Member { opener, .. } => {
                if opener.send(&FromMember::Message { data }) {
                    Ok(())
                } else {
                    Err("the room has fallen behind".into())
                }
            }
        }
    }

    /// Takes an app out of a room; a room it opened ends for every member.
    pub async fn leave(&self, app: &str, room: &str) -> Result<(), String> {
        self.live(app, room)?;
        let held = locked(&self.rooms).shift_remove(room);
        if let Some(live) = held {
            self.close(live, "it left").await;
        }
        Ok(())
    }

    /// Takes an app out of every room it is in: it was switched off,
    /// changed or removed.
    pub async fn end_app(&self, app: &str) {
        let gone: Vec<Arc<Live>> = {
            let mut rooms = locked(&self.rooms);
            let ids: Vec<String> = rooms
                .values()
                .filter(|live| live.app == app)
                .map(|live| live.id.clone())
                .collect();
            ids.iter().filter_map(|id| rooms.shift_remove(id)).collect()
        };
        for live in gone {
            self.close(live, "the app stopped").await;
        }
    }

    /// Ends every room, as the platform closes.
    pub async fn close_all(&self) {
        let gone: Vec<Arc<Live>> = locked(&self.rooms).drain(..).map(|(_, l)| l).collect();
        for live in gone {
            self.close(live, "the platform closed").await;
        }
    }

    fn live(&self, app: &str, room: &str) -> Result<Arc<Live>, String> {
        locked(&self.rooms)
            .get(room)
            .filter(|live| live.app == app)
            .cloned()
            .ok_or_else(|| no_room(room))
    }

    fn entered(&self, live: &Live, how: &str) {
        self.log.write(
            "peers",
            LogLevel::Info,
            &format!("{} {how} room {}", live.app, live.id),
        );
        (self.emit)(PlatformEvent::PeersChanged { room: live.room() });
    }

    fn changed(&self, live: &Live) {
        if !live.ended.load(Ordering::SeqCst) {
            (self.emit)(PlatformEvent::PeersChanged { room: live.room() });
        }
    }

    /// A message that reached this platform's app.
    fn heard(&self, live: &Live, from: String, data: Value) {
        if !live.ended.load(Ordering::SeqCst) {
            (self.emit)(PlatformEvent::PeersMessage {
                app: live.app.clone(),
                room: live.id.clone(),
                from,
                data,
            });
        }
    }

    /// The opener passes a message on to every member but its sender, and
    /// to its own app unless its app sent it. A member that cannot take it
    /// has fallen behind and is let go.
    fn relay(&self, live: &Live, from: &str, data: Value) {
        if let Side::Opener { members, .. } = &live.side {
            let frame = ToMember::Message {
                from: from.to_string(),
                data: data.clone(),
            };
            for (peer, member) in locked(members).iter() {
                if peer != from && !member.writer.send(&frame) {
                    refuse(&member.connection, "this member fell behind the room");
                }
            }
        }
        if from != live.me {
            self.heard(live, from.to_string(), data);
        }
    }

    /// One connection to a room this platform opened: a member that holds
    /// the ticket's secret and runs the room's app is welcomed, told of
    /// the others and they of it, and its messages are relayed until it
    /// goes.
    async fn admit(self: Arc<Self>, live: Arc<Live>, incoming: Incoming) {
        let Side::Opener { secret, members } = &live.side else {
            return;
        };
        let Ok(connection) = incoming.await else {
            return;
        };
        let greeted = tokio::time::timeout(ANSWER, async {
            let (send, mut recv) = connection.accept_bi().await.ok()?;
            match read::<FromMember>(&mut recv).await {
                Ok(Some(FromMember::Hello { secret, app })) => Some((send, recv, secret, app)),
                _ => None,
            }
        })
        .await
        .ok()
        .flatten();
        let Some((send, mut recv, given, app)) = greeted else {
            return refuse(&connection, "a member says hello first");
        };
        if !same(&given, secret) {
            return refuse(&connection, "this ticket does not open the room");
        }
        if app != live.app {
            return refuse(&connection, &format!("this is a room of {}", live.app));
        }
        let peer = connection.remote_id().to_string();
        {
            let mut held = locked(members);
            if held.contains_key(&peer) {
                return refuse(&connection, "this member is in the room already");
            }
            let writer = Writer::start(send);
            let mut present = vec![live.me.clone()];
            present.extend(held.keys().cloned());
            writer.send(&ToMember::Welcome { peers: present });
            for member in held.values() {
                member.writer.send(&ToMember::Joined { peer: peer.clone() });
            }
            held.insert(
                peer.clone(),
                Member {
                    writer,
                    connection: connection.clone(),
                },
            );
        }
        locked(&live.peers).push(peer.clone());
        self.changed(&live);
        loop {
            match read::<FromMember>(&mut recv).await {
                Ok(Some(FromMember::Message { data })) => {
                    if !fits(&data) {
                        refuse(&connection, &too_long());
                        break;
                    }
                    self.relay(&live, &peer, data);
                }
                Ok(None) | Err(Fault::Lost) => break,
                Ok(Some(FromMember::Hello { .. })) | Err(Fault::Bad) => {
                    refuse(&connection, NOT_A_FRAME);
                    break;
                }
            }
        }
        if locked(members).shift_remove(&peer).is_none() {
            return;
        }
        for member in locked(members).values() {
            member.writer.send(&ToMember::Left { peer: peer.clone() });
        }
        locked(&live.peers).retain(|p| *p != peer);
        self.changed(&live);
    }

    /// What the opener tells a member, until the connection ends; then the
    /// room is lost to this platform.
    async fn follow(self: Arc<Self>, live: Arc<Live>, mut recv: RecvStream) {
        let Side::Member { connection, .. } = &live.side else {
            return;
        };
        loop {
            match read::<ToMember>(&mut recv).await {
                Ok(Some(ToMember::Joined { peer })) => {
                    locked(&live.peers).push(peer);
                    self.changed(&live);
                }
                Ok(Some(ToMember::Left { peer })) => {
                    locked(&live.peers).retain(|p| *p != peer);
                    self.changed(&live);
                }
                Ok(Some(ToMember::Message { from, data })) if fits(&data) => {
                    self.heard(&live, from, data);
                }
                Ok(None) | Err(Fault::Lost) => break,
                Ok(Some(_)) | Err(Fault::Bad) => {
                    refuse(connection, NOT_A_FRAME);
                    break;
                }
            }
        }
        let held = {
            let mut rooms = locked(&self.rooms);
            match rooms.get(&live.id) {
                Some(listed) if Arc::ptr_eq(listed, &live) => rooms.shift_remove(&live.id),
                _ => None,
            }
        };
        if let Some(live) = held {
            let why = closed_words(connection);
            self.close(live, &why).await;
        }
    }

    /// Ends this platform's part in a room it no longer lists: its app
    /// hears that it is out, its connections close, and its endpoint goes.
    async fn close(&self, live: Arc<Live>, why: &str) {
        live.ended.store(true, Ordering::SeqCst);
        self.log.write(
            "peers",
            LogLevel::Info,
            &format!("{} is out of room {}: {why}", live.app, live.id),
        );
        (self.emit)(PlatformEvent::PeersEnded {
            app: live.app.clone(),
            room: live.id.clone(),
        });
        match &live.side {
            Side::Opener { members, .. } => {
                for member in locked(members).values() {
                    member
                        .connection
                        .close(VarInt::from_u32(ENDED), b"the room ended");
                }
            }
            Side::Member { connection, .. } => {
                connection.close(VarInt::from_u32(ENDED), b"left");
            }
        }
        live.endpoint.close().await;
    }
}
