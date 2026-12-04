require("dotenv").config();

module.exports = {
  apps: [
    {
      name: "vector-vision",
      script: "dist/index.cjs",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "2G",
      env: {
        NODE_ENV: "production",
        PORT: 5000
      }
    },
    {
      name: "cloudflared-tunnel",
      script: "cloudflared",
      args: ["tunnel", "run", "--token", process.env.CLOUDFLARE_TUNNEL_TOKEN || ""],
      instances: 1,
      autorestart: true,
      watch: false
    }
  ]
};
