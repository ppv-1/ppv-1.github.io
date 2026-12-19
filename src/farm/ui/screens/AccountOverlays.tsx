// The account overlays of the menu (specs/farm/ui.md rule 16.2). App owns what each of them does.
import { useEffect } from 'react'
import type { AccountErrorKind, Accounts, AccountsState } from '../../account/types.ts'
import type { NavAction, NavState } from '../nav.ts'
import { worldMaking } from './worlds-view.ts'
import { AccountSheet, DeleteAccountSheet, NewWorldSheet, OpenFriendsSheet, SignInSheet, UploadSheet } from '../panels/index.ts'

export interface AccountOverlaysProps {
  nav: NavState
  dispatch(action: NavAction): void
  accounts: Accounts
  state: AccountsState
  /** The date of the farm in this browser, or null without a readable one. */ saveLabel: string | null
  /** The world picked for "Open to friends". */ shareName: string | null
  suggestedWorld: string
  /** These resolve to null when it worked, else to the text to show. */
  onCreateWorld(name: string): Promise<string | null>
  onShare(): Promise<string | null>
  onUpload(): Promise<string | null>
  onDeleteAccount(): Promise<AccountErrorKind | null>
  /** A sheet was closed: whatever it started must not take over the screen any more. */
  onAbandon(): void
}

export function AccountOverlays(props: AccountOverlaysProps) {
  const { nav, dispatch, accounts, state, saveLabel } = props
  const { overlay } = nav
  const signedIn = state.phase === 'signedIn'
  // Only once the list is there: a copy needs the cloud, a free place and a name that is not taken.
  const offerUpload = state.worldsPhase === 'ready' && worldMaking(state).can && saveLabel !== null && overlay === null

  useEffect(() => {
    // Signed in: the sign-in sheet is done. Signed out, also from elsewhere: the account sheets have no account left.
    const done = signedIn ? overlay === 'signIn' : overlay !== null && ACCOUNT_ONLY.has(overlay)
    if (done) dispatch({ type: 'close' })
  }, [signedIn, overlay, dispatch])

  useEffect(() => {
    if (offerUpload && accounts.shouldOfferUpload()) dispatch({ type: 'open', overlay: 'upload' })
  }, [offerUpload, accounts, dispatch])

  const back = (): void => {
    props.onAbandon()
    dispatch({ type: 'back' })
  }

  switch (overlay) {
    case 'signIn':
      return <SignInSheet accounts={accounts} onClose={back} />
    case 'account':
      return (
        <AccountSheet
          label={state.user?.label ?? ''}
          onSignOut={async () => {
            const result = await accounts.signOut()
            return result.ok ? null : result.error
          }}
          onDelete={() => dispatch({ type: 'open', overlay: 'deleteAccount' })}
          onClose={back}
        />
      )
    case 'deleteAccount':
      return <DeleteAccountSheet onConfirm={props.onDeleteAccount} onBack={back} />
    case 'newWorld':
      return <NewWorldSheet initialName={props.suggestedWorld} onCreate={props.onCreateWorld} onClose={back} />
    case 'openFriends':
      return props.shareName === null ? null : <OpenFriendsSheet worldName={props.shareName} onConfirm={props.onShare} onClose={back} />
    case 'upload':
      return saveLabel === null ? null : (
        <UploadSheet
          saveLabel={saveLabel}
          onCopy={props.onUpload}
          onClose={() => {
            accounts.uploadAnswered()
            back()
          }}
        />
      )
    default:
      return null
  }
}

const ACCOUNT_ONLY: ReadonlySet<string> = new Set(['account', 'deleteAccount', 'newWorld', 'openFriends', 'upload'])
