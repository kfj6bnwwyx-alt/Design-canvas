// Canvas as a desktop app. The window opens on a start page that asks for a project folder; the app then starts the
// canvas for it (the same `canvas` command, as a child process), waits for it to answer, and shows its board. Quitting
// the app stops the canvas it started. A canvas already running on the port is shown as it is, and left running.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent, State};

/// The port the canvas listens on unless `CANVAS_PORT` says another: the one Claude's connection to it is set up for.
const DEFAULT_PORT: u16 = 4400;

fn port() -> u16 {
    std::env::var("CANVAS_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT)
}
/// How long a canvas may take to answer: it may have a dev server to start first.
const START_WAIT: Duration = Duration::from_secs(90);

/// The canvas this app started, if it started one.
struct Started(Mutex<Option<Child>>);

fn board_url() -> String {
    format!("http://localhost:{}/__canvas/", port())
}

/// Whether something answers on the canvas's port.
fn listening() -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port()));
    TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

/// Where the canvas command is: `CANVAS_BIN`, or the one in the repository this app was built from.
fn canvas_bin() -> String {
    std::env::var("CANVAS_BIN")
        .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../bin/canvas.js").to_string())
}

/// The canvas's own options for what to show: a running app's address, or no app at all. Empty leaves it to the
/// project's dev script.
fn target_options(target: &str, no_app: bool) -> Vec<String> {
    if no_app {
        return vec!["--no-app".into()];
    }
    match target.trim() {
        "" => vec![],
        url => vec!["--target".into(), url.into()],
    }
}

/// Start the canvas in `project`. Through a login shell, since an app opened from the Dock has no PATH with node on it.
fn spawn_canvas(project: &str, options: &[String]) -> std::io::Result<Child> {
    Command::new("/bin/zsh")
        .args(["-lc", "exec node \"$@\"", "canvas", &canvas_bin()])
        .args(["--project", project, "--port", &port().to_string()])
        .args(options)
        .current_dir(project)
        .stdin(Stdio::null())
        .spawn()
}

/// Wait for the canvas to answer. An error if it stopped first, or never did.
fn wait_until_up(child: &mut Child) -> Result<(), String> {
    let began = Instant::now();
    while began.elapsed() < START_WAIT {
        if listening() {
            return Ok(());
        }
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!("The canvas stopped before it was ready ({status})."));
        }
        sleep(Duration::from_millis(250));
    }
    Err("The canvas didn't answer in time.".into())
}

/// Ask a process to stop, as Ctrl-C would, so the canvas stops a dev server it started.
fn stop(child: &mut Child) {
    let _ = Command::new("/bin/kill").args(["-TERM", &child.id().to_string()]).status();
    let _ = child.wait();
}

/// Whether a canvas is already running, for the start page to offer it.
#[tauri::command]
fn canvas_running() -> Option<String> {
    listening().then(board_url)
}

/// The folder the app was opened with (`open Canvas.app --args <folder>`), for the start page to offer.
#[tauri::command]
fn opened_with() -> Option<String> {
    std::env::args().nth(1).filter(|arg| Path::new(arg).is_dir())
}

/// Start the canvas for a project, and give the address of its board.
#[tauri::command(async)]
fn start_canvas(project: String, target: String, no_app: bool, started: State<Started>) -> Result<String, String> {
    if listening() {
        return Ok(board_url());
    }
    if !Path::new(&project).is_dir() {
        return Err(format!("{project} isn't a folder."));
    }
    let mut child = spawn_canvas(&project, &target_options(&target, no_app)).map_err(|e| format!("Couldn't start the canvas: {e}"))?;
    if let Err(why) = wait_until_up(&mut child) {
        stop(&mut child);
        return Err(why);
    }
    *started.0.lock().map_err(|_| "The app's state is broken.".to_string())? = Some(child);
    Ok(board_url())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Started(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![canvas_running, opened_with, start_canvas])
        .build(tauri::generate_context!())
        .expect("the app couldn't start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Ok(mut started) = app.state::<Started>().0.lock() {
                    if let Some(mut child) = started.take() {
                        stop(&mut child);
                    }
                }
            }
        });
}
