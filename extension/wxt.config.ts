import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  manifest: {
    name: "Lá chắn gia đình",
    description: "Kiểm tra nội dung đáng ngờ trên trang web.",
    permissions: ["activeTab", "scripting"],
    host_permissions: ["http://127.0.0.1/*"],
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});
