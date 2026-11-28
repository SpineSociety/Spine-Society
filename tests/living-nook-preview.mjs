// Local review only: never loaded by the production index or deployment.
import { startLocalApp } from "./helpers/local-browser.mjs";
const server = await startLocalApp(Number(process.env.PORT || 3003), "0.0.0.0");
console.log(`Fictional-data full-app release review listening on ${server.address().port}; Firebase disabled.`);
