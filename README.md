# zug

## Testing flags

- ?player=3 (or greater) to control both players, turn off rules
- ?empty=1 (anything truthy) to start with empty board

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development (using in-memory server)

```sh
npm run dev
```

### Develop using local server

```sh
npm run build && npm run server:dev
```

Or this, if working on UI:

```sh
npm run server:prod & npm run dev 
```

### Run Unit Tests with [Vitest](https://vitest.dev/)

```sh
npm run test:unit
```

### Run End-to-End Tests with Cypress

Interactive mode:
```sh
npm run cy:open
```

Headless mode (starts dev server automatically):
```sh
npm run test:e2e
```

### Push notifications (PWA)

See [docs/pwa.md](docs/pwa.md) for setup and testing, and
[docs/pwa-todo.md](docs/pwa-todo.md) for remaining work.

### Run in prod

```sh
npm start
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```
