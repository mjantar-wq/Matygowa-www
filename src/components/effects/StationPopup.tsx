'use client'

import { useRef, type ReactNode } from 'react'

/**
 * Nazwa ośrodka na stronie Warunki narciarskie: klik otwiera to samo okienko (<dialog class="mo-popup">) z opisem
 * obiektu z Okolicy, co lista atrakcji (AttractionPopup). Treść okienka przychodzi z serwera jako children.
 */
export function StationPopup({ name, label, closeLabel, children }: { name: string; label: string; closeLabel: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <div className="mo-warunki__kop">
      <h2 className="mo-h3">
        <button type="button" className="mo-warunki__nazwa" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog" title={label}>
          {name}
        </button>
      </h2>
      <dialog
        ref={dialog}
        className="mo-popup"
        aria-label={name}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div className="mo-popup__pasek">
          <button type="button" className="mo-popup__close" onClick={() => dialog.current?.close()} aria-label={closeLabel} autoFocus>
            ×
          </button>
        </div>
        <div className="mo-popup__tresc">{children}</div>
      </dialog>
    </div>
  )
}
