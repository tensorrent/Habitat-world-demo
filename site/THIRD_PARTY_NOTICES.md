# Third-party notices

Habitat World bundles or loads the following third-party software and data.

| Component | Version | Licence | Used for |
|---|---|---|---|
| [CesiumJS](https://github.com/CesiumGS/cesium) | 1.122.0 | Apache-2.0 | 3D globe (vendored from `node_modules/cesium/Build/Cesium`, including its third-party libraries listed in its `LICENSE.md`) |
| [h3-js](https://github.com/uber/h3-js) | 4.1.0 | Apache-2.0 | H3 hexagonal grid indexing, in the browser and on the server |
| [Natural Earth II](https://www.naturalearthdata.com/) imagery (bundled with CesiumJS) | — | Public domain | Offline base map |

Online base maps are fetched from third parties only when a viewer selects them, and are subject to their providers' terms:

- **Satellite**: Esri World Imagery (© Esri and its data contributors), via `services.arcgisonline.com`. Esri's terms apply. Suitable for demos and evaluation, so review [Esri's terms](https://www.esri.com/en-us/legal/terms/full-master-agreement) before production use.
- **Map**: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), via `tile.openstreetmap.org`. Heavy use must follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/); use a commercial tile provider for production traffic.

CesiumJS displays the required imagery credits in the globe's credit bar ("Data attribution").

Development-only tools (not shipped): ESLint, Playwright, axe-core (via `@axe-core/playwright`, MPL-2.0), Ajv. See `package.json`.

Bird calls in this prototype are synthesised in the browser (`public/app/lib/calls.js`) and contain no third-party recordings.
