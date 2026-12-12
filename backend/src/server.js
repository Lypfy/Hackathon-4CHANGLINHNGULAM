import { createApp } from "./app.js";
import { LOCAL_HOST, PORT } from "./config.js";

createApp().listen(PORT, LOCAL_HOST, () => {
  console.log(`Anti-Scam API: http://${LOCAL_HOST}:${PORT}`);
});
