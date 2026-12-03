-- Gives every existing character the Companions preset just after its Combat preset, where a new
-- character has it, or just after its Stats preset where it has no Combat, or first where it has
-- neither. A page the user wrote under `companions` moves to the slug plus a random suffix first,
-- keeping its blocks. Every page from that slot on moves down one, in two passes through negative
-- positions, because `character_pages_by_position` checks each row as it changes and a single
-- `position + 1` collides with the next page. The slot is read once into a temporary table, since
-- the first pass moves the row it is read from.
UPDATE `character_pages`
SET `slug` = `slug` || '-' || lower(hex(randomblob(4)))
WHERE `preset` = 0 AND `slug` = 'companions';
--> statement-breakpoint
CREATE TEMP TABLE `companions_slot` AS
SELECT
	`characters`.`id` AS `character_id`,
	coalesce(
		(SELECT `position` + 1 FROM `character_pages`
			WHERE `character_id` = `characters`.`id` AND `slug` = 'combat' AND `preset` = 1),
		(SELECT `position` + 1 FROM `character_pages`
			WHERE `character_id` = `characters`.`id` AND `slug` = 'stats' AND `preset` = 1),
		0
	) AS `position`
FROM `characters`
WHERE `characters`.`id` NOT IN (SELECT `character_id` FROM `character_pages` WHERE `slug` = 'companions');
--> statement-breakpoint
UPDATE `character_pages`
SET `position` = -`position` - 1
WHERE `character_id` IN (SELECT `character_id` FROM `companions_slot`)
	AND `position` >= (
		SELECT `position` FROM `companions_slot` WHERE `character_id` = `character_pages`.`character_id`
	);
--> statement-breakpoint
UPDATE `character_pages` SET `position` = -`position` WHERE `position` < 0;
--> statement-breakpoint
INSERT INTO `character_pages` (`character_id`, `slug`, `title`, `position`, `hidden`, `preset`, `blocks`)
SELECT `character_id`, 'companions', 'Companions', `position`, 0, 1, '[{"kind":"section","section":"companions"}]'
FROM `companions_slot`;
--> statement-breakpoint
DROP TABLE `companions_slot`;
