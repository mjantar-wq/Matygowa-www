import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Szczyt domku Wołoszyn to Pośredni Wołoszyn (2155 m), tak jak na panoramie z PeakFindera (Michał, 5.12.2026).
 * Zmieniamy tylko dane szczytu (zakładka Szczyt): nazwę PL i EN, odmianę PL i jedno zdanie opisu
 * („najwyższy z nich, Wielki Wołoszyn” / „the highest, Wielki Wołoszyn”). Nazwa domku zostaje „Wołoszyn”.
 * Ruszamy tylko to, co nadal ma dokładnie starą wartość: zmiany z panelu zostają. Dotyczy opublikowanej treści i
 * najnowszej wersji. Podbijamy datę aktualizacji, żeby panel ostrzegł o starej karcie (jak w migracji z #202).
 */
const WHERE_UNIT = `slug IN ('woloszyn', 'dom-woloszyn') OR icecoldres_code = 'woloszyn'`
const WHERE_UNIT_V = WHERE_UNIT.replace(/\b(slug|icecoldres_code)\b/g, 'version_$1')
const NAMES: [locale: string, from: string, to: string][] = [
  ['pl', 'Wołoszyn', 'Pośredni Wołoszyn'],
  ['en', 'Wołoszyn', 'Pośredni Wołoszyn'],
]
const CASES: [col: string, from: string, to: string][] = [
  ['gen', 'Wołoszyna', 'Pośredniego Wołoszyna'],
  ['acc', 'Wołoszyn', 'Pośredni Wołoszyn'],
  ['loc', 'Wołoszynie', 'Pośrednim Wołoszynie'],
  ['inst', 'Wołoszynem', 'Pośrednim Wołoszynem'],
]
const STORY: [locale: string, from: string, to: string][] = [
  ['pl', 'najwyższy z nich, Wielki Wołoszyn, ma 2155 m', 'najwyższy z nich, Pośredni Wołoszyn, ma 2155 m'],
  ['en', 'the highest, Wielki Wołoszyn, rises to 2,155 m', 'the highest, Pośredni Wołoszyn, rises to 2,155 m'],
]

export async function up({ db }: MigrateUpArgs): Promise<void> {
  const now = sql`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  const latest = `\`latest\` = 1 AND`
  for (const [locale, from, to] of NAMES) {
    await db.run(sql`UPDATE \`units_locales\` SET \`peak_name\` = ${to} WHERE \`_locale\` = ${locale} AND \`peak_name\` = ${from}
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`units\` WHERE ${sql.raw(WHERE_UNIT)});`)
    await db.run(sql`UPDATE \`_units_v_locales\` SET \`version_peak_name\` = ${to} WHERE \`_locale\` = ${locale} AND \`version_peak_name\` = ${from}
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`_units_v\` WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)}));`)
  }
  for (const [col, from, to] of CASES) {
    await db.run(sql`UPDATE \`units\` SET ${sql.raw('`peak_name_cases_' + col + '`')} = ${to}
      WHERE ${sql.raw('`peak_name_cases_' + col + '`')} = ${from} AND (${sql.raw(WHERE_UNIT)});`)
    await db.run(sql`UPDATE \`_units_v\` SET ${sql.raw('`version_peak_name_cases_' + col + '`')} = ${to}
      WHERE ${sql.raw(latest)} ${sql.raw('`version_peak_name_cases_' + col + '`')} = ${from} AND (${sql.raw(WHERE_UNIT_V)});`)
  }
  for (const [locale, from, to] of STORY) {
    await db.run(sql`UPDATE \`units_locales\` SET \`peak_story\` = replace(\`peak_story\`, ${from}, ${to})
      WHERE \`_locale\` = ${locale} AND \`peak_story\` LIKE ${'%' + from + '%'}
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`units\` WHERE ${sql.raw(WHERE_UNIT)});`)
    await db.run(sql`UPDATE \`_units_v_locales\` SET \`version_peak_story\` = replace(\`version_peak_story\`, ${from}, ${to})
      WHERE \`_locale\` = ${locale} AND \`version_peak_story\` LIKE ${'%' + from + '%'}
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`_units_v\` WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)}));`)
  }
  await db.run(sql`UPDATE \`units\` SET \`updated_at\` = ${now} WHERE ${sql.raw(WHERE_UNIT)};`)
  await db.run(sql`UPDATE \`_units_v\` SET \`version_updated_at\` = ${now}, \`updated_at\` = ${now}
    WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)});`)
}

export async function down({ db: _db }: MigrateDownArgs): Promise<void> {}
