import { beforeEach } from "vitest";
import { useFakeAccountLabels } from "./account-labels";

// No test reaches Appwrite's Users service: account labels are kept in memory, fresh for every test.
beforeEach(useFakeAccountLabels);
