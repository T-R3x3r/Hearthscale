//! How the dashboard draws: the pages along the top, the open page, what
//! was done or is under way, the keys that act, and any question over it
//! all. Text keeps the terminal's own colours, with the command line's
//! quiet tones.

use ratatui::layout::{Constraint, Layout, Margin, Rect};
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span as Run};
use ratatui::widgets::{
    Block, BorderType, Cell, Clear, HighlightSpacing, Paragraph, Row, Table, TableState,
};
use ratatui::Frame;

use hearthd::contract::LOOPBACK_PORT;

use super::app::{App, Modal, Tab, TABS};
use crate::cli::out::{self, Span, Tone};
use crate::cli::{access, huggingface, log_line, models, runtime, summary, text};

const SPINNER: [&str; 10] = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

/// Where a label stands beside its value on the Overview, API & access
/// and Explore pages.
const LABEL: usize = 14;

fn style(tone: Tone, colour: bool) -> Style {
    let hue = |hue: Color| {
        if colour {
            Style::new().fg(hue)
        } else {
            Style::new()
        }
    };
    match tone {
        Tone::Plain => Style::new(),
        Tone::Dim => Style::new().add_modifier(Modifier::DIM),
        Tone::Bold => Style::new().add_modifier(Modifier::BOLD),
        Tone::Good => hue(Color::Green),
        Tone::Warn => hue(Color::Yellow),
        Tone::Bad => hue(Color::Red),
    }
}

fn dim() -> Style {
    style(Tone::Dim, false)
}

fn bold() -> Style {
    style(Tone::Bold, false)
}

fn line(spans: &[Span], colour: bool) -> Line<'static> {
    Line::from(
        spans
            .iter()
            .map(|(text, tone)| Run::styled(text.clone(), style(*tone, colour)))
            .collect::<Vec<_>>(),
    )
}

