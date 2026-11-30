/**
 * Versiones vigentes de los textos que las familias leen y aceptan.
 * Con cada aceptación se guarda la versión y la huella SHA-256 del texto,
 * para poder demostrar exactamente qué se aceptó.
 *
 * Si cambias un texto en public/documentos.html o public/privacidad.html:
 *   1. sube su "version"
 *   2. ejecuta `npm run legal` y copia aquí la nueva huella
 * (`npm test` falla si la huella no coincide con el texto publicado).
 */
export const LEGAL = {
  politica: { version: '2026-11-29', sha256: '1fa9240fc6acc11fcae493d2fc0b086a13b3ee5288e945752235957f8806426b' },
  reglamento: { version: '2027', sha256: '8e5e7f304efbb36aa765866df4ab71a4f3d736b3722f60edc1b8b07a8ac13d3e' },
  instructivo: { version: '2027', sha256: '56f26f02ec75a40dac496b015540b26b6d8d23e5383aefa8acb80b1b24be4147' },
};

export const versionesVigentes = () => Object.fromEntries(
  Object.entries(LEGAL).map(([nombre, doc]) => [nombre, doc.version]),
);
