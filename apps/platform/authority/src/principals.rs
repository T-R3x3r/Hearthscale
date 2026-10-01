//! Principals and refusals on the HTTP channel. The principal comes from
//! the token the request carries, never from its body; a refused request
//! answers one error shape whose status follows from its code.

use contract::principal::PrincipalRef;
use contract::surface::{ErrorBody, ErrorCode, SurfaceAttachment};

/// Who calls: a surface through its attachment.
#[derive(Debug, Clone, PartialEq)]
pub struct Caller {
    pub principal: PrincipalRef,
    pub attachment: SurfaceAttachment,
}

impl Caller {
    pub fn of(attachment: SurfaceAttachment) -> Caller {
        Caller {
            principal: PrincipalRef::Surface {
                id: attachment.id.clone(),
            },
            attachment,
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
