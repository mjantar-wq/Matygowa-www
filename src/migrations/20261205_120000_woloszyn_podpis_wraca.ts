import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Korekta do migracji 20261205_100000 (Michał, 5.12.2026): znacznik Wołoszyna stoi na Skrajnym Wołoszynie, ale podpis
 * zostaje po prostu „Wołoszyn”, a wysokość to 2151 m. Cofamy
 * „Pośredni Wołoszyn” (nazwa PL i EN, odmiana) i w zdaniu opisu szczytu zostaje samo „najwyższy z nich ma 2151 m” (bez „Wielki”/„Pośredni”) do brzmienia sprzed 5.12 i ujednolicamy wysokość
 * 2155 -> 2151. Ruszamy tylko to, co nadal ma dokładnie starą wartość: zmiany z panelu zostają.
 * Dotyczy opublikowanej treści i najnowszej wersji.
 */
const WHERE_UNIT = `slug IN ('woloszyn', 'dom-woloszyn') OR icecoldres_code = 'woloszyn'`
const WHERE_UNIT_V = WHERE_UNIT.replace(/\b(slug|icecoldres_code)\b/g, 'version_$1')
const CASES: [col: string, from: string, to: string][] = [
  ['gen', 'Pośredniego Wołoszyna', 'Wołoszyna'],
  ['acc', 'Pośredni Wołoszyn', 'Wołoszyn'],
  ['loc', 'Pośrednim Wołoszynie', 'Wołoszynie'],
  ['inst', 'Pośrednim Wołoszynem', 'Wołoszynem'],
]
const TEXTS: [locale: string, from: string, to: string][] = [
  ...['Pośredni', 'Wielki'].flatMap((w): [string, string, string][] =>
    ['2155', '2151'].flatMap((n): [string, string, string][] => [
      ['pl', `najwyższy z nich, ${w} Wołoszyn, ma ${n} m`, 'najwyższy z nich ma 2151 m'],
      ['en', `the highest, ${w} Wołoszyn, rises to ${n[0]},${n.slice(1)} m`, 'the highest rises to 2,151 m'],
    ]),
  ),
  ['pl', '2155 m', '2151 m'],
  ['en', '2155 m', '2151 m'],
  ['en', '2,155 m', '2,151 m'],
]
// instr zamiast LIKE: D1 odrzuca wzorzec LIKE dłuższy niż 50 bajtów (polskie znaki liczą się po 2), a to zdanie ma ~53
const FIELDS = ['peak_story', 'story', 'tagline', 'seo_description']

export async function up({ db }: MigrateUpArgs): Promise<void> {
  const now = sql`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  const latest = `\`latest\` = 1 AND`
  for (const locale of ['pl', 'en']) {
    await db.run(sql`UPDATE \`units_locales\` SET \`peak_name\` = 'Wołoszyn' WHERE \`_locale\` = ${locale} AND \`peak_name\` = 'Pośredni Wołoszyn'
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`units\` WHERE ${sql.raw(WHERE_UNIT)});`)
    await db.run(sql`UPDATE \`_units_v_locales\` SET \`version_peak_name\` = 'Wołoszyn' WHERE \`_locale\` = ${locale} AND \`version_peak_name\` = 'Pośredni Wołoszyn'
      AND \`_parent_id\` IN (SELECT \`id\` FROM \`_units_v\` WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)}));`)
  }
  for (const [col, from, to] of CASES) {
    await db.run(sql`UPDATE \`units\` SET ${sql.raw('`peak_name_cases_' + col + '`')} = ${to}
      WHERE ${sql.raw('`peak_name_cases_' + col + '`')} = ${from} AND (${sql.raw(WHERE_UNIT)});`)
    await db.run(sql`UPDATE \`_units_v\` SET ${sql.raw('`version_peak_name_cases_' + col + '`')} = ${to}
      WHERE ${sql.raw(latest)} ${sql.raw('`version_peak_name_cases_' + col + '`')} = ${from} AND (${sql.raw(WHERE_UNIT_V)});`)
  }
  await db.run(sql`UPDATE \`units\` SET \`peak_elevation\` = 2151 WHERE \`peak_elevation\` = 2155 AND (${sql.raw(WHERE_UNIT)});`)
  await db.run(sql`UPDATE \`_units_v\` SET \`version_peak_elevation\` = 2151 WHERE ${sql.raw(latest)} \`version_peak_elevation\` = 2155 AND (${sql.raw(WHERE_UNIT_V)});`)
  for (const [locale, from, to] of TEXTS) {
    for (const f of FIELDS) {
      await db.run(sql`UPDATE \`units_locales\` SET ${sql.raw('`' + f + '`')} = replace(${sql.raw('`' + f + '`')}, ${from}, ${to})
        WHERE \`_locale\` = ${locale} AND instr(${sql.raw('`' + f + '`')}, ${from}) > 0
        AND \`_parent_id\` IN (SELECT \`id\` FROM \`units\` WHERE ${sql.raw(WHERE_UNIT)});`)
      await db.run(sql`UPDATE \`_units_v_locales\` SET ${sql.raw('`version_' + f + '`')} = replace(${sql.raw('`version_' + f + '`')}, ${from}, ${to})
        WHERE \`_locale\` = ${locale} AND instr(${sql.raw('`version_' + f + '`')}, ${from}) > 0
        AND \`_parent_id\` IN (SELECT \`id\` FROM \`_units_v\` WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)}));`)
    }
  }
  await db.run(sql`UPDATE \`units\` SET \`updated_at\` = ${now} WHERE ${sql.raw(WHERE_UNIT)};`)
  await db.run(sql`UPDATE \`_units_v\` SET \`version_updated_at\` = ${now}, \`updated_at\` = ${now}
    WHERE ${sql.raw(latest)} (${sql.raw(WHERE_UNIT_V)});`)
}

export async function down({ db: _db }: MigrateDownArgs): Promise<void> {}