/// A dim label and its value, the labels aligned down the page.
fn labelled(label: &str, value: Line<'static>) -> Line<'static> {
    let mut runs = vec![Run::styled(format!("{label:<LABEL$}"), dim())];
    runs.extend(value.spans);
    Line::from(runs)
}

/// The printed width of a line, as a layout counts it.
fn width(spans: &[Span]) -> u16 {
    out::width(spans) as u16
}

pub fn frame(frame: &mut Frame, app: &mut App) {
    let [top, rule, body, note, keys] = Layout::vertical([
        Constraint::Length(1),
        Constraint::Length(1),
        Constraint::Fill(1),
        Constraint::Length(1),
        Constraint::Length(1),
    ])
    .areas(frame.area());
    tabs(frame, top, app);
    frame.render_widget(
        Paragraph::new("─".repeat(rule.width as usize)).style(dim()),
        rule,
    );
    let body = body.inner(Margin::new(2, 1));
    if app.snapshot.is_none() {
        frame.render_widget(Paragraph::new("Reading the Server…").style(dim()), body);
    } else {
        match app.tab {
            Tab::Overview => overview(frame, body, app),
            Tab::Explore => explore(frame, body, app),
            Tab::Models => my_models(frame, body, app),
            Tab::Runtime => runtime_page(frame, body, app),
            Tab::Access => access_page(frame, body, app),
            Tab::Account => account_page(frame, body, app),
        }
    }
    status(frame, note, app);
    hints(frame, keys, app);
    if let Some(modal) = &app.modal {
        question(frame, modal, app.colour);
    }
}

fn tabs(frame: &mut Frame, area: Rect, app: &App) {
    let version = app
        .snapshot
        .as_ref()
        .map(|s| text(&s.host["version"]).to_owned())
        .unwrap_or_default();
    let right = Line::from(vec![
        Run::styled(format!("Hearthscale Server {version}"), bold()),
        Run::styled(format!(" · 127.0.0.1:{LOOPBACK_PORT} "), dim()),
    ]);
    let mut runs = vec![Run::raw(" ")];
    for (index, tab) in TABS.into_iter().enumerate() {
        let chosen = if tab == app.tab {
            Style::new().add_modifier(Modifier::REVERSED | Modifier::BOLD)
        } else {
            Style::new()
        };
        runs.push(Run::styled(
            format!(" {} {}", index + 1, tab.title()),
            chosen,
        ));
        match app.waiting(tab) {
            0 => runs.push(Run::styled(" ", chosen)),
            waiting => runs.push(Run::styled(
                format!(" {waiting} "),
                chosen.patch(style(Tone::Warn, app.colour)),
            )),
        }
        runs.push(Run::raw(" "));
    }
    let left = Line::from(runs);
    // The name gives way to the pages where the terminal is too narrow for
    // both; the Overview states it too.
    if left.width() + right.width() <= area.width as usize {
        frame.render_widget(Paragraph::new(right.right_aligned()), area);
    }
    frame.render_widget(Paragraph::new(left), area);
}

fn overview(frame: &mut Frame, area: Rect, app: &App) {
    let Some(snapshot) = &app.snapshot else {
        return;
    };
    let mark: Vec<&str> = out::MARK.lines().collect();
    let blank = " ".repeat(mark[0].chars().count());
    let beside = [
        Line::default(),
        Line::default(),
        Line::styled(
            format!("Hearthscale Server {}", text(&snapshot.host["version"])),
            bold(),
        ),
        Line::styled(format!("Serving on 127.0.0.1:{LOOPBACK_PORT}"), dim()),
        Line::styled(
            if app.owned {
                "Started by this dashboard, it stops when you quit."
            } else {
                "It keeps serving when you quit the dashboard."
            },
            dim(),
        ),
    ];
    let mut lines: Vec<Line> = (0..mark.len().max(beside.len()))
        .map(|index| {
            let mut runs = vec![Run::raw(format!(
                "{}   ",
                mark.get(index).copied().unwrap_or(&blank)
            ))];
            runs.extend(
                beside
                    .get(index)
                    .map(|l| l.spans.clone())
                    .unwrap_or_default(),
            );
            Line::from(runs)
        })
        .collect();
    lines.push(Line::default());
    for (label, spans) in summary(
        &snapshot.host,
        &snapshot.models,
        &snapshot.account,
        &snapshot.peers,
        &snapshot.plans,
    ) {
        lines.push(labelled(label, line(&spans, app.colour)));
    }
    frame.render_widget(Paragraph::new(lines), area);
}

fn explore(frame: &mut Frame, area: Rect, app: &mut App) {
    let Some(snapshot) = &app.snapshot else {
        return;
    };
    let token = labelled(
        "Hugging Face",
        if huggingface::held(&snapshot.token) {
            Line::raw("access token saved")
        } else {
            Line::styled("no access token — a gated repository needs one", dim())
        },
    );
    let [head, _, list, _, foot] = Layout::vertical([
        Constraint::Length(1),
        Constraint::Length(1),
        Constraint::Fill(1),
        Constraint::Length(1),
        Constraint::Length(1),
    ])
    .areas(area);
    frame.render_widget(Paragraph::new(token), foot);
    let Some(found) = &app.found else {
        frame.render_widget(
            Paragraph::new("Press s to search the Hugging Face Hub.").style(dim()),
            head,
        );
        return;
    };
    frame.render_widget(
        Paragraph::new(Line::styled(found.title.clone(), bold())),
        head,
    );
    let rows: Vec<Vec<Vec<Span>>> = found.hits.iter().map(models::hit_cells).collect();
    listing(
        frame,
        list,
        app,
        &models::HIT_HEADINGS,
        rows,
        "Nothing on the Hub matches. Press s to search again.",
    );
}

fn my_models(frame: &mut Frame, area: Rect, app: &mut App) {
    let asked = app.asked().len();
    let [banner, list] = Layout::vertical([
        Constraint::Length(if asked > 0 { 2 } else { 0 }),
        Constraint::Fill(1),
    ])
    .areas(area);
    if asked > 0 {
        let said = match asked {
            1 => "1 request from another computer waits for you — r reviews it".to_owned(),
            n => format!("{n} requests from other computers wait for you — r reviews them"),
        };
        frame.render_widget(
            Paragraph::new(Line::styled(said, style(Tone::Warn, app.colour))),
            banner,
        );
    }
    let rows: Vec<Vec<Vec<Span>>> = app.models().iter().map(|m| models::cells(m)).collect();
    let empty = if app.every_model {
        "The catalogue lists no model."
    } else {
        "No models on this computer. Explore finds one on the Hugging Face Hub, and a lists the curated ones."
    };
    listing(frame, list, app, &models::HEADINGS, rows, empty);
}

fn runtime_page(frame: &mut Frame, area: Rect, app: &mut App) {
    let Some(snapshot) = &app.snapshot else {
        return;
    };
    let every = snapshot.runtimes["engines"]
        .as_array()
        .map(Vec::len)
        .unwrap_or_default();
    let rows: Vec<Vec<Vec<Span>>> = app
        .builds()
        .iter()
        .map(|row| runtime::cells(&snapshot.runtimes, row))
        .collect();
    let rest = every - rows.len();
    let [list, foot] =
        Layout::vertical([Constraint::Fill(1), Constraint::Length(u16::from(rest > 0))])
            .areas(area);
    listing(
        frame,
        list,
        app,
        &runtime::HEADINGS,
        rows,
        "This computer carries no runtime build.",
    );
    frame.render_widget(
        Paragraph::new(format!(
            "{rest} more builds these families publish — a lists them"
        ))
        .style(dim()),
        foot,
    );
}

fn access_page(frame: &mut Frame, area: Rect, app: &mut App) {
    let Some(snapshot) = &app.snapshot else {
        return;
    };
    let device = vec![
        labelled(
            "Local API",
            Line::raw(format!("http://127.0.0.1:{LOOPBACK_PORT}/v1")),
        ),
        labelled(
            "This device",
            Line::raw(text(&snapshot.host["endpointId"]).to_owned()),
        ),
    ];
    let rows: Vec<Vec<Vec<Span>>> = app.computers().iter().map(|c| c.cells()).collect();
    let table_height = (rows.len().max(1) as u16 + 1).min(area.height / 3).max(2);
    let [head, _, computers_title, computers, _, log_title, log] = Layout::vertical([
        Constraint::Length(2),
        Constraint::Length(1),
        Constraint::Length(1),
        Constraint::Length(table_height),
        Constraint::Length(1),
        Constraint::Length(1),
        Constraint::Fill(1),
    ])
    .areas(area);
    frame.render_widget(Paragraph::new(device), head);
    frame.render_widget(Paragraph::new("Computers").style(dim()), computers_title);
    listing(
        frame,
        computers,
        app,
        &access::HEADINGS,
        rows,
        "No computer has reached or dialled this Server.",
    );
    frame.render_widget(Paragraph::new("Server log").style(dim()), log_title);
    let end = app.logs.len().saturating_sub(app.scroll);
    let start = end.saturating_sub(log.height as usize);
    let lines: Vec<Line> = app
        .logs
        .range(start..end)
        .map(|entry| line(&log_line(entry), app.colour))
        .collect();
    frame.render_widget(Paragraph::new(lines), log);
}

fn account_page(frame: &mut Frame, area: Rect, app: &App) {
    let Some(snapshot) = &app.snapshot else {
        return;
    };
    let account = &snapshot.account;
    let lines = if account["linked"].as_bool().unwrap_or_default() {
        vec![Line::raw("Linked to your account.")]
    } else if let Some(url) = account["linking"].as_str() {
        vec![
            Line::raw("Waiting for approval in your browser…"),
            Line::default(),
            Line::styled("Approve this device at", dim()),
            Line::styled(url.to_owned(), bold()),
        ]
    } else {
        vec![
            Line::raw("This device is not linked."),
            Line::styled(
                "Link it to your Hearthscale account and your other devices find it without the endpoint id.",
                dim(),
            ),
        ]
    };
    frame.render_widget(Paragraph::new(lines), area);
}

/// A page's rows in a table whose chosen row the arrow keys move, or what
/// the page says when it has none.
fn listing(
    frame: &mut Frame,
    area: Rect,
    app: &mut App,
    headings: &[&str],
    rows: Vec<Vec<Vec<Span>>>,
    empty: &str,
) {
    if rows.is_empty() {
        frame.render_widget(Paragraph::new(empty.to_owned()), area);
        return;
    }
    let colour = app.colour;
    let table = app.tab.table().expect("a page with rows has a table");
    render_table(frame, area, headings, &rows, &mut app.tables[table], colour);
}

fn render_table(
    frame: &mut Frame,
    area: Rect,
    headings: &[&str],
    rows: &[Vec<Vec<Span>>],
    state: &mut TableState,
    colour: bool,
) {
    let columns = rows
        .iter()
        .map(Vec::len)
        .chain([headings.len()])
        .max()
        .unwrap_or_default();
    let mut widths = vec![0usize; columns];
    for (column, heading) in headings.iter().enumerate() {
        widths[column] = heading.chars().count();
    }
    for row in rows {
        for (column, cell) in row.iter().enumerate() {
            widths[column] = widths[column].max(out::width(cell));
        }
    }
    // The highlight marker takes two columns before every row; where the
    // rest does not fit, the widest columns are cut as the command line
    // cuts them.
    out::fit(&mut widths, usize::from(area.width).saturating_sub(2));
    let constraints: Vec<Constraint> = widths
        .iter()
        .map(|width| Constraint::Length(*width as u16))
        .collect();
    let body = rows.iter().map(|row| {
        Row::new(
            row.iter()
                .zip(&widths)
                .map(|(cell, width)| Cell::from(line(&out::clip(cell, *width), colour))),
        )
    });
    let mut table = Table::new(body, constraints)
        .column_spacing(2)
        .row_highlight_style(Style::new().add_modifier(Modifier::REVERSED))
        .highlight_symbol("› ")
        .highlight_spacing(HighlightSpacing::Always);
    if !headings.is_empty() {
        table = table.header(Row::new(
            headings
                .iter()
                .map(|heading| Cell::from(Run::styled(*heading, dim()))),
        ));
    }
    frame.render_stateful_widget(table, area, state);
}

/// What is under way, or else what was done a moment ago.
fn status(frame: &mut Frame, area: Rect, app: &App) {
    let area = area.inner(Margin::new(1, 0));
    let shown = if let Some(busy) = app.busy() {
        let millis = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|since| since.as_millis())
            .unwrap_or_default();
        Line::from(vec![
            Run::raw(format!("{} ", SPINNER[(millis / 100 % 10) as usize])),
            Run::styled(busy.to_owned(), dim()),
        ])
    } else if let Some(note) = app.note() {
        match note.tone {
            Tone::Good => Line::from(vec![
                Run::styled("✓ ", style(Tone::Good, app.colour)),
                Run::raw(note.text.clone()),
            ]),
            tone => Line::styled(note.text.clone(), style(tone, app.colour)),
        }
    } else {
        Line::default()
    };
    frame.render_widget(Paragraph::new(shown), area);
}

