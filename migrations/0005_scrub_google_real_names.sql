-- Eliminar nombres reales y fotos personales importadas desde Google
-- Ninguna cuenta de Google debe almacenar ni exponer el nombre real ni la foto del correo.

UPDATE users
SET username = 'miembro-' || substr(id, -6),
    avatar_url = ''
WHERE google_sub IS NOT NULL;
