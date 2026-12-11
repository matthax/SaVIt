# Third-party code in the page

SaVIt's 3D views (off until you turn on **3D views** in Settings) use these libraries, unmodified, each under its
own licence in its folder. Each file was checked against the SHA-256 that jsDelivr publishes for the official npm
release (`https://data.jsdelivr.com/v1/packages/npm/<name>@<version>?structure=flat`), and
`test/sg/vendor.test.mjs` checks them again on every `npm test`.

| Library | Version | Licence | Files |
|---|---|---|---|
| [three.js](https://threejs.org) | 0.170.0 | MIT (`three/LICENSE`) | `build/three.module.min.js` and the add-ons the viewer imports |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | 1.3.0 | MIT (`meshoptimizer/LICENSE.md`) | `meshopt_decoder_reference.js`, the plain-JavaScript decoder (no WebAssembly) |

| SHA-256 | File |
|---|---|
| `f03037ca7bad1e3eb7f4a63fa6084a8baabd5ba30d3c239a9a7f35705d873e26` | `meshoptimizer/LICENSE.md` |
| `207f64595be3d5d0c0d728a981673c3fee8b4d9e671341831d556485d96de8dc` | `meshoptimizer/meshopt_decoder_reference.js` |
| `4c40a1ef62450b857c3b2aaf294936304cd552d965fbcd9d32d4c5bcf4ba4454` | `three/LICENSE` |
| `08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7` | `three/build/three.module.min.js` |
| `80efaadea4f8a636a65fb0bd08bfef62f3d93a0bb94e2e7500f23176c5c07f4e` | `three/examples/jsm/controls/OrbitControls.js` |
| `85869bdd22f7cf0b22e68dcefe6cb710480af0f5c901a76f7a7764fd07fc8014` | `three/examples/jsm/environments/RoomEnvironment.js` |
| `4a58808a6e3a48f2a98eb2a410022ae648f801eaae89d457fcd662b077a7cf27` | `three/examples/jsm/lines/LineMaterial.js` |
| `9dcce823f86d7f00c4faa8c80ea3833fa86bf4957f394a1f64f3b126f6eea661` | `three/examples/jsm/lines/LineSegments2.js` |
| `213a12e0e1ea878495d4998817cb83b1945441f19194267dba108c3a9e8f31ac` | `three/examples/jsm/lines/LineSegmentsGeometry.js` |
| `45139faddd5aaf48ed2d62203d976e5cbd703db1a592de40527f9f6cf58abd44` | `three/examples/jsm/loaders/GLTFLoader.js` |
| `c25b7930e570e9ec56173cd3b866ec8d2e10016630db3937efb439daf1cedbf6` | `three/examples/jsm/utils/BufferGeometryUtils.js` |
