-- Agregar columna de ícono oficial de CurseForge a la tabla addons

ALTER TABLE addons ADD COLUMN icon_url TEXT NOT NULL DEFAULT '';

UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2052/531/256/256/639252398894563478.png' WHERE id = 'addon-atlasloot-forever';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2166/401/256/256/639291472015127682.png' WHERE id = 'addon-openmap';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/483/32/256/256/637782408501667202.png' WHERE id = 'addon-leatrix-plus';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/199/661/256/256/636908483866103322.png' WHERE id = 'addon-dbm-core';
UPDATE addons SET curseforge_url = 'https://www.curseforge.com/wow/addons/dbm-vanilla', icon_url = 'https://media.forgecdn.net/avatars/thumbnails/199/652/256/256/636908480987211329.png' WHERE id = 'addon-dbm-forever-vanilla';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2218/764/256/256/639306029966247610.png' WHERE id = 'addon-dungeon-journal';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/1403/232/256/256/638909541952729618.png' WHERE id = 'addon-auctionator';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2107/109/256/256/639272417824694735.png' WHERE id = 'addon-mastercraft';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2204/622/256/256/639302390070923019.png' WHERE id = 'addon-gathermate2';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/1856/75/256/256/639166396169702876.png' WHERE id = 'addon-whisper-messenger';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2066/544/256/256/639258050504519282.png' WHERE id = 'addon-gearscore';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2051/657/256/256/639251946520387830.png' WHERE id = 'addon-gearquest-forever';
UPDATE addons SET icon_url = 'https://media.forgecdn.net/avatars/thumbnails/2055/623/256/256/639253636882689440.png' WHERE id = 'addon-cooldown-manager';
