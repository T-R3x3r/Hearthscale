//! A hosted view calls one of its app's offered tools, or one only its
//! app's screens call, through the dispatcher's one path with its
//! consent. A tool that changes something or reaches out runs only on a
//! click inside the view.

use authority::principals::Caller;
use axum::Extension;
use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use contract::app::ToolVisibility;
use contract::principal::{Origin, PrincipalRef};
use contract::session::EntryBody;
use contract::surface::ErrorCode;
use harness::{CallSession, Invocation, Settled};
use ports::CancellationToken;
use ports::policy::Activation;
use serde_json::{Map, Value};
use toolkit::ids::short_id;
use toolkit::js;

use crate::{Shared, body_of, failed, refusal, refused};

/// The longest label of a click kept.
const LABEL_CHARS: usize = 200;

/// A settled call as the view reads it.
fn answer(settled: Settled) -> Response {
    let mut out = Map::new();
    out.insert(
        "content".into(),
        serde_json::to_value(&settled.content).unwrap_or_default(),
    );
    if let Some(structured) = settled.structured {
        out.insert("structured".into(), Value::Object(structured));
    }
    out.insert("isError".into(), Value::Bool(settled.is_error));
    Json(Value::Object(out)).into_response()
}

/// `POST /views/calls`.
pub(crate) async fn call(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return refusal(no),
    };
    let Some(name) = body
        .get("name")
        .and_then(Value::as_str)
        .filter(|n| !n.is_empty())
    else {
        return refused(ErrorCode::Invalid, "name is required");
    };
    let input = match body.get("input") {
        Some(Value::Object(input)) => input.clone(),
        _ => Map::new(),
    };
    let full = format!("{}_{name}", view.app);
    let Some(entry) = views
        .capabilities
        .resolve(&view.host, &full)
        .filter(|e| e.source == view.app)
    else {
        return refused(
            ErrorCode::NotFound,
            format!("{} offers no tool {name}", view.app),
        );
    };
    let activation = match body.get("activation") {
        Some(Value::Object(raw)) => Some(Activation {
            label: raw
                .get("label")
                .and_then(Value::as_str)
                .map(js::trim)
                .filter(|l| !l.is_empty())
                .map(|l| js::slice(l, 0, LABEL_CHARS)),
        }),
        _ => None,
    };
    if (entry.mutating || entry.outbound) && activation.is_none() {
        return refused(
            ErrorCode::Refused,
            format!("{name} changes something or reaches out; it runs on a click inside the view"),
        );
    }
    let (Some(session), Some(call)) = (&view.session, &view.call) else {
        // A view outside any conversation calls as its app's own screen. On
        // a click there, a tool only the app's screens may call runs inside
        // the consent fact the person accepted for it, and a tool of the
        // app's bundled MCP server inside the environment fact that server
        // runs under. A call of a view that opened a file carries the
        // file's path to the app's MCP server.
        let manifest = views.catalogue.manifest(&view.app);
        let opened_path = view
            .input
            .as_deref()
            .and_then(|input| views.opened.path_in(&view.app, input));
        let screens_only = entry
            .visibility
            .as_ref()
            .is_some_and(|v| !v.contains(&ToolVisibility::Model));
        let declared = screens_only
            .then(|| {
                manifest
                    .as_ref()
                    .and_then(|m| m.tools.as_ref())
                    .and_then(|tools| tools.iter().find(|t| t.name == name))
            })
            .flatten();
        let given = match declared {
            Some(tool) => Some(apps::tool_fact(tool)),
            None => manifest
                .as_ref()
                .and_then(|m| m.environment.as_ref())
                .filter(|_| views.mcp.bundles(&view.app, name))
                .map(|environment| format!("environment:{}", environment.kind.as_str())),
        };
        let accepted = views
            .catalogue
            .record(&view.app)
            .and_then(|r| r.facts)
            .unwrap_or_default();
        let signal = CancellationToken::new();
        let _hung_up = signal.clone().drop_guard();
        let mut invocation = views.harness.root(&view.app, Origin::View, signal);
        invocation.chain = vec![
            PrincipalRef::App {
                id: view.app.clone(),
            },
            PrincipalRef::View {
                id: view.app.clone(),
                host: view.app.clone(),
            },
        ];
        invocation.given = given.filter(|g| activation.is_some() && accepted.contains(g));
        invocation.activation = activation;
        invocation.opened_path = opened_path;
        return answer(views.harness.call_named(&invocation, &full, input).await);
    };
    let (summary, entries) = match (views.store.summary(session), views.store.entries(session)) {
        (Ok(summary), Ok(entries)) => (summary, entries.unwrap_or_default()),
        (Err(e), _) | (_, Err(e)) => return failed(e),
    };
    let rendered = entries.iter().find_map(|e| match &e.body {
        EntryBody::ToolResult { call_id, turn, .. } if call_id.as_str() == call.as_str() => {
            Some(turn.clone())
        }
        _ => None,
    });
    let (Some(summary), Some(turn)) = (summary, rendered) else {
        return refused(ErrorCode::NotFound, "the result this view renders is gone");
    };
    let opened_path = entries.iter().find_map(|e| match &e.body {
        EntryBody::CallPrepared {
            call_id, arguments, ..
        } if call_id.as_str() == call.as_str() => {
            views.opened.path_in(&view.app, arguments.as_str())
        }
        _ => None,
    });
    let invocation = Invocation {
        id: short_id(),
        under: Some(call.clone()),
        app: view.host.clone(),
        caller: view.host.clone(),
        chain: vec![
            PrincipalRef::App {
                id: view.host.clone(),
            },
            PrincipalRef::View {
                id: view.app.clone(),
                host: view.host.clone(),
            },
        ],
        depth: 1,
        origin: Origin::View,
        session: Some(CallSession {
            id: session.clone(),
            turn,
            authority_session: summary.authority_session,
        }),
        signal: CancellationToken::new(),
        activation,
        given: None,
        opened_path,
        on_hold: None,
    };
    answer(views.harness.call_named(&invocation, &full, input).await)
}
