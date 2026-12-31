import "fake-indexeddb/auto";

import { addRxPlugin } from "rxdb";
import { RxDBMigrationSchemaPlugin } from "rxdb/plugins/migration-schema";

// The tests of older saves create databases by themselves, without `getDb()`, which registers this
// for the app. Doing it twice is safe.
addRxPlugin(RxDBMigrationSchemaPlugin);
