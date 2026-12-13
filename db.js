let connection
function open() {
  if (!connection) connection = new Promise((resolve,reject) => {
    const request = indexedDB.open('aurelia-voyage', 1)
    request.onupgradeneeded = () => {
      const books = request.result.createObjectStore('books',{keyPath:['owner','id']})
      books.createIndex('owner','owner')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return connection
}
async function run(mode, operation) {
  const db = await open()
  return new Promise((resolve,reject) => {
    const tx = db.transaction('books',mode)
    const request = operation(tx.objectStore('books'))
    tx.oncomplete = () => resolve(request?.result)
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
}
export const list = owner => run('readonly', store => store.index('owner').getAll(owner))
export const add = (owner, book) => run('readwrite', store => store.add({...book,owner}))
export const save = (owner, book) => run('readwrite', store => store.put({...book,owner}))
export const remove = (owner,id) => run('readwrite', store => store.delete([owner,id]))
export const restore = (owner, books) => run('readwrite', store => {
  for (const book of books) store.put({...book,owner})
})

export async function update(owner,id,revision,change) {
  const db = await open()
  return new Promise((resolve,reject) => {
    const tx = db.transaction('books','readwrite')
    const store = tx.objectStore('books')
    const request = store.get([owner,id])
    let changed = false
    let failure
    request.onsuccess = () => {
      const item = request.result
      if (!item || item.revision !== revision) return
      try {
        change(item)
        item.revision++
        item.updated = new Date().toISOString()
        store.put(item)
        changed = true
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
    tx.oncomplete = () => resolve(changed)
    tx.onabort = tx.onerror = () => reject(failure ?? tx.error)
  })
}

// A reserved owner keeps appearance data out of every travel-book query.
const themeOwner = 'theme:device'
const japanThemeKey = 'japan-winter'
export const readJapanTheme = () => run('readonly',store=>store.get([themeOwner,japanThemeKey]))
export const saveJapanTheme = value => save(themeOwner,{id:japanThemeKey,...value})
