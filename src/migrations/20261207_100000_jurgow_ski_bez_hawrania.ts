import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Jurgów Ski (6.12.2026, Michał): ośrodek nie leży na stoku Hawrania, więc znika to sformułowanie z krótkiego opisu i opisu
 * rozszerzonego (PL i EN). Podmieniamy tylko dokładne, dotychczasowe fragmenty, więc teksty edytowane w panelu zostają.
 * Dotyczy treści opublikowanej i wersji.
 */
const SWAP: [from: string, to: string][] = [["u stóp Hawrania, ze", "w Jurgowie, ze"], ["at the foot of Hawrań, with", "in Jurgów, with"], ["leży na stoku Hawrania, w Jurgowie,", "leży w Jurgowie,"], ["lies on the slope of Hawrań in Jurgów,", "lies in Jurgów,"]]
const q = (v: string) => `'${v.replace(/'/g, "''")}'`

async function swap(db: MigrateUpArgs['db'], pairs: typeof SWAP) {
  for (const [from, to] of pairs) {
    for (const [table, col] of [['attractions_locales', 'summary'], ['attractions_locales', 'description'], ['_attractions_v_locales', 'version_summary'], ['_attractions_v_locales', 'version_description']]) {
      await db.run(sql.raw(`UPDATE \`${table}\` SET \`${col}\` = replace(\`${col}\`, ${q(from)}, ${q(to)}) WHERE instr(\`${col}\`, ${q(from)}) > 0`))
    }
  }
  // 6.12 (Michał): zdjęcie z Wikimedia Commons jest nieatrakcyjne, znika z galerii Jurgów Ski (zostaje zdjęcie główne)
  if (pairs === SWAP) {
    await db.run(sql`DELETE FROM \`attractions_rels\` WHERE \`path\` = 'gallery' AND \`parent_id\` IN (SELECT \`id\` FROM \`attractions\` WHERE \`slug\` = 'jurgow-ski') AND \`media_id\` IN (SELECT \`id\` FROM \`media\` WHERE \`filename\` = 'A_jurgow-ski_2.webp')`)
    await db.run(sql`DELETE FROM \`_attractions_v_rels\` WHERE \`path\` = 'version.gallery' AND \`parent_id\` IN (SELECT \`id\` FROM \`_attractions_v\` WHERE \`version_slug\` = 'jurgow-ski') AND \`media_id\` IN (SELECT \`id\` FROM \`media\` WHERE \`filename\` = 'A_jurgow-ski_2.webp')`)
  }
  await db.run(sql`UPDATE \`attractions\` SET \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE \`slug\` = 'jurgow-ski'`)
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await swap(db, SWAP)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await swap(db, SWAP.map(([f, t]) => [t, f]))
}
