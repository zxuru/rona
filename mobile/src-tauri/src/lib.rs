//! El arranque de la cáscara móvil.
//!
//! La interfaz y el núcleo de la aplicación viajan en `frontendDist`; aquí sólo
//! se abre la superficie nativa que el WebView no puede dar por sí mismo. La
//! primera es **HTTP**: los proveedores piden páginas de sitios que no mandan
//! CORS, y un `fetch` del navegador las rechazaría aunque la app tenga permiso
//! de red. El plugin hace la petición desde Rust y devuelve la respuesta al
//! WebView.
//!
//! La superficie sigue cerrada: no hay sistema de archivos, ni shell, ni SQLite
//! nativo. Lo que no está declarado en `capabilities/default.json` no existe.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .run(tauri::generate_context!())
        .expect("error al arrancar RoNa");
}
