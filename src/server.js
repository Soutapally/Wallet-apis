import { createApp } from "./app.js";
import { initializeDatabase } from "./config/database.js";

const port = Number(process.env.PORT ?? 3000);
const databasePath = process.env.DATABASE_PATH ?? "./wallet.sqlite";
const database = initializeDatabase(databasePath);
const app = createApp({ database });

app.listen(port, () => {
  console.log(`Wallet API listening on port ${port}`);
});