/// The keys that act on the open page and its chosen row, and the keys
/// that move between pages.
fn hints(frame: &mut Frame, area: Rect, app: &App) {
    let area = area.inner(Margin::new(1, 0));
    let mut runs = Vec::new();
    let mut hint = |key: &str, label: &str| {
        if !runs.is_empty() {
            runs.push(Run::styled(" · ", dim()));
        }
        runs.push(Run::styled(key.to_owned(), bold()));
        runs.push(Run::styled(format!(" {label}"), dim()));
    };
    let row = app.row_actions();
    if !row.is_empty() {
        hint("Enter", "actions");
    }
    for action in row.iter().chain(app.tab_actions().iter()) {
        hint(&action.key.to_string(), action.label);
    }
    if app.tab == Tab::Access {
        hint("PgUp PgDn", "log");
        if app.scroll > 0 {
            hint("End", "newest");
        }
    }
    let general = Line::from(vec![
        Run::styled("←→", bold()),
        Run::styled(" pages · ", dim()),
        Run::styled("q", bold()),
        Run::styled(" quit", dim()),
    ]);
    let [left, _, right] = Layout::horizontal([
        Constraint::Fill(1),
        Constraint::Length(2),
        Constraint::Length(general.width() as u16),
    ])
    .areas(area);
    frame.render_widget(Paragraph::new(Line::from(runs)), left);
    frame.render_widget(Paragraph::new(general), right);
}

