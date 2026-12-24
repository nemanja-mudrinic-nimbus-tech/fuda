import type { AnyRouter } from '@tanstack/react-router'
import { boardOfAddress } from './boardPath'

// The address alone says which Board is open. Its basepath has to be set before the router reads a
// new address, so this subscribes before the router does.
export function followBoard(router: AnyRouter) {
  return router.history.subscribe(() => {
    const basepath = boardOfAddress(router.history.location.href) || '/'

    if (basepath !== router.options.basepath) {
      router.update({ ...router.options, basepath })
    }
  })
}
