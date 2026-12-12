import { createApp } from "./app.ts";
import { LOCAL_HOST, PORT } from "./config.ts";

createApp().listen(PORT, LOCAL_HOST, () => {
  console.log(`Anti-Scam API: http://${LOCAL_HOST}:${PORT}`);
});
