-- Documentos que la familia sube con la matrícula (instructivo 2027):
-- documento de identidad del deportista, certificado de la EPS y documento del acudiente.
-- El archivo se cifra entero (AES-256-GCM, atado a su matrícula y a su tipo) y el texto
-- cifrado se guarda en partes de 80 000 caracteres: D1 limita cada sentencia a 100 KB.
-- Solo el administrador puede descargarlos; nunca hay un enlace público.

CREATE TABLE archivos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inscripcion_id INTEGER NOT NULL REFERENCES inscripciones (id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('identidad', 'eps', 'identidad_acudiente')),
    formato TEXT NOT NULL CHECK (formato IN ('pdf', 'jpg')),
    -- bytes del archivo original y caracteres guardados (para vigilar el espacio de D1)
    tamano INTEGER NOT NULL CHECK (tamano > 0),
    guardado INTEGER NOT NULL CHECK (guardado > 0),
    partes INTEGER NOT NULL CHECK (partes BETWEEN 1 AND 100),
    creado TEXT NOT NULL,
    UNIQUE (inscripcion_id, tipo)
);

CREATE TABLE archivo_partes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    archivo_id INTEGER NOT NULL REFERENCES archivos (id) ON DELETE CASCADE,
    n INTEGER NOT NULL CHECK (n >= 0),
    contenido TEXT NOT NULL,
    UNIQUE (archivo_id, n)
);
