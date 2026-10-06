//! Principals and refusals on the HTTP channel. The principal comes from
//! the token the request carries, never from its body; a refused request
//! answers one error shape whose status follows from its code.

use contract::principal::{Origin, PrincipalRef};
use contract::surface::{ErrorBody, ErrorCode, SurfaceAttachment};

/// Who calls: a surface through its attachment, or a view that a window
/// hosts, through that window's attachment, as its app.
#[derive(Debug, Clone, PartialEq)]
pub struct Caller {
    pub principal: PrincipalRef,
    pub attachment: SurfaceAttachment,
    /// The view the window calls for; none for the window's own call.
    pub view: Option<ViewCaller>,
}

/// The app whose view calls, and the view's instance.
#[derive(Debug, Clone, PartialEq)]
pub struct ViewCaller {
    pub app: String,
    pub instance: String,
}

impl Caller {
    pub fn of(attachment: SurfaceAttachment) -> Caller {
        Caller {
            principal: PrincipalRef::Surface {
                id: attachment.id.clone(),
            },
            attachment,
            view: None,
        }
    }

    /// The same window calling for one of its views, as the view's app.
    pub fn for_view(&self, app: &str, instance: &str) -> Caller {
        Caller {
            principal: PrincipalRef::App { id: app.into() },
            attachment: self.attachment.clone(),
            view: Some(ViewCaller {
                app: app.into(),
                instance: instance.into(),
            }),
        }
    }

    /// Where an act the caller writes into a session came from: the person
    /// on a window, or an app's view.
    pub fn origin(&self) -> Origin {
        match self.view {
            Some(_) => Origin::View,
            None => Origin::User,
        }
    }

    /// A view reaches its own app only; a window reaches every app.
    pub fn own_app(&self, app: &str) -> Result<(), Refusal> {
        match &self.view {
            Some(view) if view.app != app => Err(Refusal::new(
                ErrorCode::Scope,
                "a view reaches its own app only",
            )),
            _ => Ok(()),
        }
    }
}

/// A refusal raised inside a handler, answered as the one error shape.
#[derive(Debug, Clone, PartialEq)]
pub struct Refusal {
    pub code: ErrorCode,
    pub message: String,
}

impl Refusal {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Refusal {
        Refusal {
            code,
            message: message.into(),
        }
    }

    /// The HTTP status a refusal with this code answers.
    pub fn status(&self) -> u16 {
        match self.code {
            ErrorCode::Unauthorized => 401,
            ErrorCode::Scope | ErrorCode::Refused | ErrorCode::CapabilityDenied => 403,
            ErrorCode::NotFound => 404,
            ErrorCode::Invalid => 400,
            ErrorCode::Busy
            | ErrorCode::StorageFull
            | ErrorCode::StaleLeaf
            | ErrorCode::TurnRunning
            | ErrorCode::CallSettled
            | ErrorCode::TerminalBound => 409,
            ErrorCode::Unavailable => 503,
        }
    }

    pub fn body(&self) -> ErrorBody {
        ErrorBody {
            error: self.code,
            message: self.message.clone(),
        }
    }
}

/// The bearer token of an `authorization` header, or none.
pub fn bearer_of(header: Option<&str>) -> Option<&str> {
    let token = header?.strip_prefix("Bearer ")?.trim();
    (!token.is_empty()).then_some(token)
}
