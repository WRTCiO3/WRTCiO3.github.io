// Leo als Desktop-App: ein Fenster (WebView2), das die Dateien aus ../voice eingebaut mitbringt.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Leo konnte nicht starten");
}
