import type { Plugin } from 'vite'

/** The pages people open first by a link, with nothing of the site in the browser yet: the address's first part, the page's file. */
const FIRST_PAGES: Record<string, string> = {
  login: '/src/pages/Login.tsx',
  register: '/src/pages/Register.tsx',
  k: '/src/pages/quiz/QuizTakePage.tsx',
  g: '/src/pages/container/JoinContainerPage.tsx',
}

export interface BuiltChunk {
  type: string
  isEntry?: boolean
  /** The sources inside: small files are merged (experimentalMinChunkSize), so a page has no file named after it alone. */
  moduleIds?: string[]
  imports?: string[]
  viteMetadata?: { importedCss: Set<string> }
}

/** The files of each first page: its own chunk and what it imports, without the site's main file (it is in the page already). */
export function routeFiles(bundle: Record<string, BuiltChunk>, pages: Record<string, string> = FIRST_PAGES): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const entry = Object.entries(bundle).find(([, chunk]) => chunk.type === 'chunk' && chunk.isEntry)
  for (const [route, page] of Object.entries(pages)) {
    const start = Object.keys(bundle).find((name) => bundle[name].moduleIds?.some((id) => id.endsWith(page)))
    if (!start) throw new Error(`routeFiles: no file built for ${page}`)
    const seen = new Set<string>(entry ? [entry[0], ...(entry[1].viteMetadata?.importedCss ?? [])] : [])
    const files: string[] = []
    const add = (name: string) => {
      if (seen.has(name)) return
      seen.add(name)
      files.push(name)
      for (const css of bundle[name]?.viteMetadata?.importedCss ?? []) add(css)
      for (const next of bundle[name]?.imports ?? []) add(next)
    }
    add(start)
    out[route] = files
  }
  return out
}

/**
 * Those files are named in the page (a meta tag: the site's CSP allows no inline script), and public/theme-init.js asks
 * for them at once. Without it the browser learns of them only when the main file has come and run.
 */
export function routeFilesPlugin(): Plugin {
  return {
    name: 'meldy-route-files',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return
        const files = JSON.stringify(routeFiles(ctx.bundle as unknown as Record<string, BuiltChunk>)).replace(/"/g, '&quot;')
        // Right before the script that reads it, and so after <meta charset>, which must be in the first 1024 bytes.
        const at = '<script src="/theme-init.js">'
        if (!html.includes(at)) throw new Error('routeFiles: index.html has no theme-init.js')
        return html.replace(at, `<meta name="route-files" content="${files}">\n    ${at}`)
      },
    },
  }
}
