-- Ajustar personajes iniciales al catálogo oficial Alianza de WoW Forever

UPDATE characters
SET race = 'Humano', class_name = 'Mago', faction = 'Alianza',
    summary = 'Cronista errante de Ventormenta, guardián de los archivos antiguos y relator de la taberna de Starbomb.'
WHERE id = 'char-thaelen';

UPDATE characters
SET race = 'Elfo de la Noche', class_name = 'Sacerdote', faction = 'Alianza'
WHERE id = 'char-vespera';

UPDATE characters
SET race = 'Humano', class_name = 'Paladín', faction = 'Alianza'
WHERE id = 'char-aldric';

UPDATE characters
SET race = 'Enano', class_name = 'Chamán', faction = 'Alianza',
    title = 'Guardián de las Cumbres',
    summary = 'Veterano de Forjaz que escucha a los espíritus de la tormenta y anota cada batalla de la hermandad.'
WHERE id = 'char-morvath';
