export type Draft = {
  board: string
  path: string
  base: string
  baseVersion: string
  text: string
}

export type DraftStore = {
  get: (board: string, path: string) => Promise<Draft | undefined>
  put: (draft: Draft) => Promise<void>
  remove: (board: string, path: string) => Promise<void>
}

const storeName = 'drafts'

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export function indexedDbDrafts(factory: IDBFactory, databaseName = 'fuda-drafts'): DraftStore {
  let opened: Promise<IDBDatabase> | undefined

  const database = () => {
    if (!opened) {
      const request = factory.open(databaseName, 1)
      request.onupgradeneeded = () =>
        request.result.createObjectStore(storeName, { keyPath: ['board', 'path'] })
      opened = settled(request)
    }

    return opened
  }

  const run = async <T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const db = await database()

    return settled(action(db.transaction(storeName, mode).objectStore(storeName)))
  }

  return {
    get: (board, path) => run<Draft | undefined>('readonly', (store) => store.get([board, path])),
    put: async (draft) => {
      await run('readwrite', (store) => store.put(draft))
    },
    remove: async (board, path) => {
      await run('readwrite', (store) => store.delete([board, path]))
    },
  }
}
