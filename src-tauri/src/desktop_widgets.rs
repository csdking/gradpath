use std::sync::Mutex;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{
    http::{Request, Response},
    ipc::Channel,
    webview::{NewWindowResponse, PageLoadEvent},
    Manager, PhysicalPosition, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window,
    WindowEvent,
};

const LABEL: &str = "mini-pomodoro";
const SCHEME: &str = "gradpath-widget";
const PATH: &str = "/pomodoro";
const WIDTH: f64 = 340.0;
const HEIGHT: f64 = 86.0;
const STYLE: &str = include_str!("desktop_widgets/pomodoro.css");
const SCRIPT: &str = include_str!("desktop_widgets/pomodoro.js");
const BODY: &str = include_str!("desktop_widgets/pomodoro.html");

pub(crate) fn require_main(label: &str) -> Result<(), String> {
    require_label(label, "main")
}

fn require_label(label: &str, expected: &str) -> Result<(), String> {
    if label == expected {
        Ok(())
    } else {
        Err("此窗口无权执行操作".into())
    }
}

fn allowed_page(url: &tauri::Url) -> bool {
    let local = if cfg!(any(windows, target_os = "android")) {
        url.scheme() == "http" && url.host_str() == Some("gradpath-widget.localhost")
    } else {
        url.scheme() == SCHEME && url.host_str() == Some("localhost")
    };
    local
        && url.port().is_none()
        && url.path() == PATH
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
}

