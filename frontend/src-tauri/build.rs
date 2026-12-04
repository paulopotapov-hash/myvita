fn main() {
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        let origin = std::env::var("MYVITA_DESKTOP_ORIGIN")
            .expect("Release desktop builds require MYVITA_DESKTOP_ORIGIN (the deployed HTTPS myVita origin)");
        assert!(origin.starts_with("https://"), "MYVITA_DESKTOP_ORIGIN must use HTTPS");
    }
    tauri_build::build()
}
