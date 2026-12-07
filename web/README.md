# Version D web app

See the [repository README](../README.md) for setup, HCI changes and deployment.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Full UI + local API at http://localhost:5176/ |
| `npm run build` | Type-check and build for the local Node server |
| `npm start` | Serve the full local build at http://localhost:8788/ |
| `npm run deploy` | Build, commit and push the Pages site |
| `npm run build:pages` | Type-check and build the interactive static demo |
| `npm run preview -- --mode pages` | Preview the Pages build at `/hci-research-workspace/` |

The Pages build stores edits in the browser and reads sanitized sample curves. The full local version stores records in `server/data/` and supports the Python SDK. The two deployment modes are selected at build time.
