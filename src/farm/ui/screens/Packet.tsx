import type { ReactNode } from 'react'

/** The seed packet card of the menu and co-op screens (rule 15.9): a crimped top strip, then the content. */
export function Packet({ children }: { children: ReactNode }) {
  return (
    <section className="tw-card tw-packet">
      <div className="tw-packet-crimp" aria-hidden="true" />
      <div className="tw-packet-body">{children}</div>
    </section>
  )
}
