import type { ReactNode } from 'react'

/** The seed packet card of the menu and co-op screens (rule 15.9): a crimped top strip, then the content. */
export function Packet({ children, wide = false }: { children: ReactNode; /** Room for the two columns of the signed-in menu (rule 16.1). */ wide?: boolean }) {
  return (
    <section className={wide ? 'tw-card tw-packet tw-packet-wide' : 'tw-card tw-packet'}>
      <div className="tw-packet-crimp" aria-hidden="true" />
      <div className="tw-packet-body">{children}</div>
    </section>
  )
}
