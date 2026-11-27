pub mod backup;
pub mod credential;
pub mod dialog;
pub mod error;
pub mod logger;
pub mod menu;
pub mod oauth;
pub mod path;
pub mod server;
pub mod updater;
pub mod util;
pub mod webview;

use std::sync::OnceLock;

use tauri::Emitter;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_window_state::StateFlags;

use random_port::{PortPicker, Protocol};

use error::AukError;

static SERVER_PORT: OnceLock<u16> = OnceLock::new();

#[tauri::command]
fn is_portable() -> bool {
    cfg!(feature = "portable")
}

#[tauri::command]
fn auk_auth_port() -> u16 {
    SERVER_PORT
        .get()
        .copied()
        .expect("Server port not initialized")
}

fn setup_deep_link_handler(app: &tauri::App) -> Result<(), AukError> {
    let handle = app.handle().clone();

    app.deep_link().on_open_url(move |event| {
        let urls = event.urls();
        tracing::info!(
            urls = ?urls,
            count = urls.len(),
            "Processing deep link request"
        );

        if let Err(e) = handle.emit("scheme-request-received", urls) {
            tracing::error!(
                error.message = %e,
                error.type = %std::any::type_name_of_val(&e),
                "Deep link event emission failed"
            );
        }
    });

    tracing::info!(app_name = %app.package_info().name, "Configured deep link handler");

    Ok(())
}

fn setup_server(app: &tauri::App) -> Result<u16, AukError> {
    let server_port: u16 = PortPicker::new()
        .protocol(Protocol::Tcp)
        .port_range(15000..=25000)
        .pick()
        .map_err(|_| AukError::ServerPortInitialization)?;

    tracing::info!("Selected server port: {}", server_port);
    SERVER_PORT
        .set(server_port)
        .map_err(|_| AukError::ServerPortInitialization)?;

    let port = *SERVER_PORT
        .get()
        .ok_or(AukError::ServerPortInitialization)?;
    tracing::info!(port = port, "Initializing server with pre-selected port");

    let port = server::init(port, app.handle().clone());
    tracing::info!(port = port, "Server initialization complete");

    Ok(port)
}

async fn setup_version_backup(app: &tauri::App) -> Result<(), AukError> {
    tracing::info!("Checking for version changes and performing backup if needed");

    let handle = app.handle().clone();
    match tauri::async_runtime::spawn_blocking(move || {
        backup::perform_version_check_and_backup(handle)
    })
    .await
    {
        Ok(Ok(_)) => {
            tracing::info!("Version backup check completed successfully");
            Ok(())
        }
        Ok(Err(e)) => {
            tracing::error!(
                error = %e,
                "Version backup check failed, but continuing with startup"
            );
            Ok(())
        }
        Err(e) => {
            tracing::error!(
                error = %e,
                "Version backup task panicked, but continuing with startup"
            );
            Ok(())
        }
    }
}

/// Gracefully quit the Auk Desktop
///
/// This command is invoked from the frontend when the user triggers
/// the quit action (typically via Cmd+Q/Ctrl+Q keyboard shortcut).
///
/// It performs a clean shutdown by logging the quit request
/// for debugging and then calling `app.exit(0)` which triggers
/// v2's graceful shutdown.
///
/// It basically trigger `RunEvent::ExitRequested`
/// followed by `RunEvent::Exit` events.
/// See https://docs.rs/tauri/latest/tauri/struct.AppHandle.html#method.exit
static EXIT_ALLOWED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

static GUARD_READY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static REQUESTED_EXIT_CODE: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

#[tauri::command]
fn register_workspace_close_guard() {
    GUARD_READY.store(true, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
fn finish_guarded_quit(app: tauri::AppHandle) {
    EXIT_ALLOWED.store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(REQUESTED_EXIT_CODE.load(std::sync::atomic::Ordering::SeqCst));
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) -> Result<(), String> {
    tracing::info!("Quit command received, shutting down application");
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mode = if cfg!(feature = "portable") {
        "portable"
    } else {
        "standard"
    };
    tracing::info!(mode = mode, "Auk Desktop running in {} mode", mode);

    #[cfg(all(feature = "portable", windows))]
    {
        tracing::debug!("Checking WebView initialization for portable Windows variant");
        webview::init_webview();
    }

    let app = tauri::Builder::default()
        .setup(|app| {
            tauri::async_runtime::block_on(async {
                if let Err(e) = setup_version_backup(app).await {
                    tracing::error!(error = %e, "Failed to setup version backup");
                    return Err(e.into());
                }

                if let Err(e) = setup_server(app) {
                    tracing::error!(error = %e, "Failed to setup server");
                    return Err(e.into());
                }

                if let Err(e) = setup_deep_link_handler(app) {
                    tracing::error!(error = %e, "Failed to setup deep link handler");
                    return Err(e.into());
                }

                tracing::info!("Starting Auk Desktop v{}", env!("CARGO_PKG_VERSION"));
                Ok(())
            })
        })
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    StateFlags::SIZE
                        | StateFlags::POSITION
                        | StateFlags::MAXIMIZED
                        | StateFlags::FULLSCREEN,
                )
                .with_denylist(&["main"])
                .build(),
        )
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_relay::init())
        .on_menu_event(menu::handle_menu_event)
        .invoke_handler(tauri::generate_handler![
            is_portable,
            auk_auth_port,
            quit_app,
            finish_guarded_quit,
            register_workspace_close_guard,
            backup::check_and_backup_on_version_change,
            credential::store_credential,
            credential::get_credential,
            credential::delete_credential,
            updater::check_for_updates,
            updater::download_and_install_update,
            updater::restart_application,
            updater::cancel_update,
            updater::get_download_progress,
            updater::is_portable_mode,
            menu::set_app_menu,
            oauth::oauth_http_request,
            path::canonical_workspace_path,
            path::get_config_dir,
            path::get_latest_dir,
            path::get_instance_dir,
            path::get_store_dir,
            path::get_backup_dir,
            path::get_logs_dir,
        ])
        .build(tauri::generate_context!());

    match app {
        Ok(app) => app.run(|handle, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                use tauri::{Emitter, Manager};
                if GUARD_READY.load(std::sync::atomic::Ordering::SeqCst)
                    && !EXIT_ALLOWED.load(std::sync::atomic::Ordering::SeqCst)
                    && !handle.webview_windows().is_empty()
                {
                    REQUESTED_EXIT_CODE.store(code.unwrap_or(0), std::sync::atomic::Ordering::SeqCst);
                    api.prevent_exit();
                    let _ = handle.emit("auk:quit-requested", ());
                }
            }
        }),
        Err(e) => tracing::error!(error = %e, "Error while running Auk Desktop"),
    }
}
