import { readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const root = dirname(fileURLToPath(import.meta.url))
const routes = ['index.html', 'assess/index.html', 'profile/index.html', 'tutor/index.html']

function readProjectFile(path: string) {
  return readFileSync(resolve(root, path), 'utf8').trim()
}

function pageShell(): Plugin {
  return {
    name: 'alap-page-shell',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const section = basename(dirname(context.filename))
        const prefix = dirname(context.filename) === root ? './' : '../'
        return html
          .replace(/<!-- shell:(head|header|footer) -->/g, (_, name: string) => {
            return readProjectFile(`src/shared/${name}.html`)
              .replaceAll('{{root}}', prefix)
              .replace(/\{\{current:(assess|tutor)\}\}/g, (_, route: string) =>
                route === section ? ' aria-current="page"' : '')
          })
          .replace(/<alap-icon name="([a-z-]+)"\s*\/>/g, (_, name: string) => {
            return readProjectFile(`src/assets/icons/${name}.svg`)
              .replace('<svg ', '<svg aria-hidden="true" focusable="false" class="icon" ')
          })
      },
    },
  }
}

export default defineConfig(({ command, isPreview }) => ({
  base: process.env.BASE_PATH ?? (command === 'serve' && !isPreview ? '/' : '/alap/'),
  plugins: [pageShell()],
  build: {
    manifest: true,
    rollupOptions: {
      input: routes.map(route => resolve(root, route)),
    },
  },
}))
