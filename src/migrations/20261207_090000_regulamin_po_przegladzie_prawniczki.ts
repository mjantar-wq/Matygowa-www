import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'
import { touchPages } from '../lib/touch-pages'
import { REGULAMIN_2026_12_BODY, REGULAMIN_2026_12_INTRO } from '../lib/regulamin-2026-12'

/**
 * Nowy regulamin (Michał, 6.12.2026): wersja prawniczki z decyzjami Michała, bez symbolu paragrafu, z odsyłaczem do
 * Polityki prywatności zamiast pełnej klauzuli RODO (pełniejsza wersja jest w room booku). Tekst zmienia się w całości,
 * więc podmieniamy całą treść bloku regulaminu i datę „Obowiązuje od” w treści opublikowanej oraz w najnowszej wersji
 * w panelu. Starsze wersje zostają bez zmian, więc poprzedni regulamin można przywrócić w panelu (Wersje → Przywróć);
 * dlatego `down` niczego nie cofa.
 */
const LOCALES = ['pl', 'en'] as const

export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const l of LOCALES) {
    const body = JSON.stringify(REGULAMIN_2026_12_BODY[l])
    const intro = REGULAMIN_2026_12_INTRO[l]
    // treść opublikowana: pierwszy blok tekstu strony „regulamin” (import zakłada jeden)
    await db.run(sql`UPDATE \`pages_blocks_rich_text_locales\` SET \`body\` = ${body}
      WHERE \`_locale\` = ${l} AND \`_parent_id\` = (
        SELECT b.\`id\` FROM \`pages_blocks_rich_text\` b JOIN \`pages\` p ON p.\`id\` = b.\`_parent_id\`
        WHERE p.\`slug\` = 'regulamin' AND b.\`_path\` = 'layout' ORDER BY b.\`_order\` LIMIT 1)`)
    // najnowsza wersja w panelu: inaczej formularz pokazałby stary tekst i zapis by go przywrócił
    await db.run(sql`UPDATE \`_pages_v_blocks_rich_text_locales\` SET \`body\` = ${body}
      WHERE \`_locale\` = ${l} AND \`_parent_id\` = (
        SELECT b.\`id\` FROM \`_pages_v_blocks_rich_text\` b JOIN \`_pages_v\` v ON v.\`id\` = b.\`_parent_id\`
        WHERE v.\`version_slug\` = 'regulamin' AND v.\`latest\` = 1 AND b.\`_path\` = 'version.layout' ORDER BY b.\`_order\` LIMIT 1)`)
    await db.run(sql`UPDATE \`pages_locales\` SET \`intro\` = ${intro}
      WHERE \`_locale\` = ${l} AND \`_parent_id\` IN (SELECT \`id\` FROM \`pages\` WHERE \`slug\` = 'regulamin')`)
    await db.run(sql`UPDATE \`_pages_v_locales\` SET \`version_intro\` = ${intro}
      WHERE \`_locale\` = ${l} AND \`_parent_id\` IN (SELECT \`id\` FROM \`_pages_v\` WHERE \`version_slug\` = 'regulamin' AND \`latest\` = 1)`)
  }
  await touchPages(db)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // celowo puste: poprzedni regulamin zostaje w starszych wersjach strony w panelu
}
