import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Włączenie „Osada na żywo” na stronie Osada (Michał, 17.12.2026, karta decyzji „Włącz teraz”) ze zdjęciem zastępczym
 * z galerii. Test i produkcja to jedna baza, więc sekcję widzą od razu goście. Wyłączenie: Ustawienia strony → Kamera.
 * Zdjęcie zastępcze ustawiamy tylko, jeśli redaktor jeszcze żadnego nie wybrał; włącznik tylko podnosimy raz (migracja
 * nie wraca do niego przy kolejnych wdrożeniach, więc późniejsze wyłączenie w panelu zostaje).
 */
const FALLBACK = 'K12_hero_tatry_zima_16x9_foto.webp'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`UPDATE \`settings\` SET \`camera_enabled\` = 1, \`camera_fallback_id\` = COALESCE(\`camera_fallback_id\`, (SELECT \`id\` FROM \`media\` WHERE \`filename\` = ${FALLBACK} LIMIT 1)), \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`UPDATE \`settings\` SET \`camera_enabled\` = 0, \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)
}
