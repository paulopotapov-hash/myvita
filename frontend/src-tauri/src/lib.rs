#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // The remote clinical UI receives no native Tauri commands or plugins.
        .run(tauri::generate_context!())
        .expect("failed to start myVita desktop");
}