pub(crate) fn respond(
    context: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    let valid = context.webview_label() == LABEL
        && request.method() == "GET"
        && request.uri().path() == PATH
        && request.uri().query().is_none();
    let csp = format!(
        "default-src 'none'; script-src 'sha256-{}'; style-src 'sha256-{}'; \
         connect-src ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'; \
         form-action 'none'; frame-ancestors 'none'",
        STANDARD.encode(Sha256::digest(SCRIPT)),
        STANDARD.encode(Sha256::digest(STYLE)),
    );
    Response::builder()
        .status(if valid { 200 } else { 404 })
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Content-Security-Policy", csp)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(if valid {
            format!(
                "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">\
                     <title>番茄钟</title><style>{STYLE}</style></head>\
                     <body>{BODY}<script>{SCRIPT}</script></body></html>"
            )
            .into_bytes()
        } else {
            Vec::new()
        })
        .expect("valid widget response")
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Mode {
    Focus25,
    Deep50,
    Break5,
    Scheduled,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
enum Subject {
    #[serde(rename = "政治")]
    Politics,
    #[serde(rename = "英语")]
    English,
    #[serde(rename = "数学")]
    Math,
    #[serde(rename = "专业课")]
    Major,
    #[serde(rename = "其他")]
    Other,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Phase {
    Ready,
    Running,
    Paused,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Snapshot {
    title: String,
    seconds: u32,
    mode: Mode,
    subject: Subject,
    phase: Phase,
    noise: bool,
}

impl Snapshot {
    fn validate(&self) -> Result<(), String> {
        let maximum = match self.mode {
            Mode::Focus25 => 1500,
            Mode::Deep50 => 3000,
            Mode::Break5 => 300,
            Mode::Scheduled => 24 * 60 * 60,
        };
        if self.title.chars().count() > 120
            || self.title.chars().any(char::is_control)
            || self.seconds == 0
            || self.seconds > maximum
            || (matches!(self.phase, Phase::Ready)
                && (matches!(self.mode, Mode::Scheduled) || self.seconds != maximum))
        {
            return Err("番茄钟状态超出允许范围".into());
        }
        Ok(())
    }

    fn render(&self, widget: &WebviewWindow) -> tauri::Result<()> {
        // Only base64 data crosses the eval boundary. The page decodes it into text nodes.
        let encoded = self.encoded();
        widget.eval(format!("globalThis.renderPomodoro?.(\"{encoded}\")"))
    }

    fn encoded(&self) -> String {
        STANDARD.encode(serde_json::to_vec(self).expect("serializable widget snapshot"))
    }
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Action {
    Toggle,
    Reset,
    FocusMain,
    QuickCapture,
    Close,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ActionRequest {
    generation: u32,
    action: Action,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WidgetEvent {
    generation: u32,
    action: Action,
}

struct Session {
    generation: u32,
    snapshot: Snapshot,
    events: Channel<WidgetEvent>,
    closing: bool,
}

#[derive(Default)]
pub(crate) struct WidgetState(Mutex<Option<Session>>);

impl WidgetState {
    fn take_generation(&self, generation: u32) -> Option<Session> {
        self.0
            .lock()
            .ok()?
            .take_if(|session| session.generation == generation)
    }
}

#[tauri::command]
pub(crate) async fn open_mini_pomodoro(
    main: WebviewWindow,
    state: State<'_, WidgetState>,
    generation: u32,
    snapshot: Snapshot,
    events: Channel<WidgetEvent>,
) -> Result<(), String> {
    require_main(main.label())?;
    snapshot.validate()?;
    if generation == 0 {
        return Err("悬浮窗会话编号无效".into());
    }
    let app = main.app_handle();
    {
        let mut current = state.0.lock().map_err(|err| err.to_string())?;
        if current.is_some() || app.get_webview_window(LABEL).is_some() {
            return Err("悬浮番茄钟正在关闭或已打开".into());
        }
        *current = Some(Session {
            generation,
            snapshot,
            events,
            closing: false,
        });
    }
    let url = format!("{SCHEME}://localhost{PATH}")
        .parse()
        .expect("valid widget URL");
    let result = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::CustomProtocol(url))
        .title("研路 GradPath · 悬浮番茄钟")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .visible(false)
        .skip_taskbar(true)
        .focused(false)
        .devtools(false)
        .initialization_script(format!(
            "globalThis.pomodoroWidgetGeneration = {generation};"
        ))
        .on_navigation(allowed_page)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_page_load(move |widget, event| {
            if event.event() != PageLoadEvent::Finished || !allowed_page(event.url()) {
                return;
            }
            if let Ok(current) = widget.state::<WidgetState>().0.lock() {
                if let Some(session) = current
                    .as_ref()
                    .filter(|s| s.generation == generation && !s.closing)
                {
                    let _ = session.snapshot.render(&widget);
                }
            }
        })
        .build();
    let widget = match result {
        Ok(widget) => widget,
        Err(error) => {
            take_session(app, generation);
            return Err(error.to_string());
        }
    };
    let close = state
        .0
        .lock()
        .map_err(|err| err.to_string())?
        .as_ref()
        .is_none_or(|session| session.generation != generation || session.closing);
    if close {
        destroy_unopened_widget(&widget, generation).map_err(|err| err.to_string())?;
    } else {
        if let Ok(Some(monitor)) = main.current_monitor() {
            let area = monitor.work_area();
            let scale = monitor.scale_factor();
            let width = ((WIDTH + 16.0) * scale).round() as u32;
            let x = area
                .position
                .x
                .saturating_add(area.size.width.saturating_sub(width) as i32);
            let y = area
                .position
                .y
                .saturating_add((16.0 * scale).round() as i32);
            let _ = widget.set_position(PhysicalPosition::new(x, y));
        }
        if let Err(error) = widget.show() {
            let _ = destroy_unopened_widget(&widget, generation);
            return Err(error.to_string());
        }
    }
    Ok(())
}

fn take_session(app: &tauri::AppHandle, generation: u32) -> Option<Session> {
    app.state::<WidgetState>().take_generation(generation)
}

fn destroy_unopened_widget(widget: &WebviewWindow, generation: u32) -> tauri::Result<()> {
    widget.destroy().inspect_err(|_| {
        take_session(widget.app_handle(), generation);
    })
}

pub(crate) fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != LABEL || !matches!(event, WindowEvent::Destroyed) {
        return;
    }
    let state = window.state::<WidgetState>();
    let session = state.0.lock().ok().and_then(|mut current| current.take());
    if let Some(session) = session {
        let _ = session.events.send(WidgetEvent {
            generation: session.generation,
            action: Action::Close,
        });
    }
}

fn close(app: &tauri::AppHandle, generation: u32) -> Result<bool, String> {
    let state = app.state::<WidgetState>();
    {
        let mut current = state.0.lock().map_err(|err| err.to_string())?;
        let Some(session) = current.as_mut().filter(|s| s.generation == generation) else {
            return Ok(false);
        };
        if session.closing {
            return Ok(true);
        }
        session.closing = true;
    }
    if let Some(widget) = app.get_webview_window(LABEL) {
        if let Err(error) = widget.destroy() {
            if let Ok(mut current) = state.0.lock() {
                if let Some(session) = current.as_mut().filter(|s| s.generation == generation) {
                    session.closing = false;
                }
            }
            return Err(error.to_string());
        }
    }
    Ok(true)
}

pub(crate) fn close_on_main_exit(app: &tauri::AppHandle) {
    let generation = app
        .state::<WidgetState>()
        .0
        .lock()
        .ok()
        .and_then(|current| current.as_ref().map(|session| session.generation));
    if let Some(generation) = generation {
        let _ = close(app, generation);
    }
}

#[tauri::command]
pub(crate) fn close_mini_pomodoro(main: WebviewWindow, generation: u32) -> Result<bool, String> {
    require_main(main.label())?;
    close(main.app_handle(), generation)
}

#[tauri::command]
pub(crate) fn update_mini_pomodoro(
    main: WebviewWindow,
    state: State<'_, WidgetState>,
    generation: u32,
    snapshot: Snapshot,
) -> Result<bool, String> {
    require_main(main.label())?;
    snapshot.validate()?;
    let mut current = state.0.lock().map_err(|err| err.to_string())?;
    let Some(session) = current
        .as_mut()
        .filter(|s| s.generation == generation && !s.closing)
    else {
        return Ok(false);
    };
    session.snapshot = snapshot;
    if let Some(widget) = main.app_handle().get_webview_window(LABEL) {
        session
            .snapshot
            .render(&widget)
            .map_err(|err| err.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
pub(crate) fn mini_pomodoro_action(
    widget: WebviewWindow,
    state: State<'_, WidgetState>,
    request: ActionRequest,
) -> Result<(), String> {
    require_label(widget.label(), LABEL)?;
    if !allowed_page(&widget.url().map_err(|err| err.to_string())?) {
        return Err("悬浮窗页面无效".into());
    }
    let events = {
        let current = state.0.lock().map_err(|err| err.to_string())?;
        let session = current
            .as_ref()
            .filter(|s| s.generation == request.generation && !s.closing)
            .ok_or("此悬浮窗已失效")?;
        session.events.clone()
    };
    let app = widget.app_handle();
    if matches!(request.action, Action::Close) {
        return close(app, request.generation).map(|_| ());
    }
    if matches!(request.action, Action::FocusMain | Action::QuickCapture) {
        let main = app.get_webview_window("main").ok_or("主窗口已关闭")?;
        main.show()
            .and_then(|_| main.unminimize())
            .and_then(|_| main.set_focus())
            .map_err(|err| err.to_string())?;
    }
    events
        .send(WidgetEvent {
            generation: request.generation,
            action: request.action,
        })
        .map_err(|err| err.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot() -> serde_json::Value {
        serde_json::json!({ "title":"数学", "seconds":1500, "mode":"focus25",
            "subject":"数学", "phase":"running", "noise":true })
    }

    #[test]
    fn widget_cleanup_only_takes_the_requested_generation_once() {
        let state = WidgetState::default();
        let new_session = |generation| Session {
            generation,
            snapshot: serde_json::from_value(snapshot()).unwrap(),
            events: Channel::new(|_| Ok(())),
            closing: true,
        };
        *state.0.lock().unwrap() = Some(new_session(1));
        assert_eq!(state.take_generation(1).unwrap().generation, 1);
        assert!(state.take_generation(1).is_none());
        *state.0.lock().unwrap() = Some(new_session(2));
        assert!(state.take_generation(1).is_none());
        assert_eq!(state.take_generation(2).unwrap().generation, 2);
    }

    #[test]
    fn widget_actions_have_fixed_values_and_fields() {
        for action in ["toggle", "reset", "focus_main", "quick_capture", "close"] {
            let request: ActionRequest =
                serde_json::from_value(serde_json::json!({ "generation":1, "action":action }))
                    .unwrap();
            assert_eq!(request.generation, 1);
        }
        for invalid in [
            serde_json::json!({ "generation":1, "action":"other" }),
            serde_json::json!({ "generation":1, "action":"toggle", "other":true }),
            serde_json::json!({ "generation":-1, "action":"toggle" }),
        ] {
            assert!(serde_json::from_value::<ActionRequest>(invalid).is_err());
        }
    }

    #[test]
    fn widget_snapshot_validates_limits_and_enums() {
        let valid =
            |value| serde_json::from_value::<Snapshot>(value).is_ok_and(|s| s.validate().is_ok());
        assert!(valid(snapshot()));
        for (field, value) in [
            ("title", serde_json::json!("字".repeat(121))),
            ("title", serde_json::json!("one\ntwo")),
            ("seconds", serde_json::json!(1501)),
            ("seconds", serde_json::json!(-1)),
            ("seconds", serde_json::json!(0)),
            ("phase", serde_json::json!("stopped")),
            ("mode", serde_json::json!("unknown")),
            ("noise", serde_json::json!("true")),
            ("unexpected", serde_json::json!(true)),
        ] {
            let mut input = snapshot();
            input[field] = value;
            assert!(!valid(input), "{field}");
        }
        let mut scheduled = snapshot();
        scheduled["mode"] = serde_json::json!("scheduled");
        scheduled["phase"] = serde_json::json!("running");
        scheduled["seconds"] = serde_json::json!(6600);
        assert!(valid(scheduled.clone()));
        scheduled["seconds"] = serde_json::json!(86401);
        assert!(!valid(scheduled));
        let mut edge = snapshot();
        edge["title"] = serde_json::json!("字".repeat(120));
        edge["seconds"] = serde_json::json!(1);
        assert!(valid(edge));
        let mut inconsistent = snapshot();
        inconsistent["phase"] = serde_json::json!("ready");
        inconsistent["seconds"] = serde_json::json!(1499);
        assert!(!valid(inconsistent));
    }

    #[test]
    fn widget_snapshot_transports_titles_as_data() {
        let mut value = snapshot();
        value["title"] = serde_json::json!("读《a < b & \"引号\"》\u{2028}下一节");
        let snapshot: Snapshot = serde_json::from_value(value.clone()).unwrap();
        let encoded = snapshot.encoded();
        assert!(encoded
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"+/=".contains(&c)));
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&STANDARD.decode(encoded).unwrap())
                .unwrap(),
            value
        );
    }

    #[test]
    fn widget_requires_exact_labels_and_page() {
        assert!(require_main("main").is_ok());
        assert!(require_main(LABEL).is_err());
        assert!(require_label("main", LABEL).is_err());
        assert!(require_label(LABEL, LABEL).is_ok());
        let origin = if cfg!(any(windows, target_os = "android")) {
            "http://gradpath-widget.localhost"
        } else {
            "gradpath-widget://localhost"
        };
        for (path, expected) in [
            (PATH, true),
            ("/pomodoro?q=1", false),
            ("/pomodoro#top", false),
            ("/", false),
        ] {
            assert_eq!(
                allowed_page(&format!("{origin}{path}").parse().unwrap()),
                expected
            );
        }
    }
}