/// A box over the middle of the screen, as large as its content allows.
fn boxed(frame: &mut Frame, title: &str, width: u16, height: u16) -> Rect {
    let outer = frame.area();
    let area = outer.centered(
        Constraint::Length((width + 4).min(outer.width.saturating_sub(2))),
        Constraint::Length((height + 2).min(outer.height.saturating_sub(2))),
    );
    frame.render_widget(Clear, area);
    let block = Block::bordered()
        .border_type(BorderType::Rounded)
        .title(Run::styled(format!(" {title} "), bold()));
    let inner = block.inner(area).inner(Margin::new(1, 0));
    frame.render_widget(block, area);
    inner
}

fn question(frame: &mut Frame, modal: &Modal, colour: bool) {
    match modal {
        Modal::Pick {
            title,
            headings,
            rows,
            at,
            ..
        } => {
            let hint = "↑↓ move · Enter choose · Esc back";
            let columns = rows.first().map(Vec::len).unwrap_or_default();
            let mut widths = vec![0u16; columns.max(headings.len())];
            for (column, heading) in headings.iter().enumerate() {
                widths[column] = heading.chars().count() as u16;
            }
            for row in rows {
                for (column, cell) in row.iter().enumerate() {
                    widths[column] = widths[column].max(width(cell));
                }
            }
            let content = widths.iter().sum::<u16>() + 2 * widths.len() as u16;
            let height = rows.len() as u16 + u16::from(!headings.is_empty()) + 2;
            let inner = boxed(
                frame,
                title,
                content
                    .max(title.chars().count() as u16 + 2)
                    .max(hint.chars().count() as u16),
                height,
            );
            let [list, _, foot] = Layout::vertical([
                Constraint::Fill(1),
                Constraint::Length(1),
                Constraint::Length(1),
            ])
            .areas(inner);
            let mut state = TableState::default().with_selected(Some(*at));
            render_table(frame, list, headings, rows, &mut state, colour);
            frame.render_widget(Paragraph::new(hint).style(dim()), foot);
        }
        Modal::Confirm { title, lines, .. } => {
            let hint = "y yes · any other key no";
            let widest = lines.iter().map(|l| width(l)).max().unwrap_or_default();
            let height = lines.len() as u16 + u16::from(!lines.is_empty()) + 1;
            let inner = boxed(
                frame,
                title,
                widest
                    .max(title.chars().count() as u16 + 2)
                    .max(hint.chars().count() as u16),
                height,
            );
            let mut shown: Vec<Line> = lines.iter().map(|l| line(l, colour)).collect();
            if !lines.is_empty() {
                shown.push(Line::default());
            }
            shown.push(Line::styled(hint, dim()));
            frame.render_widget(Paragraph::new(shown), inner);
        }
        Modal::Input {
            title,
            secret,
            value,
            kind,
            ..
        } => {
            let typed = if *secret {
                "•".repeat(value.chars().count().min(48))
            } else {
                value.clone()
            };
            let mut shown = vec![
                Line::from(vec![
                    Run::styled("› ", dim()),
                    Run::raw(typed),
                    Run::styled("▏", dim()),
                ]),
                Line::default(),
            ];
            let hint = match kind {
                Some(chosen) => {
                    let (_, label) = models::TASKS[*chosen];
                    shown.push(Line::from(vec![
                        Run::styled("Model task  ", dim()),
                        Run::styled(label, bold()),
                    ]));
                    shown.push(Line::default());
                    "Enter search, or nothing for what trends · Tab next task · Esc back"
                }
                None => "Enter save · Esc back",
            };
            shown.push(Line::styled(hint, dim()));
            let inner = boxed(frame, title, 72, shown.len() as u16);
            frame.render_widget(Paragraph::new(shown), inner);
        }
    }
}
