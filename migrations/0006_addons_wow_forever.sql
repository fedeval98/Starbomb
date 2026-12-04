-- Catálogo oficial de Addons recomendados para Starbomb Guild (WoW Forever)

DELETE FROM addons;

INSERT INTO addons (id, name, category, priority, description, curseforge_url, sort_order) VALUES
  (
    'addon-atlasloot-forever',
    'AtlasLoot Forever',
    'Mazmorras y Botín',
    'esencial',
    'Consulta dentro del juego todas las tablas de botín de jefes, mazmorras, bandas, facciones y profesiones adaptadas a WoW Forever.',
    'https://www.curseforge.com/wow/addons/atlasloot-classic-forever',
    1
  ),
  (
    'addon-openmap',
    'OpenMap',
    'Mapas y Navegación',
    'esencial',
    'Mapa del mundo continuo y de código abierto para WoW Forever que conserva el estilo artístico Vanilla con desplazamiento fluido y zoom.',
    'https://www.curseforge.com/wow/addons/openmap',
    2
  ),
  (
    'addon-worldmap-forever-xige',
    'WorldMap Forever by Xige',
    'Mapas y Navegación',
    'esencial',
    'Muestra servicios de ciudad, misiones disponibles y cadenas de misiones de mazmorra sobre los mapas de zona de WoW Forever, con agrupación de íconos e integración con OpenMap.',
    'https://www.curseforge.com/wow/search?class=addons&search=World+Map+Forever+xige',
    3
  ),
  (
    'addon-auto-spell-ranks',
    'Auto Spell Ranks',
    'Interfaz y Utilidad',
    'esencial',
    'Actualiza automáticamente los hechizos y habilidades de tus barras de acción al rango más alto apenas los aprendés en tu instructor.',
    'https://www.curseforge.com/wow/addons/auto-spell-ranks',
    4
  ),
  (
    'addon-leatrix-plus',
    'Leatrix Plus',
    'Interfaz y Utilidad',
    'esencial',
    'Pack modular de mejoras de calidad de vida para WoW Forever: automatización de ventas y reparaciones, entregas rápidas de misiones y ajustes de interfaz, chat y cámara.',
    'https://www.curseforge.com/wow/addons/leatrix-plus',
    5
  ),
  (
    'addon-dbm-core',
    'Deadly Boss Mods (DBM-Core)',
    'Combate y Bandas',
    'esencial',
    'Motor principal de alertas visuales, avisos y temporizadores para encuentros contra jefes de mazmorra y banda en WoW Forever y Vanilla.',
    'https://www.curseforge.com/wow/addons/deadly-boss-mods',
    6
  ),
  (
    'addon-dbm-forever-vanilla',
    'DBM - Forever and Vanilla',
    'Combate y Bandas',
    'esencial',
    'Módulos de encuentros específicos para las mazmorras y bandas de WoW Forever y Vanilla. Requiere tener instalado DBM-Core.',
    'https://www.curseforge.com/wow/addons/dbm-classic-vanilla',
    7
  ),
  (
    'addon-dungeon-journal',
    'Dungeon Journal',
    'Mazmorras y Botín',
    'recomendado',
    'Guía integrada dentro del juego para consultar botín de jefes, habilidades, misiones y recompensas de cada mazmorra sin salir de WoW.',
    'https://www.curseforge.com/wow/addons/dungeonjournal',
    8
  ),
  (
    'addon-auctionator',
    'Auctionator',
    'Economía y Subastas',
    'recomendado',
    'Simplifica la Casa de Subastas con interfaces rápidas de compra y venta, listas de compras, detección de precios más bajos y tooltips de valor.',
    'https://www.curseforge.com/wow/addons/auctionator',
    9
  ),
  (
    'addon-mastercraft',
    'Mastercraft',
    'Profesiones y Recolección',
    'recomendado',
    'Asistente todo-en-uno de profesiones (1–300): recomienda las recetas más eficientes para subir nivel, calcula costos reales de subasta y arma listas de materiales.',
    'https://www.curseforge.com/wow/addons/mastercraft',
    10
  ),
  (
    'addon-gathermate2',
    'GatherMate2',
    'Profesiones y Recolección',
    'recomendado',
    'Registra y marca en el mapa del mundo y minimapa la ubicación exacta de hierbas, vetas de minería, bancos de pesca y tesoros.',
    'https://www.curseforge.com/wow/addons/gathermate2',
    11
  ),
  (
    'addon-whisper-messenger',
    'Whisper Messenger',
    'Chat y Comunicación',
    'opcional',
    'Reemplaza los susurros tradicionales del chat por una interfaz moderna tipo mensajero con ventanas individuales, avisos de mensajes sin leer e historial.',
    'https://www.curseforge.com/wow/addons/whisper-messenger',
    12
  ),
  (
    'addon-gearscore',
    'GearScore',
    'Equipo y Progresión',
    'opcional',
    'Calcula y muestra la puntuación de equipo, nivel de objeto, encantamientos y talentos al inspeccionar personajes en WoW Forever.',
    'https://www.curseforge.com/wow/addons/gearscore-forever',
    13
  ),
  (
    'addon-gearquest-forever',
    'GearQuest Forever',
    'Equipo y Progresión',
    'opcional',
    'Compañero de subida y equipamiento (1–60) con pesos de estadísticas por clase y especialización para rastrear las mejores mejoras disponibles.',
    'https://www.curseforge.com/wow/addons/gearquest-forever',
    14
  ),
  (
    'addon-cooldown-manager',
    'Cooldown Manager',
    'Combate y Bandas',
    'opcional',
    'Organiza filas limpias de íconos y temporizadores para seguir tiempos de reutilización de habilidades, utilidades, abalorios y beneficios en combate.',
    'https://www.curseforge.com/wow/addons/forever-cooldown-manager',
    15
  );
