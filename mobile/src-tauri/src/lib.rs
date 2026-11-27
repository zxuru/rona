//! El arranque de la cáscara móvil.
//!
//! De momento abre la interfaz que viaja en `frontendDist`. La inyección de
//! capacidades y los adaptadores nativos (SQLite, HTTP, archivos) entran en las
//! tareas siguientes de F2; este archivo no lleva lógica de producto.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error al arrancar RoNa");
}
