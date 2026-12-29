import { connectAnalytics } from "@shared/utils/analytics";
import { watchForCrash } from "@shared/utils/crashReport";
import { reportErrors } from "@shared/utils/reportErrors";
import { reportLeaving } from "@shared/utils/reportLeaving";

// Imported first by index.tsx, so that an error while the rest loads is reported too.
// Before the sender starts to listen, so that a closing page is written down before it is sent.
reportLeaving();
connectAnalytics();
reportErrors();
watchForCrash();
