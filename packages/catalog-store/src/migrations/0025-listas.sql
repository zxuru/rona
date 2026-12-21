-- Las listas personalizadas del usuario.
--
-- Dos tablas y no una columna en `anime`: el nombre es del usuario y el refresco
-- del proveedor reescribe la fila del titulo, asi que la lista vive aparte. La
-- pertenencia guarda el anime por su id, como las otras marcas, y las dos claves
-- ajenas borran en cascada: quitar una lista se lleva sus filas y una obra que
-- desaparezca del catalogo no deja pertenencias huerfanas.
--
-- `name_key` es el nombre normalizado -recortado, en minusculas, con los espacios
-- colapsados- y es el que impide dos listas «Waifus» y «waifus». El nombre que se
-- pinta es `name`; la clave solo existe para comparar.

CREATE TABLE user_list (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE user_list_item (
  list_id  INTEGER NOT NULL REFERENCES user_list (id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL REFERENCES anime (id) ON DELETE CASCADE,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (list_id, anime_id)
);

CREATE INDEX user_list_item_por_anime ON user_list_item (anime_id);
