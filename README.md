# animus-subject-clevelandart-artworks

Cleveland Museum of Art artwork subject backend plugin for Animus.

This plugin uses the public Cleveland Museum of Art Open Access API artwork search and detail endpoints to expose collection artworks as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-clevelandart-artworks
```

Optional environment:

- `CLEVELANDART_QUERY`: artwork search query, default `monet`
- `CLEVELANDART_API_URL`: API base URL, default `https://openaccess-api.clevelandart.org/api`
- `CLEVELANDART_LOCAL_QUERY`: local post-fetch text filter
- `CLEVELANDART_LIMIT`: max artworks from 1 to 50, default `10`
- `CLEVELANDART_HAS_IMAGE`: require artworks with a web image asset, default `true`
- `CLEVELANDART_CC0`: filter to CC0 Open Access artworks, default `true`
- `CLEVELANDART_DEPARTMENT`: optional department filter
- `CLEVELANDART_TYPE`: optional artwork type filter

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
