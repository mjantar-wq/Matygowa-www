import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'
import { touchPages } from '../lib/touch-pages'

/**
 * Adres spółki (Michał, 6.12.2026): DKSKA ma siedzibę przy ul. Jurowieckiej 56, 15-101 Białystok (zmiana w KRS w toku).
 * Podmieniamy dotychczasowy, dokładny fragment adresu we wszystkich tekstach stron (Polityka prywatności), w treści
 * opublikowanej i w wersjach, więc tekst zmieniony ręcznie w panelu zostaje.
 */
const BODY: [from: string, to: string][] = [['ul. Kombatantów 4/320, 15-110 Białystok', 'ul. Jurowiecka 56, 15-101 Białystok']]
const q = (v: string) => `'${v.replace(/'/g, "''")}'`

async function swap(db: MigrateUpArgs['db'], body: typeof BODY) {
  for (const [from, to] of body) {
    await db.run(sql.raw(`UPDATE \`pages_blocks_rich_text_locales\` SET \`body\` = replace(\`body\`, ${q(from)}, ${q(to)}) WHERE instr(\`body\`, ${q(from)}) > 0`))
    await db.run(sql.raw(`UPDATE \`_pages_v_blocks_rich_text_locales\` SET \`body\` = replace(\`body\`, ${q(from)}, ${q(to)}) WHERE instr(\`body\`, ${q(from)}) > 0`))
  }
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await swap(db, BODY)
  await touchPages(db)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await swap(db, BODY.map(([f, t]) => [t, f]))
  await touchPages(db)
}
