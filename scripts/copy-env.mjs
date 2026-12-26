import { copyFileSync, existsSync } from "node:fs";

// A first run needs a .env; an existing one is left alone.
if (!existsSync(".env")) copyFileSync(".env.example", ".env");
