import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'
import { touchPages } from '../lib/touch-pages'

/**
 * Jurgów Ski na liście „Daleko od zgiełku” na stronie głównej (7.12.2026, Michał): wpis powstał bez zaznaczenia
 * „Pokaż na stronie głównej”, więc lista go pomijała. Zaznaczamy to pole i podnosimy limit karty z 11 na 12 (było dokładnie 11
 * wyróżnionych, więc 12. wpis wypchnąłby najdalszy). Limit zmieniamy tylko tam, gdzie wynosi dokładnie 11, żeby nie ruszać
 * wartości ustawionej w panelu. Dotyczy treści opublikowanej i wersji.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`UPDATE \`attractions\` SET \`featured\` = 1, \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE \`slug\` = 'jurgow-ski';`)
  await db.run(sql`UPDATE \`_attractions_v\` SET \`version_featured\` = 1, \`version_updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE \`version_slug\` = 'jurgow-ski' AND \`latest\` = 1;`)
  await db.run(sql`UPDATE \`pages_blocks_surroundings\` SET \`limit\` = 12 WHERE \`limit\` = 11;`)
  await db.run(sql`UPDATE \`_pages_v_blocks_surroundings\` SET \`limit\` = 12 WHERE \`limit\` = 11;`)
  await touchPages(db)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`UPDATE \`attractions\` SET \`featured\` = 0 WHERE \`slug\` = 'jurgow-ski';`)
  await db.run(sql`UPDATE \`_attractions_v\` SET \`version_featured\` = 0 WHERE \`version_slug\` = 'jurgow-ski' AND \`latest\` = 1;`)
  await db.run(sql`UPDATE \`pages_blocks_surroundings\` SET \`limit\` = 11 WHERE \`limit\` = 12;`)
  await db.run(sql`UPDATE \`_pages_v_blocks_surroundings\` SET \`limit\` = 11 WHERE \`limit\` = 12;`)
  await touchPages(db)
}
