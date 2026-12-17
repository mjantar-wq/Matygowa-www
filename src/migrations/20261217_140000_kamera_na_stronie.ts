import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Podgląd z kamery („Osada na żywo” na stronie Okolica): przełącznik i zdjęcie zastępcze w Ustawieniach strony → Kamera.
 * Domyślnie wyłączone, więc sekcja pojawi się dopiero po włączeniu w panelu. Istniejące ustawienia nie są zmieniane.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`settings\` ADD \`camera_enabled\` integer DEFAULT false;`)
  await db.run(sql`ALTER TABLE \`settings\` ADD \`camera_fallback_id\` integer REFERENCES media(id) ON DELETE set null;`)
  await db.run(sql`CREATE INDEX \`settings_camera_fallback_idx\` ON \`settings\` (\`camera_fallback_id\`);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX IF EXISTS \`settings_camera_fallback_idx\`;`)
  await db.run(sql`ALTER TABLE \`settings\` DROP COLUMN \`camera_fallback_id\`;`)
  await db.run(sql`ALTER TABLE \`settings\` DROP COLUMN \`camera_enabled\`;`)
}
