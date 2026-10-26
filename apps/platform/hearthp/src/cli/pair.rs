//! `hearthscale pair` and `unpair`: the computers this one drives and the
//! computers that drive it. Pairing asks the other computer's platform
//! over iroh, which takes the request while its switch lets paired
//! computers control it, and the person confirms it in a Hearthscale
//! window there, whose card shows this computer's endpoint id; this
//! computer then keeps it in `remotes.json` and runs a command on it with
//! `--on`. Unpairing from here forgets a computer on both sides; a
//! computer that unpairs this one is forgotten here at the next `--on`.

use std::path::PathBuf;
use std::process::ExitCode;

use authority::secrets::platform_secrets;
use contract::remote::{PairAnswer, PairedComputer, RemoteState};
use contract::surface::ErrorBody;
use hyper::Method;
use models::http::{client_over, request};
use remote::{computer_name, driven, endpoint_id_of, key, short_id};
use serde_json::{Value, json};
use store::clock::now_iso;

use super::Outcome;
use super::attach::{PAIRED_URL, SWITCH, Target, reach_computer, with_daemon};
use super::terminal::printable;

/// `hearthscale pair`: this computer's endpoint id, whether paired
/// computers may control it, the computers that drive it and the computers
/// it drives.
pub async fn list(data_root: PathBuf) -> Outcome {
    let (driven, problem) = driven(&data_root);
    if let Some(problem) = problem {
        return Err(problem);
    }
    let state = with_daemon(&Target::local(data_root), |client, _| async move {
        client
            .call::<RemoteState>(Method::GET, "/remote", None)
            .await
            .map_err(String::from)
    })
    .await?;
    if let Some(id) = &state.endpoint_id {
        println!(
            "this computer: {}; another computer pairs with it by `hearthscale pair {id}`",
            short_id(id)
        );
    }
    if state.on {
        println!("remote control is on");
    } else {
        println!("remote control is off; \"{SWITCH}\" in Settings > Permissions turns it on");
    }
    if let Some(problem) = &state.problem {
        println!("{}", printable(problem));
    }
    for computer in state.paired {
        println!(
            "drives this one: {} {}",
            printable(&computer.name),
            short_id(&computer.endpoint_id)
        );
    }
    for computer in driven.all() {
        println!(
            "driven from here: {} {}",
            printable(&computer.name),
            short_id(&computer.endpoint_id)
        );
    }
    Ok(ExitCode::SUCCESS)
}

/// `hearthscale pair <endpoint id>`: asks that computer to take this
/// one's commands, waits for the person's answer there, and keeps it.
pub async fn pair(data_root: PathBuf, word: String) -> Outcome {
    let endpoint_id = endpoint_id_of(&word)?;
    let (driven, problem) = driven(&data_root);
    if let Some(problem) = problem {
        return Err(problem);
    }
    let me = key(&platform_secrets(&data_root))?.public().to_string();
    if endpoint_id == me {
        return Err(
            "that is this computer's own endpoint id; run pair with another computer's".into(),
        );
    }
    let reached = reach_computer(
        &data_root,
        &endpoint_id,
        &format!("the computer {}", short_id(&endpoint_id)),
    )
    .await?;
    println!(
        "confirm the pairing in Hearthscale on that computer; its card shows this computer as {}",
        short_id(&me)
    );
    let asked = async {
        let body = json!({ "name": computer_name() }).to_string();
        let headers = [("content-type", "application/json".to_string())];
        let answer = request(
            &client_over(reached.connection())?,
            Method::POST,
            &format!("{PAIRED_URL}/pair"),
            &headers,
            Some(body.into()),
        )
        .await?;
        let ok = answer.ok();
        let bytes = answer.bytes(None).await?;
        if !ok {
            return Err(serde_json::from_slice::<ErrorBody>(&bytes)
                .map(|b| b.message)
                .unwrap_or_else(|_| "the pairing was not confirmed".into()));
        }
        serde_json::from_slice::<PairAnswer>(&bytes).map_err(|e| e.to_string())
    }
    .await;
    reached.close().await;
    let PairAnswer { name } = asked?;
    driven.keep(PairedComputer {
        endpoint_id,
        name: name.clone(),
        paired_at: now_iso(),
    })?;
    let name = printable(&name);
    println!("paired with {name}; run a command there with `hearthscale --on {name} <command>`");
    Ok(ExitCode::SUCCESS)
}

/// `hearthscale unpair <computer>`: a computer this one drives is asked
/// to forget this one and is then forgotten here; a computer that drives
/// this one is unpaired in the daemon.
pub async fn unpair(data_root: PathBuf, word: String) -> Outcome {
    let (driven, problem) = driven(&data_root);
    if let Some(problem) = problem {
        return Err(problem);
    }
    if let Ok(computer) = driven.find(&word) {
        let me = key(&platform_secrets(&data_root))?.public().to_string();
        let target = Target {
            data_root: data_root.clone(),
            on: Some(computer.endpoint_id.clone()),
        };
        let told = with_daemon(&target, |client, _| async move {
            client
                .call::<Value>(Method::DELETE, &format!("/remote/paired/{me}"), None)
                .await
                .map_err(String::from)
        })
        .await;
        // A computer that had unpaired this one already says so when it is
        // reached, and the command forgot it then.
        let unpaired_there = !remote::driven(&data_root).0.holds(&computer.endpoint_id);
        driven.forget(&computer.endpoint_id)?;
        let name = printable(&computer.name);
        match told {
            Err(why) if !unpaired_there => println!(
                "unpaired {name} here; it was not told and still lists this computer: {why}"
            ),
            _ => println!("unpaired {name}"),
        }
        return Ok(ExitCode::SUCCESS);
    }
    with_daemon(&Target::local(data_root), |client, _| async move {
        let state = client
            .call::<RemoteState>(Method::GET, "/remote", None)
            .await?;
        let named: Vec<PairedComputer> = state
            .paired
            .into_iter()
            .filter(|c| c.endpoint_id.starts_with(&word) || c.name == word)
            .collect();
        let [computer] = named.as_slice() else {
            return Err(if named.is_empty() {
                format!("no paired computer is called {word}")
            } else {
                format!("{word} names more than one paired computer")
            });
        };
        client
            .call::<Value>(
                Method::DELETE,
                &format!("/remote/paired/{}", computer.endpoint_id),
                None,
            )
            .await?;
        println!("unpaired {}", printable(&computer.name));
        Ok(ExitCode::SUCCESS)
    })
    .await
}
