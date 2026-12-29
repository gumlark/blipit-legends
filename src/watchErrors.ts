import { connectAnalytics } from "@shared/utils/analytics";
import { reportErrors } from "@shared/utils/reportErrors";

// Imported first by index.tsx, so that an error while the rest loads is reported too.
connectAnalytics();
reportErrors();
